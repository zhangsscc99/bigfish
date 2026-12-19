#!/usr/bin/env node
/**
 * 《神龙：吞噬进化》网页版「不加速 1× 完整通关 + BGM + 轻度剪辑」录制脚本
 *
 * 特点：
 * - 竖屏 9:16（540×960 CSS 视口，deviceScaleFactor 2 → 1080×1920 原生 CDP Screencast，30fps CFR）
 * - 保持真实 1× 游玩速度，不变速、不抽帧加速
 * - 从封面页开始录：封面图/字体就绪后停留 ~2.2s，真实触控点击 #btn-start
 * - 全程仅用真实触控摇杆输入（CDP touchStart/touchMove/touchEnd）游玩至通关
 * - 仅只读调用 window.__BIGFISH_DEBUG__.getState()/getConfig()/getAudioState()/getCeremonyStats()
 * - 额外通过只读 Web Audio Destination 旁路录下游戏内 Web Audio 音效（eat/evolve/hurt/death），
 *   绝不干扰页面音频播放，也不修改游戏状态；若环境不支持则自动降级为纯 BGM
 * - 覆盖完整流程：封面 → 开始 → 蝌蚪到神龙（含全部进化）→ 化龙延迟 2.8s → 化龙演出 → 结算页
 *
 * 用法（仓库根目录）：
 *   env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node scripts/record-playthrough-bgm.mjs record
 *
 * 环境变量：
 *   BIGFISH_URL  默认 https://openfolio.uk/bigfish/
 *   OUT          原始产物目录，默认 docs/playtest/raw-rt
 *   COVER_HOLD   封面停留毫秒，默认 2400
 *   RESULT_HOLD  结算停留毫秒，默认 2800
 *   MAX_MIN      最长录制分钟，默认 15
 *   HEADED       1 则显示浏览器窗口
 */
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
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
const OUT = resolve(process.env.OUT || join(ROOT, 'docs/playtest/raw-rt'));
const DEFAULT_URL = 'https://openfolio.uk/bigfish/';

const W = 540;
const H = 960;
const DSF = 2; // 1080×1920
const MAX_MS = Number(process.env.MAX_MIN || 15) * 60_000;
const COVER_HOLD_MS = Number(process.env.COVER_HOLD || 2400);
const RESULT_HOLD_MS = Number(process.env.RESULT_HOLD || 2800);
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
  constructor(cdp, outPath, { fps = 30, quality = 92 } = {}) {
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
    if (type !== 'progress') {
      console.log(`[${(e.t / 1000).toFixed(2)}s | v=${e.vSec.toFixed(2)}s] ${type}`, JSON.stringify(extra));
    }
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

  // 只读 rAF 观测 + Web Audio SFX 旁路录轨（仅镜像发送到 ctx.destination 的节点，不改游戏行为）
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

    // Web Audio SFX tap
    const tap = (window.__SFX_TAP__ = {
      ok: false,
      error: null,
      startWallMs: 0,
      ctxCreatedAtMs: 0,
      connects: 0,
      chunks: [],
      recorder: null,
      mimeType: null,
      destNode: null,
    });
    try {
      const origConnect = AudioNode.prototype.connect;
      const ensureTap = (ctx) => {
        if (tap.destNode) return tap.destNode;
        try {
          const dest = ctx.createMediaStreamDestination();
          tap.destNode = dest;
          tap.ctxCreatedAtMs = Date.now();
          // Keep stream clock moving smoothly even during silence via a zero-gain constant source
          try {
            const osc = ctx.createOscillator();
            const z = ctx.createGain();
            z.gain.value = 0;
            osc.connect(z);
            z.connect(dest);
            osc.start();
          } catch {}
          const candidates = ['audio/webm;codecs=opus', 'audio/webm'];
          const mime = candidates.find((c) => window.MediaRecorder?.isTypeSupported?.(c)) || '';
          const rec = mime ? new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: 128000 }) : new MediaRecorder(dest.stream);
          tap.mimeType = rec.mimeType || mime || 'audio/webm';
          rec.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) tap.chunks.push(ev.data);
          };
          rec.start(500);
          tap.startWallMs = Date.now();
          tap.recorder = rec;
          tap.ok = true;
        } catch (err) {
          tap.error = String(err);
        }
        return tap.destNode;
      };

      AudioNode.prototype.connect = function patchedConnect(...args) {
        const res = origConnect.apply(this, args);
        try {
          const target = args[0];
          if (target && this.context && target === this.context.destination) {
            const dest = ensureTap(this.context);
            if (dest) {
              origConnect.call(this, dest);
              tap.connects++;
            }
          }
        } catch {}
        return res;
      };

      tap.exportBase64 = () =>
        new Promise((resolveExport) => {
          if (!tap.recorder || tap.recorder.state === 'inactive') {
            resolveExport({ ok: tap.ok, base64: null, startWallMs: tap.startWallMs, connects: tap.connects, mimeType: tap.mimeType, error: tap.error });
            return;
          }
          tap.recorder.onstop = async () => {
            try {
              const blob = new Blob(tap.chunks, { type: tap.mimeType || 'audio/webm' });
              const arr = new Uint8Array(await blob.arrayBuffer());
              let bin = '';
              const chunk = 0x8000;
              for (let i = 0; i < arr.length; i += chunk) {
                bin += String.fromCharCode.apply(null, arr.subarray(i, i + chunk));
              }
              resolveExport({
                ok: true,
                bytes: arr.length,
                base64: btoa(bin),
                startWallMs: tap.startWallMs,
                ctxCreatedAtMs: tap.ctxCreatedAtMs,
                connects: tap.connects,
                mimeType: tap.mimeType,
                error: tap.error,
              });
            } catch (err) {
              resolveExport({ ok: false, error: String(err), startWallMs: tap.startWallMs, connects: tap.connects });
            }
          };
          try {
            tap.recorder.requestData();
          } catch {}
          tap.recorder.stop();
        });
    } catch (err) {
      tap.error = String(err);
    }
  });

  log('nav_start', { url });
  await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForFunction(() => window.__BIGFISH_DEBUG__, null, { timeout: 30_000 });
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

  // 封面就绪后启动录像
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

  // 停留封面保证可读
  await sleep(600);
  await page.screenshot({ path: join(OUT, 'shot-cover.png') });
  await sleep(Math.max(400, COVER_HOLD_MS - 600));

  const brain = makeBrain(cfg);
  let attempt = 0;
  let attemptStart = 0;
  let lastStage = 0;
  let lastLives = 3;
  let lastEaten = -1;
  let lastProgressLogMs = 0;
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
    lastEaten = 0;
    dragonDelayLogged = false;
    cur = {
      attempt,
      startMs: attemptStart,
      startVSec: +recorder.toVideoSec(Date.now()).toFixed(3),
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
      await sleep(300);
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
      const eatenNow = s.stats?.eaten ?? s.stats?.eatenCount ?? 0;

      if (p.stage !== lastStage) {
        const ps = await page.evaluate(() => window.__BIGFISH_DEBUG__.getPerfStats?.());
        const fs = await page.evaluate(FRAME_STATS);
        perf.push({ attempt, stage: lastStage, game: ps, raf: fs });
        const sec = +((T() - attemptStart) / 1000).toFixed(2);
        cur.stageUp[p.stage] = sec;
        log('stage_up', { attempt, stage: p.stage, name: p.name, lives: p.lives, sec, eaten: eatenNow });
        await page.screenshot({ path: join(OUT, `shot-a${attempt}-stage${p.stage}.png`) }).catch(() => {});
        lastStage = p.stage;
      }

      if (s.victoryPending && !dragonDelayLogged) {
        dragonDelayLogged = true;
        log('dragon_delay_start', { attempt, stage: p.stage, victoryDelayTimer: +s.victoryDelayTimer.toFixed(2) });
        await sleep(750);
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
      cur.eaten = eatenNow;

      const d = brain(s, T());
      if (d.threats) cur.dangerTicks++;
      cur.minGap = Math.min(cur.minGap, d.minGap);
      cur.ticks++;

      const nowMs = T();
      if (eatenNow !== lastEaten || nowMs - lastProgressLogMs >= 250) {
        log('progress', {
          attempt,
          stage: p.stage,
          xp: p.xp,
          xpToNext: p.xpToNext,
          eaten: eatenNow,
          lives: p.lives,
          px: +p.x.toFixed(2),
          py: +p.y.toFixed(2),
          mode: d.mode,
          threats: d.threats,
          survivedSeconds: +s.survivedSeconds.toFixed(2),
          victoryPending: Boolean(s.victoryPending),
        });
        lastEaten = eatenNow;
        lastProgressLogMs = nowMs;
      }

      if (d.x === 0 && d.y === 0) await touch.release();
      else await touch.steer(d.x, d.y);

      if (nowMs - lastSample > 5000) {
        lastSample = nowMs;
        log('sample', {
          stage: p.stage,
          name: p.name,
          xp: p.xp,
          xpToNext: p.xpToNext,
          eaten: eatenNow,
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

      // 结算页停留足够时间确保可读
      await sleep(1000);
      await page.screenshot({ path: join(OUT, 'shot-settlement.png') }).catch(() => {});
      log('settlement_captured', { afterVictoryMs: T() - vStart });
      await sleep(Math.max(800, RESULT_HOLD_MS - 1000));
      won = true;
      continue;
    }

    await sleep(100);
  }

  await touch.release();
  const audioEnd = await page.evaluate(() => window.__BIGFISH_DEBUG__.getAudioState?.() ?? null).catch(() => null);
  log('end', { won, attempts: attempts.length, audioEnd, consoleIssueCount: consoleIssues.length });

  // 导出 Web Audio SFX 旁路录轨
  let sfxMeta = null;
  try {
    const exported = await page.evaluate(() => window.__SFX_TAP__?.exportBase64?.() ?? null);
    if (exported && exported.ok && exported.base64) {
      const sfxFile = 'sfx-raw.webm';
      const buf = Buffer.from(exported.base64, 'base64');
      await writeFile(join(OUT, sfxFile), buf);
      sfxMeta = {
        file: sfxFile,
        bytes: buf.length,
        mimeType: exported.mimeType,
        connects: exported.connects,
        startWallMs: exported.startWallMs,
        startVSec: +recorder.toVideoSec(exported.startWallMs).toFixed(3),
        error: exported.error,
      };
      console.log('SFX CAPTURED:', sfxMeta);
    } else {
      sfxMeta = { file: null, error: exported?.error || 'no_audio_captured', connects: exported?.connects ?? 0 };
      console.log('SFX NOT CAPTURED (will use BGM only):', sfxMeta);
    }
  } catch (err) {
    sfxMeta = { file: null, error: String(err) };
    console.log('SFX EXPORT FAILED:', err);
  }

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
    recorderStartWallMs: recorder.startWallMs,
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
    sfx: sfxMeta,
  };
  await writeFile(join(OUT, 'events.json'), JSON.stringify(meta, null, 2));
  console.log('RAW VIDEO:', rawVideoPath, `(${(st.size / 1024 / 1024).toFixed(2)} MB, recv=${recorder.receivedFrames}, written=${recorder.writtenFrames})`);
  console.log('WON:', won, 'attempts:', attempts.length, 'consoleIssues:', consoleIssues.length);
  if (!won) {
    process.exitCode = 1;
  }
}

const cmd = process.argv[2] || 'record';
if (cmd === 'record') await record();
else {
  console.log('Usage: node scripts/record-playthrough-bgm.mjs record');
  process.exit(1);
}
