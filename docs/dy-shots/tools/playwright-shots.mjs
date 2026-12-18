// Playwright driver for the official CLI simulator (preview --no-open).
// Usage: node shots.mjs <simURL> <outDir> <prefix> <390|360|412> [--full]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/Users/wangyuting/bigfish-wt/cover/node_modules/playwright');
const SRC = '/Users/wangyuting/bigfish-wt/douyin/douyin/';
const bust = '?t=' + Date.now();
const { computeFeedLayout } = await import(SRC + 'scenes/feed.js' + bust);
const { computeDetailLayout } = await import(SRC + 'dy-hud.js' + bust);

const [url, outDir, prefix, size = '390'] = process.argv.slice(2);
const full = process.argv.includes('--full');
fs.mkdirSync(outDir, { recursive: true });
const log = (...a) => console.log(...a);
const report = { size, steps: [] };

const SIZES = {
  390: { w: 390, h: 844 },
  360: { w: 360, h: 740 },
  412: { w: 412, h: 915 },
};
const S = SIZES[size];

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 480, height: 1000 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);

const phoneSel = '[class*="_phone_"]';
const frameSel = 'iframe[class*="_gameFrame_"]';

const rect = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b, width: r - l, height: b - t });
// 与默认 390×844 宿主同留边：Feed 顶 116 / 底 141 / 左右 12，右侧互动列 61 宽；详情 左 30 / 右 44 / 顶 108 / 底 20
const FEED_SAFE = { safeArea: rect(12, 116, S.w - 12, S.h - 83 - 141), avoidAreas: [rect(S.w - 61, 356 - (844 - S.h), S.w, 658 - (844 - S.h))] };
const DETAIL_SAFE = { safeArea: rect(30, 108, S.w - 44, S.h - 20), avoidAreas: [] };

async function setPhone(feed) {
  if (size === '390') return;
  await page.evaluate(({ S, feed }) => {
    const phone = document.querySelector('[class*="_phone_"]');
    const fit = document.querySelector('[class*="_fit_"]');
    // 外层 fit 保持 390×844，让模拟器按 scale(1) 显示；只把手机壳改成目标尺寸
    phone.style.width = S.w + 'px';
    phone.style.height = S.h + 'px';
    void fit;
    const f = document.querySelector('iframe[class*="_gameFrame_"]');
    f.style.width = S.w + 'px';
    f.style.height = (feed ? S.h - 83 : S.h) + 'px';
    // 平台主按钮与默认宿主一样紧贴 Feed 安全区底边（390×844 时 top 620 = 安全区底）
    const enter = document.querySelector('button[class*="_enter_"]');
    if (enter) { const top = S.h - 83 - 141; enter.style.top = top + 'px'; enter.style.bottom = (S.h - top - 38) + 'px'; }
  }, { S, feed });
  await page.waitForTimeout(600);
}

async function setSafe(feed) {
  if (size === '390') return;
  await gameFrame().evaluate(sa => globalThis.__dy.setSafe(sa), feed ? FEED_SAFE : DETAIL_SAFE);
  await page.waitForTimeout(400);
}

function gameFrame() { return page.frames().find(f => f.url().includes('/__games/')); }

async function grab() {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Debugger.enable');
  let ok = false;
  for (let i = 0; i < 120 && !ok; i++) {
    const paused = new Promise(r => cdp.once('Debugger.paused', r));
    await cdp.send('Debugger.pause');
    const ev = await paused;
    if (i < 3) log('paused at', ev.callFrames.slice(0, 4).map(c => c.functionName + '@' + c.url.slice(-40) + ':' + c.location.lineNumber).join(' | '));
    for (const cf of ev.callFrames) {
      const r = await cdp.send('Debugger.evaluateOnCallFrame', {
        callFrameId: cf.callFrameId,
        expression: "(typeof session!=='undefined' && typeof app!=='undefined' && typeof view!=='undefined') ? (globalThis.__dy={session, app, view, get box(){return box}, get scene(){return activeName}, setSafe(sa){ snapshot = sa; relayout(applyCanvasSize()); }}, 'ok') : 'miss'",
      }).catch(() => null);
      if (r?.result?.value === 'ok') { ok = true; break; }
    }
    await cdp.send('Debugger.resume');
    if (!ok) await page.waitForTimeout(50);
  }
  await cdp.send('Debugger.disable');
  await cdp.detach();
  if (!ok) throw new Error('could not attach to game session');
}

async function geo() {
  const g = await gameFrame().evaluate(() => {
    const d = globalThis.__dy;
    return { box: d.box, view: { ...d.view }, scene: d.scene, designPerCss: d.app.designPerCss };
  });
  const fr = await page.locator(frameSel).boundingBox();
  g.toCss = p => ({ x: fr.x + (p.x * g.view.scale + g.view.ox) / g.view.dpr, y: fr.y + (p.y * g.view.scale + g.view.oy) / g.view.dpr });
  g.rectCss = r => { const a = g.toCss({ x: r.x, y: r.y }); const b = g.toCss({ x: r.x + r.w, y: r.y + r.h }); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; };
  return g;
}

async function shot(name) {
  const clip = await page.locator(phoneSel).boundingBox();
  const file = path.join(outDir, prefix + name + '.png');
  await page.screenshot({ path: file, clip });
  report.steps.push({ shot: file });
  log('shot', file);
}

const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
async function tapRect(r, hold = 0, after = null) {
  const c = center(r);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  if (hold) await page.waitForTimeout(hold);
  if (after) await after();
  await page.mouse.up();
}
const st = () => gameFrame().evaluate(() => {
  const s = globalThis.__dy.session.sim;
  return { mode: s.mode, stage: s.player.stage, xp: s.player.xp, lives: s.player.lives, eaten: s.stats.eatenCount, muted: globalThis.__dy.session.audio.muted, scene: globalThis.__dy.scene, phase: globalThis.__dy.session.ceremony.phase };
});

async function enterDetail() {
  const r = await page.evaluate(() => {
    for (const el of document.querySelectorAll('button, [role="button"], div, span')) {
      if (el.childElementCount === 0 && el.textContent?.trim() === '进入详情') { const b = el.getBoundingClientRect(); if (b.width > 40) return b.toJSON(); }
    }
    return null;
  });
  if (!r) throw new Error('no 进入详情');
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await page.waitForTimeout(1200);
  await page.waitForFunction(() => true);
}

try {
  // 模拟器会话会记住上次的场景：先点外框「重新开始」回到 Feed 冷启动
  const restart = page.locator('button', { hasText: '重新开始' }).first();
  if (await restart.count()) { await restart.click(); await page.waitForTimeout(5000); }
  await setPhone(true);
  await grab();
  await setSafe(true);
  let g = await geo();
  log('feed box', JSON.stringify(g.box), 'dpc', g.designPerCss.toFixed(3), 'view', JSON.stringify(g.view));
  const feed = computeFeedLayout(g.box, g.designPerCss);
  report.feedTapCss = g.rectCss(feed.tapBtn);
  await shot('feed');
  // pressed state while holding
  // 宿主可能在抬起时一并送达按下/抬起，按下回显保留 0.15 s：抬起后立即截图
  await tapRect(g.rectCss(feed.tapBtn), 60);
  await shot('feed-press');
  await page.waitForTimeout(80);
  const s1 = await st();
  report.steps.push({ feedTap: s1 });
  await shot('feed-tap');
  log('after feed tap', JSON.stringify(s1));

  await enterDetail();
  await setPhone(false);
  await page.waitForTimeout(400);
  await grab();
  await setSafe(false);
  g = await geo();
  log('detail box', JSON.stringify(g.box), 'dpc', g.designPerCss.toFixed(3));
  let det = computeDetailLayout(g.box, g.designPerCss);
  await shot('detail-start');
  report.steps.push({ detailStart: await st() });

  // mute press -> muted -> unmute
  const muteCss = g.rectCss(det.muteBtn);
  report.muteCss = muteCss;
  await tapRect(muteCss, 120, () => shot('mute-press'));
  await page.waitForTimeout(150);
  report.steps.push({ afterMute: await st() });
  await shot('muted');
  await tapRect(muteCss);
  await page.waitForTimeout(150);
  report.steps.push({ afterUnmute: await st() });

  if (full) {
    // Mid-game: multi-stage overflow into stage 5 by eating a prey with banked xp.
    await gameFrame().evaluate(() => {
      const s = globalThis.__dy.session.sim;
      s.player.xp = 40 + 90 + 192 + 420 + 290; // overflow lands mid stage 5
      s.player.invulnTimer = 3;
      s.spawnTestCreature({ stage: 1, offsetX: 0, offsetY: 0 });
    });
    await page.waitForTimeout(1600);
    // joystick drag while capturing
    const jx = g.toCss({ x: 0, y: 0 });
    const joy = await gameFrame().evaluate(() => null);
    report.steps.push({ late: await st() });
    await shot('late-stage');

    // Game over: one life, park a dragon on the player.
    await gameFrame().evaluate(() => {
      const s = globalThis.__dy.session.sim;
      s.player.lives = 1; s.player.invulnTimer = 0;
      s.spawnTestCreature({ stage: 8, offsetX: 0, offsetY: 0 });
    });
    await page.waitForTimeout(2200);
    report.steps.push({ gameover: await st() });
    await shot('gameover');
    const goCss = g.rectCss(det.goRestartBtn);
    await tapRect(goCss, 120, () => shot('restart-press'));
    await page.waitForTimeout(400);
    report.steps.push({ afterRestart: await st() });

    // Victory: stage 7 one bite from dragon.
    await gameFrame().evaluate(() => {
      const s = globalThis.__dy.session.sim;
      s.player.xp = 99999; s.player.invulnTimer = 3;
      s.spawnTestCreature({ stage: 1, offsetX: 0, offsetY: 0 });
    });
    await page.waitForTimeout(5200);
    report.steps.push({ merging: await st() });
    await shot('victory-disabled');
    await page.waitForTimeout(1800);
    report.steps.push({ victory: await st() });
    await shot('victory');
    const vr = g.rectCss(det.vicRestartBtn), vc = g.rectCss(det.vicContinueBtn);
    await tapRect(vc, 120, () => shot('continue-press'));
    await page.waitForTimeout(500);
    report.steps.push({ afterContinue: await st() });
    await shot('freeroam');
    // back to victory for replay press: reach victory again
    await gameFrame().evaluate(() => {
      const d = globalThis.__dy; d.session.restartRun();
      const s = d.session.sim; s.player.xp = 99999; s.player.invulnTimer = 3;
      s.spawnTestCreature({ stage: 1, offsetX: 0, offsetY: 0 });
    });
    await page.waitForTimeout(7200);
    await tapRect(vr, 120, () => shot('replay-press'));
    await page.waitForTimeout(500);
    report.steps.push({ afterReplay: await st() });

    // fps sample on detail with joystick
    const jc = det.muteBtn; // placeholder unused
    const fps = await gameFrame().evaluate(() => new Promise(res => {
      const d = []; let last = performance.now(); const t0 = last;
      function f(n) { d.push(n - last); last = n; if (n - t0 > 2000) { d.sort((a, b) => a - b); const avg = d.reduce((a, b) => a + b, 0) / d.length; res({ n: d.length, fps: +(1000 / avg).toFixed(1), p50: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1) }); } else requestAnimationFrame(f); }
      requestAnimationFrame(f);
    }));
    report.detailFps = fps;
  }
} catch (e) {
  report.error = String(e.stack || e);
  console.error(e);
} finally {
  report.errors = errors;
  fs.writeFileSync(path.join(outDir, prefix + 'report.json'), JSON.stringify(report, null, 1));
  log(JSON.stringify({ errors, error: report.error, fps: report.detailFps }));
  await browser.close();
}
