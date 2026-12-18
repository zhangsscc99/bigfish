#!/usr/bin/env node
/**
 * 《大鱼吞噬进化》真机式试玩机器人 + 录屏
 *
 * 只用「真实摇杆输入」玩：通过 Chromium CDP 派发 touchStart/touchMove/touchEnd
 * （390×844 手机竖屏，和真人拇指拖摇杆等价）。
 * 只「读」window.__BIGFISH_DEBUG__.getState()/getConfig() 做决策（像人看画面：只关注
 * 当前屏幕内的生物 + 屏幕边缘警告），绝不调用 startGame/spawnCreature/setInvuln/stepSeconds 等改状态接口。
 *
 * 用法（仓库根目录）：
 *   node scripts/playtest-sonnet.mjs record                # 玩线上 https://openfolio.uk/bigfish/
 *   BIGFISH_URL=local node scripts/playtest-sonnet.mjs record   # 先 `npm run build`，用 vite preview 起 dist 再玩
 *   BIGFISH_URL=http://127.0.0.1:4173/ node scripts/playtest-sonnet.mjs record
 *   node scripts/playtest-sonnet.mjs edit [rawDir]         # 把原始录屏剪成 60–120s 竖屏 mp4 + 缩略图
 *
 * 环境变量：MAX_MIN(单次会话最长分钟，默认 25) HEADED=1(有头) OUT(原始产物目录，默认 docs/playtest/raw)
 */
import { chromium } from 'playwright';
import { mkdir, writeFile, readFile, readdir, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const OUT = resolve(process.env.OUT || join(ROOT, 'docs/playtest/raw'));
const W = 390, H = 844, DSF = 2;
const MAX_MS = Number(process.env.MAX_MIN || 25) * 60_000;
const HUMAN = !!process.env.HUMAN; // HUMAN=1：模拟「普通玩家」——250ms 反应延迟 + ±18° 手抖 + 100ms 操作间隔（对照用，不用于成片）
const TICK_MS = HUMAN ? 100 : 45;
const stateQueue = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ───────────────────────── 决策（只读状态） ─────────────────────────
function makeBrain(cfg) {
  let wander = { ang: Math.random() * Math.PI * 2, until: 0 };
  let targetId = null;
  const hit = (st) => cfg[st - 1].hitRadius;

  return function decide(s, now) {
    const p = s.player;
    const pr = p.hitRadius;
    const spd = cfg[p.stage - 1].playerSpeed;
    const ppu = s.camera.ppu;
    const halfW = W / 2 / ppu, halfH = H / 2 / ppu;
    const cam = s.camera;

    // 人眼只能看到屏幕内的生物（再加一点边缘余量），屏外只有边缘警告
    const seen = s.creatures.filter((c) =>
      Math.abs(c.x - cam.x) < halfW + 1.5 && Math.abs(c.y - cam.y) < halfH + 1.5);

    let rx = 0, ry = 0, danger = 0;
    const threats = [];
    for (const c of seen) {
      if (c.stage <= p.stage) continue;
      const cr = hit(c.stage);
      const dx = c.x - p.x, dy = c.y - p.y;
      const d = Math.hypot(dx, dy);
      const cspd = Math.hypot(c.vx, c.vy);
      // 未来 T 秒内（假设我不动）的最近距离点
      const T = 1.6;
      let tStar = 0;
      if (cspd > 1e-3) tStar = clamp(-(dx * c.vx + dy * c.vy) / (cspd * cspd), 0, T);
      const qx = dx + c.vx * tStar, qy = dy + c.vy * tStar;
      const qd = Math.hypot(qx, qy);
      const gapNow = d - (cr + pr);
      const gapQ = qd - (cr + pr);
      const safe = pr * 1.4 + cr * 0.55 + spd * 0.35;
      const g = Math.min(gapNow, gapQ);
      threats.push({ c, dx, dy, d, cr, safe, g });
      if (g < safe) {
        const w = Math.pow(clamp((safe - g) / safe, 0, 1), 1.2) * 3.2;
        // 从「最近点」和「当前位置」两个方向逃，再加垂直于其速度的侧移分量
        let ax = -(qx + dx * 0.6), ay = -(qy + dy * 0.6);
        const al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
        let sx = 0, sy = 0;
        if (cspd > 1e-3) {
          const nx = -c.vy / cspd, ny = c.vx / cspd;
          const side = Math.sign(-(dx * nx + dy * ny)) || 1; // 往我所在那一侧偏
          sx = nx * side; sy = ny * side;
        }
        rx += (ax * 0.7 + sx * 0.5) * w;
        ry += (ay * 0.7 + sy * 0.5) * w;
        danger = Math.max(danger, w);
      }
    }
    // 选猎物
    let best = null, bestScore = -Infinity;
    for (const c of seen) {
      if (c.stage > p.stage) continue;
      const cc = cfg[c.stage - 1];
      const dx = c.x - p.x, dy = c.y - p.y;
      const d = Math.hypot(dx, dy);
      const tI = clamp(d / Math.max(spd, 1), 0, 2.0);
      const ix = c.x + c.vx * tI, iy = c.y + c.vy * tI;
      // 猎物附近有高阶 → 降权
      let risk = 0;
      for (const t of threats) {
        const dd = Math.hypot(ix - (p.x + t.dx), iy - (p.y + t.dy));
        if (dd < t.safe + t.cr) risk += 1;
      }
      let score = cc.preyXp / (d + 4) * (c.stage === p.stage ? 1.0 : 0.85) / (1 + risk * 3);
      if (c.id === targetId) score *= 1.35; // 迟滞，避免来回摆
      if (score > bestScore) { bestScore = score; best = { c, ix, iy }; }
    }

    let vx = 0, vy = 0, mode = 'wander';
    if (best) {
      targetId = best.c.id;
      let ax = best.ix - p.x, ay = best.iy - p.y;
      const al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
      vx = ax + rx; vy = ay + ry; mode = danger > 0 ? 'chase+avoid' : 'chase';
    } else {
      targetId = null;
      if (now > wander.until) {
        // 朝威胁最少的方向游
        let a = wander.ang + (Math.random() - 0.5) * 1.6;
        wander = { ang: a, until: now + 2500 + Math.random() * 2500 };
      }
      vx = Math.cos(wander.ang) + rx; vy = Math.sin(wander.ang) + ry;
      mode = danger > 0 ? 'wander+avoid' : 'wander';
    }
    const len = Math.hypot(vx, vy);
    if (len < 1e-3) return { x: 0, y: 0, mode, minGap: 99 };
    return { x: vx / len, y: vy / len, mode, danger, minGap: threats.length ? Math.min(...threats.map((t) => t.g)) : 99, threats: threats.filter((t) => t.g < t.safe).length };
  };
}

// ───────────────────────── 摇杆（真实触摸） ─────────────────────────
class Touch {
  constructor(page, cdp) { this.page = page; this.cdp = cdp; this.down = false; this.cx = 0; this.cy = 0; }
  async center() {
    const r = await this.page.locator('#joystick-base').boundingBox();
    this.cx = r.x + r.width / 2; this.cy = r.y + r.height / 2;
  }
  async steer(dx, dy) {
    const R = 46; // 推满（>44px 满速）
    const x = Math.round(this.cx + dx * R), y = Math.round(this.cy + dy * R);
    if (!this.down) {
      await this.center();
      await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(this.cx), y: Math.round(this.cy), id: 1 }] });
      this.down = true;
    }
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
  }
  async release() {
    if (!this.down) return;
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    this.down = false;
  }
}

const FRAME_STATS = () => {
  const m = window.__PT__; const a = m.frames.splice(0); if (!a.length) return null;
  a.sort((x, y) => x - y); const sum = a.reduce((p, c) => p + c, 0);
  const pc = (q) => a[Math.min(a.length - 1, Math.floor(a.length * q))];
  return { n: a.length, fps: +(1000 * a.length / sum).toFixed(1), p50: +pc(0.5).toFixed(1), p95: +pc(0.95).toFixed(1), p99: +pc(0.99).toFixed(1), max: +a[a.length - 1].toFixed(1),
    over33: a.filter((x) => x > 33.4).length, over50: a.filter((x) => x > 50).length, longtasks: m.long };
};

async function tapSel(page, sel) {
  const b = await page.locator(sel).boundingBox();
  if (!b) return false;
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  return true;
}

// ───────────────────────── 本地预览 ─────────────────────────
async function resolveUrl() {
  const env = process.env.BIGFISH_URL;
  if (!env) return { url: 'https://openfolio.uk/bigfish/', close: async () => {} };
  if (env !== 'local') return { url: env, close: async () => {} };
  const { preview } = await import('vite');
  const server = await preview({ build: { outDir: join(ROOT, 'dist') }, preview: { host: '127.0.0.1', port: 0 } });
  return { url: server.resolvedUrls.local[0], close: async () => server.close() };
}

// ───────────────────────── 录制 ─────────────────────────
async function record() {
  await mkdir(OUT, { recursive: true });
  const { url, close } = await resolveUrl();
  console.log('URL', url);
  const browser = await chromium.launch({
    headless: !process.env.HEADED,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({
    viewport: { width: W, height: H }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true,
    recordVideo: { dir: OUT, size: { width: W * DSF, height: H * DSF } },
  });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const T = () => Date.now() - t0;
  const events = [];
  const log = (type, extra = {}) => { const e = { t: T(), type, ...extra }; events.push(e); console.log(`[${(e.t / 1000).toFixed(1)}s]`, type, JSON.stringify(extra)); return e; };
  const consoleIssues = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleIssues.push({ t: T(), type: m.type(), text: m.text().slice(0, 300) }); });
  page.on('pageerror', (e) => consoleIssues.push({ t: T(), type: 'pageerror', text: String(e).slice(0, 300) }));
  const cdp = await ctx.newCDPSession(page);
  const touch = new Touch(page, cdp);

  // 只读帧间隔观测（不碰游戏状态）：rAF 间隔 + 长任务，用来量 fps / 卡顿
  await page.addInitScript(() => {
    const m = (window.__PT__ = { frames: [], long: 0, total: 0, last: 0, bucket: [] });
    const loop = (t) => {
      if (m.last) { const d = t - m.last; m.frames.push(d); }
      m.last = t; requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) m.long++; }).observe({ entryTypes: ['longtask'] }); } catch {}
  });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__BIGFISH_DEBUG__);
  const cfg = await page.evaluate(() => window.__BIGFISH_DEBUG__.getConfig());
  const brain = makeBrain(cfg);
  await sleep(1500);
  await page.screenshot({ path: join(OUT, 'shot-title.png') });
  log('title');

  let attempt = 0, attemptStart = 0, lastStage = 0, lastLives = 3, won = false;
  const attempts = [];
  const stageTimes = []; // {attempt, stage, tSec(attempt内)}
  const perf = [];
  let cur = null;
  const newAttempt = () => {
    attempt++; attemptStart = T(); lastStage = 1; lastLives = 3;
    cur = { attempt, startMs: attemptStart, stageUp: { 1: 0 }, hits: [], endMs: null, result: null, eaten: 0 };
    attempts.push(cur);
    log('attempt_start', { attempt });
  };
  let lastSample = 0, lastMode = 'title';
  const modeCount = {};

  while (T() < MAX_MS && !won) {
    const s = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState()).catch(() => null);
    if (!s) { await sleep(100); continue; }
    if (s.mode !== lastMode) { log('mode', { from: lastMode, to: s.mode }); lastMode = s.mode; }
    modeCount[s.mode] = (modeCount[s.mode] || 0) + 1;

    if (s.mode === 'title' || s.mode === 'menu') {
      await touch.release();
      await tapSel(page, '#btn-start');
      await sleep(600);
      continue;
    }
    if (s.mode === 'playing') {
      if (!cur || cur.endMs !== null) { newAttempt(); await page.evaluate(() => window.__BIGFISH_DEBUG__.resetPerfStats()); await page.evaluate(FRAME_STATS); }
      const p = s.player;
      if (p.stage !== lastStage) {
        const ps = await page.evaluate(() => window.__BIGFISH_DEBUG__.getPerfStats());
        const fs = await page.evaluate(FRAME_STATS);
        perf.push({ attempt, stage: lastStage, game: ps, raf: fs });
        cur.stageUp[p.stage] = (T() - attemptStart) / 1000;
        log('stage_up', { attempt, stage: p.stage, name: p.name, lives: p.lives, sec: +((T() - attemptStart) / 1000).toFixed(1) });
        await page.screenshot({ path: join(OUT, `shot-a${attempt}-stage${p.stage}.png`) }).catch(() => {});
        lastStage = p.stage;
      }
      if (p.lives < lastLives) {
        const near = s.creatures.filter((c) => c.stage > p.stage).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        cur.hits.push({ t: (T() - attemptStart) / 1000, stage: p.stage, lives: p.lives, by: near?.slug });
        log('hit', { attempt, stage: p.stage, lives: p.lives, by: near?.slug });
      }
      lastLives = p.lives;
      cur.eaten = s.stats?.eaten ?? s.stats?.eatenCount ?? cur.eaten;

      let sDecide = s;
      if (HUMAN) { stateQueue.push([T(), s]); while (stateQueue.length > 1 && stateQueue[1][0] <= T() - 250) stateQueue.shift(); sDecide = stateQueue[0][1]; sDecide = { ...sDecide, player: { ...sDecide.player } }; }
      const d = brain(sDecide, T());
      if (HUMAN && (d.x || d.y)) { const a = Math.atan2(d.y, d.x) + (Math.random() - 0.5) * 0.63; d.x = Math.cos(a); d.y = Math.sin(a); }
      if (d.threats) { cur.dangerTicks = (cur.dangerTicks || 0) + 1; }
      cur.minGap = Math.min(cur.minGap ?? 99, d.minGap ?? 99);
      cur.ticks = (cur.ticks || 0) + 1;
      if (d.x === 0 && d.y === 0) await touch.release(); else await touch.steer(d.x, d.y);
      if (T() - lastSample > 5000) {
        lastSample = T();
        log('sample', { stage: p.stage, xp: p.xp, lives: p.lives, mode: d.mode, creatures: s.creatureCount, fps: s.fps });
      }
      await sleep(TICK_MS);
      continue;
    }
    if (s.mode === 'dead' || s.mode === 'gameover' || s.mode === 'dying' || s.mode === 'over') {
      await touch.release();
      if (cur && cur.endMs === null && s.mode !== 'dying') {
        cur.endMs = T(); cur.result = 'dead';
        cur.diedAtStage = s.player.stage; cur.survivedSeconds = s.survivedSeconds;
        log('dead', { attempt, stage: s.player.stage, survived: s.survivedSeconds });
        await page.screenshot({ path: join(OUT, `shot-a${attempt}-dead.png`) }).catch(() => {});
      }
      await sleep(900);
      if (s.mode !== 'dying') { await tapSel(page, '#btn-restart'); await sleep(900); }
      continue;
    }
    if (s.mode === 'victory') {
      await touch.release();
      const ps = await page.evaluate(() => window.__BIGFISH_DEBUG__.getPerfStats());
      const fs = await page.evaluate(FRAME_STATS);
      perf.push({ attempt, stage: 7, game: ps, raf: fs });
      cur.endMs = T(); cur.result = 'victory';
      cur.stageUp[8] ??= (T() - attemptStart) / 1000;
      log('victory', { attempt, sec: +((T() - attemptStart) / 1000).toFixed(1), stats: s.stats });
      // 化龙演出 5.5s + 结算页
      const t1 = T();
      for (let i = 0; i < 8; i++) {
        await sleep(1000);
        if (i === 1 || i === 3) await page.screenshot({ path: join(OUT, `shot-ceremony-${i}.png`) }).catch(() => {});
      }
      const cer = await page.evaluate(() => window.__BIGFISH_DEBUG__.getCeremonyStats?.()).catch(() => null);
      log('ceremony_done', { cer });
      await page.waitForSelector('#btn-vic-restart', { state: 'visible', timeout: 15000 }).catch(() => {});
      await sleep(1500);
      await page.screenshot({ path: join(OUT, 'shot-victory.png') });
      log('settlement_shown', { afterVictoryMs: T() - t1 });
      await sleep(5000);
      won = true;
      continue;
    }
    await sleep(100);
  }

  await touch.release();
  log('end', { won, attempts: attempts.length });
  const rawVideoPath = await page.video().path();
  await ctx.close();
  await browser.close();
  await close();
  const final = join(OUT, 'session.webm');
  await rename(rawVideoPath, final);
  await writeFile(join(OUT, 'events.json'), JSON.stringify({ url, W, H, DSF, won, attempts, events, perf, consoleIssues, modeCount }, null, 2));
  console.log('RAW VIDEO', final, '\nWON:', won, 'attempts:', attempts.length);
}

// ───────────────────────── 剪辑 ─────────────────────────
function ff(args) {
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + args.join(' '));
}

async function edit() {
  const dir = resolve(process.argv[3] || OUT);
  const ev = JSON.parse(await readFile(join(dir, 'events.json'), 'utf8'));
  const src = join(dir, 'session.webm');
  const date = new Date().toISOString().slice(0, 10);
  const outDir = resolve(ROOT, 'docs/playtest');
  const last = ev.attempts[ev.attempts.length - 1];
  const t0 = last.startMs / 1000;
  const stageUps = Object.entries(last.stageUp).map(([k, v]) => [Number(k), t0 + v]).sort((a, b) => a[0] - b[0]);
  const victoryT = ev.events.find((e) => e.type === 'victory')?.t / 1000;
  const endT = ev.events.find((e) => e.type === 'end').t / 1000;

  // 片段计划：[起, 止, 倍速]
  const segs = [];
  let speed = 1;
  const pre = Number(process.env.PRE_SEC || 3);
  if (endT - (t0 - pre) <= Number(process.env.MAX_REAL_SEC || 115)) {
    // 整局本来就 ≤115s：不加速，原速整局（从点开始前 pre 秒到结算页）
    segs.push([Math.max(0, t0 - pre), endT, 1]);
  } else {
  const add = (a, b, sp) => { if (b - a > 0.2) segs.push([Math.max(0, a), b, sp]); };
  const budget = Number(process.env.TARGET_SEC || 100);
  // 开头 10s 实玩
  add(t0, t0 + 10, 1);
  let cursor = t0 + 10;
  // 每次升阶：前 1.5s ～ 后 2.5s 实速，之间按倍速压缩
  const ups = stageUps.filter(([s]) => s >= 2 && s < 8);
  const norm = [];
  for (const [s, t] of ups) {
    const a = Math.max(cursor, t - 1.5), b = t + 2.5;
    if (a - cursor > 0.3) norm.push([cursor, a, 'fast']);
    norm.push([a, b, 'real']);
    cursor = b;
  }
  const ceremonyStart = victoryT - 6; // 化龙前最后一口之前
  if (ceremonyStart - cursor > 0.3) norm.push([cursor, ceremonyStart, 'fast']);
  norm.push([ceremonyStart, endT, 'real']);
  // 计算快放倍速使总时长≈budget
  const realTotal = 10 + norm.filter((n) => n[2] === 'real').reduce((a, n) => a + n[1] - n[0], 0);
  const fastTotal = norm.filter((n) => n[2] === 'fast').reduce((a, n) => a + n[1] - n[0], 0);
  speed = clamp(fastTotal / Math.max(8, budget - realTotal), 2, 12);
  for (const [a, b, k] of norm) add(a, b, k === 'real' ? 1 : speed);
  }
  console.log('segments', segs.map((s) => s.map((x) => +x.toFixed(1)).join('-')).join(' | '), 'fastSpeed', speed.toFixed(1));

  // 按 segment 生成 mp4 再 concat；统一 原始 780×1688 → 缩为 720×1558（保持 390:844）
  const OW = 720, OH = Math.round((720 * H) / W / 2) * 2; // 1558
  const tmp = join(dir, 'segs'); await mkdir(tmp, { recursive: true });
  const list = [];
  let i = 0;
  for (const [a, b, sp] of segs) {
    const f = join(tmp, `s${String(i++).padStart(2, '0')}.mp4`);
    const vf = `trim=start=${a}:end=${b},setpts=(PTS-STARTPTS)/${sp},scale=${OW}:${OH}:flags=lanczos,fps=30,format=yuv420p`;
    ff(['-i', src, '-filter_complex', `[0:v]${vf}[v]`, '-map', '[v]', '-an', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', f]);
    list.push(`file '${f}'`);
  }
  await writeFile(join(tmp, 'list.txt'), list.join('\n'));
  const full = join(outDir, `playtest-${date}.mp4`);
  ff(['-f', 'concat', '-safe', '0', '-i', join(tmp, 'list.txt'), '-c', 'copy', '-movflags', '+faststart', full]);
  const small = join(outDir, `playtest-${date}-small.mp4`);
  ff(['-i', full, '-vf', 'scale=480:-2', '-c:v', 'libx264', '-crf', '26', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', small]);
  console.log('video', full, small);
  await writeFile(join(dir, 'segments.json'), JSON.stringify({ segs, speed }, null, 2));
}

const cmd = process.argv[2];
if (cmd === 'record') await record();
else if (cmd === 'edit') await edit();
else console.log('usage: node scripts/playtest-sonnet.mjs record|edit');
