#!/usr/bin/env node
/**
 * 《神龙：吞噬进化》网页版 20s 宣传视频录制 + 加速剪辑脚本
 *
 * 特点：
 * - 竖屏 9:16（540×960 CSS 视口，deviceScaleFactor 2 → 1080×1920 录像）
 * - 从封面页开始录：等封面图/字体就绪后停留约 2.6s，再通过真实触控点击 #btn-start
 * - 全程仅用真实触控摇杆输入（CDP touchStart/touchMove/touchEnd）游玩至通关
 * - 仅只读调用 window.__BIGFISH_DEBUG__.getState()/getConfig()/getAudioState()/getCeremonyStats()，
 *   绝不调用任何改状态接口（startGame/spawnCreature/setInvuln/stepSeconds/clearCreatures）
 * - 覆盖完整流程：封面 → 开始 → 蝌蚪到神龙（含进化提示）→ 化龙延迟 2.8s → 化龙演出（127 帧）→ 结算页
 * - ffmpeg 分段加速至总时长 20.0s（±0.5s），无音轨，H.264 / yuv420p / +faststart
 *
 * 用法（仓库根目录）：
 *   env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node scripts/record-promo20.mjs record
 *   env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node scripts/record-promo20.mjs edit [rawDir]
 *
 * 环境变量：
 *   BIGFISH_URL  默认 https://openfolio.uk/bigfish/
 *   OUT          原始产物目录，默认 docs/playtest/raw-promo20
 *   MAX_MIN      最长录制分钟，默认 15
 *   HEADED       1 则显示浏览器窗口
 */
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const fallback = '/Users/wangyuting/bigfish-wt/game/node_modules/playwright/index.mjs';
    if (existsSync(fallback)) {
      return await import(pathToFileURL(fallback).href);
    }
    throw new Error('Cannot locate playwright package. Install deps or check fallback path.');
  }
}

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const OUT = resolve(process.env.OUT || join(ROOT, 'docs/playtest/raw-promo20'));
const PLAYTEST_DIR = resolve(ROOT, 'docs/playtest');
const DEFAULT_URL = 'https://openfolio.uk/bigfish/';

const W = 540;
const H = 960;
const DSF = 2; // 1080×1920
const MAX_MS = Number(process.env.MAX_MIN || 15) * 60_000;
const TICK_MS = 45;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ───────────────────────── 只读决策 AI ─────────────────────────
function makeBrain(cfg) {
  let wander = { ang: Math.random() * Math.PI * 2, until: 0 };
  let targetId = null;
  const hit = (st) => cfg[st - 1].hitRadius;

  return function decide(s, now) {
    const p = s.player;
    const pr = p.hitRadius;
    const spd = cfg[p.stage - 1].playerSpeed;
    const ppu = s.camera.ppu;
    const halfW = W / 2 / ppu;
    const halfH = H / 2 / ppu;
    const cam = s.camera;

    const seen = s.creatures.filter(
      (c) => Math.abs(c.x - cam.x) < halfW + 1.5 && Math.abs(c.y - cam.y) < halfH + 1.5
    );

    let rx = 0;
    let ry = 0;
    let danger = 0;
    const threats = [];
    for (const c of seen) {
      if (c.stage <= p.stage) continue;
      const cr = hit(c.stage);
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = Math.hypot(dx, dy);
      const cspd = Math.hypot(c.vx, c.vy);
      const T = 1.6;
      let tStar = 0;
      if (cspd > 1e-3) tStar = clamp(-(dx * c.vx + dy * c.vy) / (cspd * cspd), 0, T);
      const qx = dx + c.vx * tStar;
      const qy = dy + c.vy * tStar;
      const qd = Math.hypot(qx, qy);
      const gapNow = d - (cr + pr);
      const gapQ = qd - (cr + pr);
      const safe = pr * 1.4 + cr * 0.55 + spd * 0.35;
      const g = Math.min(gapNow, gapQ);
      threats.push({ c, dx, dy, d, cr, safe, g });
      if (g < safe) {
        const w = Math.pow(clamp((safe - g) / safe, 0, 1), 1.2) * 3.2;
        let ax = -(qx + dx * 0.6);
        let ay = -(qy + dy * 0.6);
        const al = Math.hypot(ax, ay) || 1;
        ax /= al;
        ay /= al;
        let sx = 0;
        let sy = 0;
        if (cspd > 1e-3) {
          const nx = -c.vy / cspd;
          const ny = c.vx / cspd;
          const side = Math.sign(-(dx * nx + dy * ny)) || 1;
          sx = nx * side;
          sy = ny * side;
        }
        rx += (ax * 0.7 + sx * 0.5) * w;
        ry += (ay * 0.7 + sy * 0.5) * w;
        danger = Math.max(danger, w);
      }
    }

    let best = null;
    let bestScore = -Infinity;
    for (const c of seen) {
      if (c.stage > p.stage) continue;
      const cc = cfg[c.stage - 1];
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = Math.hypot(dx, dy);
      const tI = clamp(d / Math.max(spd, 1), 0, 2.0);
      const ix = c.x + c.vx * tI;
      const iy = c.y + c.vy * tI;
      let risk = 0;
      for (const t of threats) {
        const dd = Math.hypot(ix - (p.x + t.dx), iy - (p.y + t.dy));
        if (dd < t.safe + t.cr) risk += 1;
      }
      let score = (cc.preyXp / (d + 4)) * (c.stage === p.stage ? 1.0 : 0.85) / (1 + risk * 3);
      if (c.id === targetId) score *= 1.35;
      if (score > bestScore) {
        bestScore = score;
        best = { c, ix, iy };
      }
    }

    let vx = 0;
    let vy = 0;
    let mode = 'wander';
    if (best) {
      targetId = best.c.id;
      let ax = best.ix - p.x;
      let ay = best.iy - p.y;
      const al = Math.hypot(ax, ay) || 1;
      ax /= al;
      ay /= al;
      vx = ax + rx;
      vy = ay + ry;
      mode = danger > 0 ? 'chase+avoid' : 'chase';
    } else {
      targetId = null;
      if (now > wander.until) {
        const a = wander.ang + (Math.random() - 0.5) * 1.6;
        wander = { ang: a, until: now + 2200 + Math.random() * 2000 };
      }
      vx = Math.cos(wander.ang) + rx;
      vy = Math.sin(wander.ang) + ry;
      mode = danger > 0 ? 'wander+avoid' : 'wander';
    }
    const len = Math.hypot(vx, vy);
    if (len < 1e-3) return { x: 0, y: 0, mode, minGap: 99, threats: 0 };
    return {
      x: vx / len,
      y: vy / len,
      mode,
      danger,
      minGap: threats.length ? Math.min(...threats.map((t) => t.g)) : 99,
      threats: threats.filter((t) => t.g < t.safe).length,
    };
  };
}

// ───────────────────────── 真实触控摇杆 ─────────────────────────
class Touch {
  constructor(page, cdp) {
    this.page = page;
    this.cdp = cdp;
    this.down = false;
    this.cx = 0;
    this.cy = 0;
  }
  async center() {
    const r = await this.page.locator('#joystick-base').boundingBox();
    if (!r) return false;
    this.cx = r.x + r.width / 2;
    this.cy = r.y + r.height / 2;
    return true;
  }
  async steer(dx, dy) {
    const R = 46;
    if (!this.down) {
      const ok = await this.center();
      if (!ok) return;
      await this.cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: Math.round(this.cx), y: Math.round(this.cy), id: 1 }],
      });
      this.down = true;
    }
    const x = Math.round(this.cx + dx * R);
    const y = Math.round(this.cy + dy * R);
    await this.cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y, id: 1 }],
    });
  }
  async release() {
    if (!this.down) return;
    await this.cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    this.down = false;
  }
}

async function tapSel(page, sel) {
  const b = await page.locator(sel).boundingBox();
  if (!b) return false;
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  return true;
}

const FRAME_STATS = () => {
  const m = window.__PT__;
  const a = m.frames.splice(0);
  if (!a.length) return null;
  a.sort((x, y) => x - y);
  const sum = a.reduce((p, c) => p + c, 0);
  const pc = (q) => a[Math.min(a.length - 1, Math.floor(a.length * q))];
  return {
    n: a.length,
    fps: +(1000 * a.length / sum).toFixed(1),
    p50: +pc(0.5).toFixed(1),
    p95: +pc(0.95).toFixed(1),
    p99: +pc(0.99).toFixed(1),
    max: +a[a.length - 1].toFixed(1),
    longtasks: m.long,
  };
};

// ───────────────────────── 1080×1920 CDP 实时录像器 ─────────────────────────
class ScreencastRecorder {
  constructor(cdp, outPath, { fps = 30, quality = 90 } = {}) {
    this.cdp = cdp;
    this.outPath = outPath;
    this.fps = fps;
    this.quality = quality;
    this.frameIntervalMs = 1000 / fps;
    this.ff = null;
    this.ffDone = null;
    this.startWallMs = 0;
    this.lastBuf = null;
    this.writtenFrames = 0;
    this.receivedFrames = 0;
    this.stopped = false;
    this._onFrame = this._onFrame.bind(this);
  }

  _writeFrame(buf) {
    if (!this.ff || !this.ff.stdin.writable || !buf) return;
    this.ff.stdin.write(buf);
    this.writtenFrames++;
  }

  _flushTo(nowMs) {
    if (!this.lastBuf || this.startWallMs === 0) return;
    const targetFrames = Math.floor((nowMs - this.startWallMs) / this.frameIntervalMs) + 1;
    // Cap huge gap fills (e.g., initial load) only if needed; normal gameplay is smooth.
    while (this.writtenFrames < targetFrames) {
      this._writeFrame(this.lastBuf);
    }
  }

  async _onFrame(f) {
    try {
      if (!this.stopped) {
        const nowMs = Date.now();
        const buf = Buffer.from(f.data, 'base64');
        if (this.startWallMs === 0) {
          this.startWallMs = nowMs;
        } else {
          // Fill all 30fps slots before this new frame with the previous frame
          this._flushTo(nowMs - this.frameIntervalMs * 0.5);
        }
        this.lastBuf = buf;
        this.receivedFrames++;
        const targetFrames = Math.floor((nowMs - this.startWallMs) / this.frameIntervalMs) + 1;
        while (this.writtenFrames < targetFrames) {
          this._writeFrame(this.lastBuf);
        }
      }
    } finally {
      await this.cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    }
  }

  async start() {
    this.ff = spawn(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-framerate',
        String(this.fps),
        '-i',
        '-',
        '-an',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        this.outPath,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] }
    );
    this.ffDone = new Promise((res, rej) => {
      this.ff.on('error', rej);
      this.ff.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}`))));
    });
    this.cdp.on('Page.screencastFrame', this._onFrame);
    await this.cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: this.quality,
      maxWidth: W * DSF,
      maxHeight: H * DSF,
      everyNthFrame: 1,
    });
  }

  /** 将事件时间戳对齐到录像时间轴（秒） */
  toVideoSec(wallMs) {
    if (!this.startWallMs) return 0;
    return Math.max(0, (wallMs - this.startWallMs) / 1000);
  }

  async stop() {
    if (this.stopped) return;
    this.stopped = true;
    await this.cdp.send('Page.stopScreencast').catch(() => {});
    this.cdp.off('Page.screencastFrame', this._onFrame);
    this._flushTo(Date.now());
    if (this.ff && this.ff.stdin.writable) {
      this.ff.stdin.end();
    }
    await this.ffDone;
  }
}

// ───────────────────────── 录制 ─────────────────────────
async function record() {
  const { chromium } = await loadPlaywright();
  await mkdir(OUT, { recursive: true });
  const url = process.env.BIGFISH_URL || DEFAULT_URL;
  console.log('Recording URL:', url);
  console.log(`Viewport: ${W}x${H} @ ${DSF}x (native ${W * DSF}x${H * DSF} CDP screencast → 30fps CFR)`);

  const browser = await chromium.launch({
    headless: !process.env.HEADED,
    args: [
      '--autoplay-policy=no-user-gesture-required',
      `--force-device-scale-factor=${DSF}`,
      `--window-size=${W},${H}`,
    ],
  });
  const ctx = await browser.newContext({
    viewport: null,
    isMobile: false,
    hasTouch: true,
  });

  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const rawVideoPath = join(OUT, 'session-raw.mp4');
  const recorder = new ScreencastRecorder(cdp, rawVideoPath, { fps: 30, quality: 92 });

  const t0 = Date.now();
  const T = () => Date.now() - t0;
  const events = [];
  const log = (type, extra = {}) => {
    const wallMs = Date.now();
    const e = { t: wallMs - t0, vSec: +recorder.toVideoSec(wallMs).toFixed(3), type, ...extra };
    events.push(e);
    console.log(`[${(e.t / 1000).toFixed(2)}s | v=${e.vSec.toFixed(2)}s] ${type}`, JSON.stringify(extra));
    return e;
  };

  const consoleIssues = [];
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) {
      consoleIssues.push({ t: T(), type: m.type(), text: m.text().slice(0, 300) });
    }
  });
  page.on('pageerror', (e) => {
    consoleIssues.push({ t: T(), type: 'pageerror', text: String(e).slice(0, 300) });
  });

  const touch = new Touch(page, cdp);

  // 只读 rAF 帧间隔观测（不碰游戏状态）
  await page.addInitScript(() => {
    const m = (window.__PT__ = { frames: [], long: 0, last: 0 });
    const loop = (t) => {
      if (m.last) m.frames.push(t - m.last);
      m.last = t;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    try {
      new PerformanceObserver((l) => {
        for (const _e of l.getEntries()) m.long++;
      }).observe({ entryTypes: ['longtask'] });
    } catch {}
  });

  log('nav_start', { url });
  await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForFunction(() => window.__BIGFISH_DEBUG__, null, { timeout: 30_000 });
  // 等待封面所有图片解码和字体就绪
  await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('#overlay-title img'));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) return img.decode?.().catch(() => {}) ?? Promise.resolve();
        return new Promise((res) => {
          const done = () => res();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 8000);
        });
      })
    );
    await document.fonts?.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  const viewportCheck = await page.evaluate(() => {
    const c = document.getElementById('game-canvas');
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      dpr: window.devicePixelRatio,
      canvasW: c?.width,
      canvasH: c?.height,
      mq680: window.matchMedia('(max-width: 680px)').matches,
    };
  });
  console.log('Viewport check:', viewportCheck);

  // 封面已完全就绪后再启动录像，确保首帧即为清晰完整的封面！
  await recorder.start();

  const pageTitle = await page.title();
  const cfg = await page.evaluate(() => window.__BIGFISH_DEBUG__.getConfig());
  const audioCover = await page.evaluate(() => window.__BIGFISH_DEBUG__.getAudioState?.() ?? null);
  const coverInfo = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('#overlay-title img')).map((img) => ({
      src: img.getAttribute('src'),
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
    }));
    const btn = document.getElementById('btn-start');
    const r = btn?.getBoundingClientRect();
    return {
      imgs,
      startBtnText: btn?.textContent?.trim(),
      startBtnRect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
      fontsLoaded: document.fonts ? [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family) : [],
    };
  });

  log('cover_ready', { pageTitle, viewportCheck, audioCover, coverInfo });

  // 在封面上停留 ~2.6s，保证封面清晰可读
  await sleep(600);
  await page.screenshot({ path: join(OUT, 'shot-cover.png') });
  await sleep(2000);

  const brain = makeBrain(cfg);
  let attempt = 0;
  let attemptStart = 0;
  let lastStage = 0;
  let lastLives = 3;
  let won = false;
  let dragonDelayLogged = false;
  let lastSample = 0;
  let lastMode = 'title';
  const attempts = [];
  const perf = [];
  const modeCount = {};
  let cur = null;

  const newAttempt = () => {
    attempt++;
    attemptStart = T();
    lastStage = 1;
    lastLives = 3;
    dragonDelayLogged = false;
    cur = {
      attempt,
      startMs: attemptStart,
      stageUp: { 1: 0 },
      hits: [],
      endMs: null,
      result: null,
      eaten: 0,
      minGap: 99,
      ticks: 0,
      dangerTicks: 0,
    };
    attempts.push(cur);
    log('attempt_start', { attempt });
  };

  while (T() < MAX_MS && !won) {
    const s = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState()).catch(() => null);
    if (!s) {
      await sleep(100);
      continue;
    }
    if (s.mode !== lastMode) {
      log('mode', { from: lastMode, to: s.mode });
      lastMode = s.mode;
    }
    modeCount[s.mode] = (modeCount[s.mode] || 0) + 1;

    if (s.mode === 'title' || s.mode === 'menu') {
      await touch.release();
      log('start_click', { attemptNext: attempt + 1 });
      await tapSel(page, '#btn-start');
      await sleep(350);
      continue;
    }

    if (s.mode === 'playing') {
      if (!cur || cur.endMs !== null) {
        newAttempt();
        await page.evaluate(() => window.__BIGFISH_DEBUG__.resetPerfStats?.());
        await page.evaluate(FRAME_STATS);
        const audioPlaying = await page.evaluate(() => window.__BIGFISH_DEBUG__.getAudioState?.() ?? null);
        log('audio_playing', { audioPlaying });
      }
      const p = s.player;
      if (p.stage !== lastStage) {
        const ps = await page.evaluate(() => window.__BIGFISH_DEBUG__.getPerfStats?.());
        const fs = await page.evaluate(FRAME_STATS);
        perf.push({ attempt, stage: lastStage, game: ps, raf: fs });
        const sec = +((T() - attemptStart) / 1000).toFixed(2);
        cur.stageUp[p.stage] = sec;
        log('stage_up', { attempt, stage: p.stage, name: p.name, lives: p.lives, sec, eaten: s.stats?.eaten ?? s.stats?.eatenCount ?? null });
        await page.screenshot({ path: join(OUT, `shot-a${attempt}-stage${p.stage}.png`) }).catch(() => {});
        lastStage = p.stage;
      }

      if (s.victoryPending && !dragonDelayLogged) {
        dragonDelayLogged = true;
        log('dragon_delay_start', { attempt, stage: p.stage, victoryDelayTimer: +s.victoryDelayTimer.toFixed(2) });
        await sleep(800);
        await page.screenshot({ path: join(OUT, 'shot-dragon-delay.png') }).catch(() => {});
      }

      if (p.lives < lastLives) {
        const near = s.creatures
          .filter((c) => c.stage > p.stage)
          .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        cur.hits.push({ t: +((T() - attemptStart) / 1000).toFixed(2), stage: p.stage, lives: p.lives, by: near?.slug });
        log('hit', { attempt, stage: p.stage, lives: p.lives, by: near?.slug });
      }
      lastLives = p.lives;
      cur.eaten = s.stats?.eaten ?? s.stats?.eatenCount ?? cur.eaten;

      const d = brain(s, T());
      if (d.threats) cur.dangerTicks++;
      cur.minGap = Math.min(cur.minGap, d.minGap);
      cur.ticks++;

      if (d.x === 0 && d.y === 0) await touch.release();
      else await touch.steer(d.x, d.y);

      if (T() - lastSample > 5000) {
        lastSample = T();
        log('sample', {
          stage: p.stage,
          name: p.name,
          xp: p.xp,
          xpToNext: p.xpToNext,
          lives: p.lives,
          mode: d.mode,
          creatures: s.creatureCount,
          fps: s.fps,
          victoryPending: s.victoryPending,
        });
      }
      await sleep(TICK_MS);
      continue;
    }

    if (s.mode === 'dead' || s.mode === 'gameover' || s.mode === 'dying' || s.mode === 'over') {
      await touch.release();
      if (cur && cur.endMs === null) {
        cur.endMs = T();
        cur.result = 'dead';
        log('dead', { attempt, stage: s.player.stage, sec: +((T() - attemptStart) / 1000).toFixed(2) });
      }
      await sleep(900);
      if (s.mode !== 'dying') {
        await tapSel(page, '#btn-restart');
        await sleep(900);
      }
      continue;
    }

    if (s.mode === 'victory') {
      await touch.release();
      const ps = await page.evaluate(() => window.__BIGFISH_DEBUG__.getPerfStats?.());
      const fs = await page.evaluate(FRAME_STATS);
      perf.push({ attempt, stage: 7, game: ps, raf: fs });
      cur.endMs = T();
      cur.result = 'victory';
      cur.stageUp[8] ??= +((T() - attemptStart) / 1000).toFixed(2);
      const vStart = T();
      log('victory_ceremony_start', {
        attempt,
        sec: +((vStart - attemptStart) / 1000).toFixed(2),
        stats: s.stats,
        survivedSeconds: +s.survivedSeconds.toFixed(2),
      });

      // 监控化龙演出阶段变化（ceremony -> merging -> result）
      let lastPhase = '';
      let ceremonyShotCount = 0;
      const pollStart = Date.now();
      while (Date.now() - pollStart < 18_000) {
        const phaseInfo = await page
          .evaluate(() => {
            const ov = document.getElementById('overlay-victory');
            const stats = window.__BIGFISH_DEBUG__.getCeremonyStats?.() ?? null;
            return {
              phase: ov?.dataset?.phase ?? '',
              restartDisabled: document.getElementById('btn-vic-restart')?.disabled ?? true,
              vicTime: document.getElementById('vic-time')?.textContent?.trim() ?? '',
              vicEaten: document.getElementById('vic-eaten')?.textContent?.trim() ?? '',
              stats,
            };
          })
          .catch(() => null);

        if (phaseInfo && phaseInfo.phase !== lastPhase) {
          lastPhase = phaseInfo.phase;
          log('victory_phase', {
            phase: lastPhase,
            afterVictoryMs: T() - vStart,
            framesDisplayed: phaseInfo.stats?.framesDisplayed,
            totalFrames: phaseInfo.stats?.totalFrames,
            uniqueFrames: phaseInfo.stats?.uniqueFrames,
            endedReason: phaseInfo.stats?.endedReason,
            vicTime: phaseInfo.vicTime,
            vicEaten: phaseInfo.vicEaten,
          });
        }

        const elapsed = Date.now() - pollStart;
        if (ceremonyShotCount === 0 && elapsed >= 1800) {
          ceremonyShotCount++;
          await page.screenshot({ path: join(OUT, 'shot-ceremony-mid.png') }).catch(() => {});
        }
        if (ceremonyShotCount === 1 && elapsed >= 3800) {
          ceremonyShotCount++;
          await page.screenshot({ path: join(OUT, 'shot-ceremony-late.png') }).catch(() => {});
        }

        if (lastPhase === 'result') {
          break;
        }
        await sleep(120);
      }

      const cerStats = await page.evaluate(() => window.__BIGFISH_DEBUG__.getCeremonyStats?.() ?? null).catch(() => null);
      log('ceremony_done', { cerStats, afterVictoryMs: T() - vStart });

      // 结算页停留 ~3.2s，确保后期 20s 成片里有清晰可读的结算定格
      await sleep(1200);
      await page.screenshot({ path: join(OUT, 'shot-settlement.png') }).catch(() => {});
      log('settlement_captured', { afterVictoryMs: T() - vStart });
      await sleep(2000);
      won = true;
      continue;
    }

    await sleep(100);
  }

  await touch.release();
  const audioEnd = await page.evaluate(() => window.__BIGFISH_DEBUG__.getAudioState?.() ?? null).catch(() => null);
  log('end', { won, attempts: attempts.length, audioEnd, consoleIssueCount: consoleIssues.length });

  await recorder.stop();
  await ctx.close();
  await browser.close();

  const st = await stat(rawVideoPath);
  const meta = {
    url,
    pageTitle,
    W,
    H,
    DSF,
    rawVideoFile: 'session-raw.mp4',
    receivedFrames: recorder.receivedFrames,
    writtenFrames: recorder.writtenFrames,
    recordedAt: new Date().toISOString(),
    rawVideoBytes: st.size,
    won,
    attempts,
    events,
    perf,
    consoleIssues,
    modeCount,
    audioCover,
    audioEnd,
  };
  await writeFile(join(OUT, 'events.json'), JSON.stringify(meta, null, 2));
  console.log('RAW VIDEO:', rawVideoPath, `(${(st.size / 1024 / 1024).toFixed(2)} MB, recv=${recorder.receivedFrames}, written=${recorder.writtenFrames})`);
  console.log('WON:', won, 'attempts:', attempts.length, 'consoleIssues:', consoleIssues.length);
  if (!won) {
    process.exitCode = 1;
  }
}

// ───────────────────────── ffmpeg 工具 ─────────────────────────
function ff(args) {
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + args.join(' '));
}

function probeDuration(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const m = (r.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) throw new Error('Could not determine duration for ' + file + '\n' + (r.stderr || '').slice(0, 400));
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

// ───────────────────────── 剪辑加速至 20.0s ─────────────────────────
async function edit() {
  const dir = resolve(process.argv[3] || OUT);
  const ev = JSON.parse(await readFile(join(dir, 'events.json'), 'utf8'));
  const src = join(dir, ev.rawVideoFile || 'session-raw.mp4');
  const videoDur = probeDuration(src);

  const findEv = (type, fromEnd = false) => {
    const arr = fromEnd ? [...ev.events].reverse() : ev.events;
    return arr.find((e) => e.type === type);
  };
  const evSec = (e, fallback) => (e && typeof e.vSec === 'number' ? e.vSec : e ? e.t / 1000 : fallback);

  const lastAttempt = ev.attempts[ev.attempts.length - 1];
  const startClickEv = [...ev.events]
    .reverse()
    .find((e) => e.type === 'start_click' && e.t <= lastAttempt.startMs + 200);
  const startClickT = clamp(evSec(startClickEv, 2.5), 0.5, videoDur);
  const dragonDelayEv = findEv('dragon_delay_start', true);
  const victoryEv = findEv('victory_ceremony_start', true);
  const resultEv = ev.events.find((e) => e.type === 'victory_phase' && e.phase === 'result');
  const endT = Math.min(videoDur, evSec(findEv('end', true), videoDur));

  if (!victoryEv) throw new Error('No victory event found in events.json!');

  const ceremonyStartT = clamp(evSec(victoryEv, endT - 8), startClickT + 1, endT);
  const delayStartT = clamp(dragonDelayEv ? evSec(dragonDelayEv, ceremonyStartT - 2.8) : ceremonyStartT - 2.8, startClickT + 0.5, ceremonyStartT - 0.3);
  const resultT = clamp(resultEv ? evSec(resultEv, ceremonyStartT + 5.5) : ceremonyStartT + 5.5, ceremonyStartT + 0.5, endT - 0.5);

  const trimStart = clamp(Number(process.env.COVER_START ?? 0), 0, Math.max(0, startClickT - 0.5));

  // 目标总时长 20.0s 的分段预算
  const targetCover = Number(process.env.T_COVER ?? 1.8);
  const targetDelay = Number(process.env.T_DELAY ?? 1.2);
  const targetCeremony = Number(process.env.T_CEREMONY ?? 3.0);
  const targetResult = Number(process.env.T_RESULT ?? 1.8);
  const targetTotal = Number(process.env.T_TOTAL ?? 20.0);
  const targetGame = Math.max(6.0, targetTotal - targetCover - targetDelay - targetCeremony - targetResult);

  const rawCover = Math.max(0.2, startClickT - trimStart);
  const rawGame = Math.max(0.5, delayStartT - startClickT);
  const rawDelay = Math.max(0.2, ceremonyStartT - delayStartT);
  const rawCeremony = Math.max(0.5, resultT - ceremonyStartT);
  const rawResult = Math.max(0.5, endT - resultT);

  const segs = [
    { name: 'cover', start: trimStart, end: startClickT, target: targetCover, speed: rawCover / targetCover },
    { name: 'gameplay', start: startClickT, end: delayStartT, target: targetGame, speed: rawGame / targetGame },
    { name: 'dragon_delay', start: delayStartT, end: ceremonyStartT, target: targetDelay, speed: rawDelay / targetDelay },
    { name: 'ceremony', start: ceremonyStartT, end: resultT, target: targetCeremony, speed: rawCeremony / targetCeremony },
    { name: 'settlement', start: resultT, end: endT, target: targetResult, speed: rawResult / targetResult },
  ];

  console.log('Source video duration:', videoDur.toFixed(2), 's');
  console.log('Segment plan (target total', targetTotal.toFixed(1), 's):');
  for (const s of segs) {
    console.log(
      `  ${s.name.padEnd(13)} ${s.start.toFixed(2)}s → ${s.end.toFixed(2)}s (raw ${(s.end - s.start).toFixed(2)}s) => ${s.target.toFixed(2)}s @ ${s.speed.toFixed(2)}x`
    );
  }

  const totalRaw = endT - trimStart;
  const avgSpeed = totalRaw / targetTotal;
  console.log(`Total raw span: ${totalRaw.toFixed(2)}s -> ${targetTotal.toFixed(2)}s (overall avg ${avgSpeed.toFixed(2)}x)`);

  // 用单次 filter_complex 拼接，避免多段编码时间基误差
  const OW = 1080;
  const OH = 1920;
  const filters = [];
  const concatInputs = [];
  segs.forEach((s, idx) => {
    filters.push(
      `[0:v]trim=start=${s.start.toFixed(4)}:end=${s.end.toFixed(4)},setpts=(PTS-STARTPTS)/${s.speed.toFixed(6)},fps=30[v${idx}]`
    );
    concatInputs.push(`[v${idx}]`);
  });
  filters.push(
    `${concatInputs.join('')}concat=n=${segs.length}:v=1:a=0,scale=${OW}:${OH}:in_range=pc:out_range=tv:flags=lanczos,fps=30,format=yuv420p[outv]`
  );

  await mkdir(PLAYTEST_DIR, { recursive: true });
  const fullOut = join(PLAYTEST_DIR, 'promo-20s.mp4');
  const crfFull = String(process.env.CRF_FULL || 23);
  ff([
    '-i', src,
    '-filter_complex', filters.join(';'),
    '-map', '[outv]',
    '-an',
    '-c:v', 'libx264',
    '-crf', crfFull,
    '-preset', 'medium',
    '-pix_fmt', 'yuv420p',
    '-color_range', 'tv',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-movflags', '+faststart',
    fullOut,
  ]);

  const smallOut = join(PLAYTEST_DIR, 'promo-20s-small.mp4');
  const crfSmall = String(process.env.CRF_SMALL || 29);
  ff([
    '-i', fullOut,
    '-vf', 'scale=720:1280:in_range=tv:out_range=tv:flags=lanczos,format=yuv420p',
    '-an',
    '-c:v', 'libx264',
    '-crf', crfSmall,
    '-maxrate', '1450k',
    '-bufsize', '2900k',
    '-preset', 'medium',
    '-pix_fmt', 'yuv420p',
    '-color_range', 'tv',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-movflags', '+faststart',
    smallOut,
  ]);

  const fullDur = probeDuration(fullOut);
  const fullSize = (await stat(fullOut)).size;
  const smallSize = (await stat(smallOut)).size;
  console.log(`Generated ${fullOut}: ${fullDur.toFixed(2)}s, ${(fullSize / 1024 / 1024).toFixed(2)} MB`);
  console.log(`Generated ${smallOut}: ${(smallSize / 1024 / 1024).toFixed(2)} MB`);

  // 从最终成片抽核对截图 + contact sheet
  const extractAt = (t, filename) => {
    const out = join(PLAYTEST_DIR, filename);
    ff(['-ss', t.toFixed(2), '-i', fullOut, '-frames:v', '1', '-update', '1', out]);
    return out;
  };

  extractAt(0.25, 'promo-1-cover.png');
  extractAt(targetCover + targetGame * 0.45, 'promo-2-mid.png');
  extractAt(targetCover + targetGame + targetDelay * 0.5, 'promo-3-dragon-delay.png');
  extractAt(targetCover + targetGame + targetDelay + targetCeremony * 0.45, 'promo-4-ceremony.png');
  extractAt(Math.max(0, fullDur - 0.5), 'promo-5-settlement.png');

  // 20 帧 contact sheet（每秒 1 帧，5 列 × 4 行，每格 270×480）
  const sheetOut = join(PLAYTEST_DIR, 'promo-contact-sheet.png');
  ff([
    '-i', fullOut,
    '-vf', "fps=1,scale=270:480:flags=lanczos,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='%{eif\\:floor(t)\\:d}s':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.65,tile=5x4:margin=4:padding=4:color=0x0b1320",
    '-frames:v', '1',
    '-update', '1',
    sheetOut,
  ]);
  console.log('Generated screenshots & contact sheet in', PLAYTEST_DIR);

  await writeFile(
    join(dir, 'segments.json'),
    JSON.stringify({ videoDur, trimStart, totalRaw, targetTotal, avgSpeed, fullDur, fullSize, smallSize, segs }, null, 2)
  );
}

const cmd = process.argv[2];
if (cmd === 'record') await record();
else if (cmd === 'edit') await edit();
else {
  console.log('Usage: node scripts/record-promo20.mjs record|edit [rawDir]');
  process.exit(1);
}
