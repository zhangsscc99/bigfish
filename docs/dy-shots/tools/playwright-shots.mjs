// Playwright driver for the official CLI simulator (preview --no-open).
// Usage: node playwright-shots.mjs <simURL> <outDir> <prefix> <390|360|412> [--full]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/wangyuting/bigfish-wt/cover/node_modules/playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const dyRoot = path.resolve(here, '../../../douyin');
const bust = '?t=' + Date.now();
const { computeFeedLayout } = await import(pathToFileURL(path.join(dyRoot, 'scenes/feed.js')).href + bust);
const { computeCoverLayout } = await import(pathToFileURL(path.join(dyRoot, 'dy-cover.js')).href + bust);
const { computeDetailLayout } = await import(pathToFileURL(path.join(dyRoot, 'dy-hud.js')).href + bust);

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
await page.waitForTimeout(5500);

const phoneSel = '[class*="_phone_"]';
const frameSel = 'iframe[class*="_gameFrame_"]';

const rect = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b, width: r - l, height: b - t });
const FEED_SAFE = { safeArea: rect(12, 116, S.w - 12, S.h - 83 - 141), avoidAreas: [rect(S.w - 61, 356 - (844 - S.h), S.w, 658 - (844 - S.h))] };
const DETAIL_SAFE = { safeArea: rect(30, 108, S.w - 44, S.h - 20), avoidAreas: [] };

async function setPhone(feed) {
  if (size === '390') return;
  await page.evaluate(({ S, feed }) => {
    const phone = document.querySelector('[class*="_phone_"]');
    phone.style.width = S.w + 'px';
    phone.style.height = S.h + 'px';
    const f = document.querySelector('iframe[class*="_gameFrame_"]');
    f.style.width = S.w + 'px';
    f.style.height = (feed ? S.h - 83 : S.h) + 'px';
    const enter = document.querySelector('button[class*="_enter_"]');
    if (enter) {
      const top = S.h - 83 - 141;
      enter.style.top = top + 'px';
      enter.style.bottom = (S.h - top - 38) + 'px';
    }
  }, { S, feed });
  await page.waitForTimeout(500);
}

async function setSafe(feed) {
  if (size === '390') return;
  await gameFrame().evaluate(sa => globalThis.__dy.setSafe(sa), feed ? FEED_SAFE : DETAIL_SAFE);
  await page.waitForTimeout(350);
}

function gameFrame() { return page.frames().find(f => f.url().includes('/__games/')); }

async function grab() {
  for (let w = 0; w < 40 && !gameFrame(); w++) await page.waitForTimeout(200);
  if (!gameFrame()) throw new Error('gameFrame not found');
  const already = await gameFrame().evaluate(() => Boolean(globalThis.__dy)).catch(() => false);
  if (already) return;

  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Debugger.enable');
  let ok = false;
  for (let i = 0; i < 160 && !ok; i++) {
    const paused = new Promise(r => cdp.once('Debugger.paused', r));
    await cdp.send('Debugger.pause');
    const ev = await paused;
    for (const cf of ev.callFrames) {
      const r = await cdp.send('Debugger.evaluateOnCallFrame', {
        callFrameId: cf.callFrameId,
        expression: "(typeof session!=='undefined' && typeof app!=='undefined' && typeof view!=='undefined') ? (globalThis.__dy={session, app, view, get box(){return box}, get scene(){return activeName}, setSafe(sa){ snapshot = sa; relayout(applyCanvasSize()); }}, 'ok') : 'miss'",
      }).catch(() => null);
      if (r?.result?.value === 'ok') { ok = true; break; }
    }
    await cdp.send('Debugger.resume');
    if (!ok) await page.waitForTimeout(30);
  }
  await cdp.send('Debugger.disable');
  await cdp.detach();
  if (!ok) throw new Error('could not attach to game session');
}

async function geo() {
  const g = await gameFrame().evaluate(() => {
    const d = globalThis.__dy;
    return { box: d.box, feedBox: d.app.feedBox ?? d.box, view: { ...d.view }, scene: d.scene, designPerCss: d.app.designPerCss };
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
  return {
    mode: s.mode,
    stage: s.player.stage,
    xp: s.player.xp,
    lives: s.player.lives,
    eaten: s.stats.eatenCount,
    muted: globalThis.__dy.session.audio.muted,
    scene: globalThis.__dy.scene,
    phase: globalThis.__dy.session.ceremony.phase,
    delayTimer: Number((s.victoryDelayTimer || 0).toFixed(2)),
  };
});

async function enterDetail() {
  const r = await page.evaluate(() => {
    for (const el of document.querySelectorAll('button, [role="button"], div, span')) {
      if (el.childElementCount === 0 && el.textContent?.trim() === '进入详情') {
        const b = el.getBoundingClientRect();
        if (b.width > 40) return b.toJSON();
      }
    }
    return null;
  });
  if (!r) throw new Error('no 进入详情');
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await page.waitForTimeout(1400);
}

try {
  // 回到 Feed 冷启动
  const restart = page.locator('button', { hasText: '重新开始' }).first();
  if (await restart.count()) { await restart.click(); await page.waitForTimeout(4500); }
  await setPhone(true);
  await grab();
  await setSafe(true);
  let g = await geo();
  log('feed box', JSON.stringify(g.box), 'feedBox', JSON.stringify(g.feedBox), 'dpc', g.designPerCss.toFixed(3));
  const feed = computeFeedLayout(g.feedBox, g.designPerCss);
  const frameBox = await page.locator(frameSel).boundingBox();
  const enterRect = await page.evaluate(() => {
    for (const el of document.querySelectorAll('button, [role="button"], div, span')) {
      if (el.childElementCount === 0 && el.textContent?.trim() === '进入详情') {
        const b = el.getBoundingClientRect();
        if (b.width > 40) return b.toJSON();
      }
    }
    return null;
  });
  const rel = r => {
    const c = g.rectCss(r);
    return {
      x: +(c.x - frameBox.x).toFixed(2),
      y: +(c.y - frameBox.y).toFixed(2),
      w: +c.w.toFixed(2),
      h: +c.h.toFixed(2),
      cx: +(c.x - frameBox.x + c.w / 2).toFixed(2),
    };
  };
  const visH = Math.min(feed.tapBtn.h, 94);
  const tapVis = { x: feed.tapBtn.x, y: feed.tapBtn.y + (feed.tapBtn.h - visH) / 2, w: feed.tapBtn.w, h: visH };
  report.feedMetrics = {
    cssW: frameBox.width,
    cssH: frameBox.height,
    screenCx: +(frameBox.width / 2).toFixed(2),
    feedBox: g.feedBox,
    rawBox: g.box,
    title: rel(feed.titleRect),
    sub: rel(feed.subRect),
    dragon: rel(feed.dragonRect),
    chain: rel(feed.chainRect),
    tapHit: rel(feed.tapBtn),
    tapVis: rel(tapVis),
    hint: rel(feed.hintRect),
    enterDetailPill: enterRect ? {
      x: +(enterRect.x - frameBox.x).toFixed(2),
      y: +(enterRect.y - frameBox.y).toFixed(2),
      w: +enterRect.width.toFixed(2),
      h: +enterRect.height.toFixed(2),
      cx: +(enterRect.x - frameBox.x + enterRect.width / 2).toFixed(2),
    } : null,
  };
  log('feedMetrics', JSON.stringify(report.feedMetrics));
  report.feedTapCss = g.rectCss(feed.tapBtn);
  const s0 = await st();
  report.steps.push({ feedBeforeTap: s0 });
  log('before feed tap', JSON.stringify(s0));
  await shot('feed');

  // 单击 Feed 试玩一次（验证只保留点击反馈，无 +N 经验 飘字、不改写任何进度）
  await tapRect(g.rectCss(feed.tapBtn), 60);
  await page.waitForTimeout(80);
  await shot('feed-tap');
  const s1 = await st();
  report.steps.push({ feedTap: s1 });
  log('after feed tap', JSON.stringify(s1));

  // 进详情：应展示网页版同款首屏封面（title 模式）
  await enterDetail();
  await setPhone(false);
  await page.waitForTimeout(500);
  await grab();
  await setSafe(false);
  g = await geo();
  log('detail box', JSON.stringify(g.box), 'dpc', g.designPerCss.toFixed(3));
  const cov = computeCoverLayout(g.box, g.designPerCss);
  const det = computeDetailLayout(g.box, g.designPerCss);
  report.startBtnCss = g.rectCss(cov.startBtn);
  report.muteBtnCss = g.rectCss(det.muteBtn);
  const coverState = await st();
  report.steps.push({ detailCover: coverState });
  log('detail cover state', JSON.stringify(coverState));
  await shot('detail-cover');

  // 点击金色「开始游戏」按钮进入游戏
  await tapRect(g.rectCss(cov.startBtn), 80);
  await page.waitForTimeout(500);
  const playState = await st();
  report.steps.push({ detailPlaying: playState });
  log('after startBtn', JSON.stringify(playState));
  await shot('detail-playing');

  // 测试静音开关
  const muteCss = g.rectCss(det.muteBtn);
  await tapRect(muteCss, 80);
  await page.waitForTimeout(150);
  report.steps.push({ afterMute: await st() });
  await tapRect(muteCss, 60);
  await page.waitForTimeout(150);

  if (full) {
    // 游戏中（升级到第 5 阶鲸鱼，验证 HUD 数值与进度条）
    await gameFrame().evaluate(() => {
      const s = globalThis.__dy.session.sim;
      s.player.xp = 40 + 90 + 192 + 420 + 290;
      s.player.invulnTimer = 3;
      s.spawnTestCreature({ stage: 1, offsetX: 0, offsetY: 0 });
    });
    await page.waitForTimeout(1400);
    report.steps.push({ lateStage: await st() });
    await shot('late-stage');

    // 失败页：1 命撞神龙
    await gameFrame().evaluate(() => {
      const s = globalThis.__dy.session.sim;
      s.player.lives = 1;
      s.player.invulnTimer = 0;
      s.spawnTestCreature({ stage: 8, offsetX: 0, offsetY: 0 });
    });
    await page.waitForTimeout(2200);
    report.steps.push({ gameover: await st() });
    await shot('gameover');

    // 点重新开始回到游戏
    await tapRect(g.rectCss(det.goRestartBtn), 80);
    await page.waitForTimeout(400);
    report.steps.push({ afterRestart: await st() });

    // 化龙演出（保留 2.8s 延迟后再进入 5.5s 演出）
    await gameFrame().evaluate(() => {
      const s = globalThis.__dy.session.sim;
      s.player.xp = 99999;
      s.player.invulnTimer = 3;
      s.spawnTestCreature({ stage: 1, offsetX: 0, offsetY: 0 });
    });
    // 0.8s 时应仍在 playing（2.8s 化龙停留期内）
    await page.waitForTimeout(800);
    const dwellSt = await st();
    report.steps.push({ dragonDwell: dwellSt });
    log('dragon dwell @0.8s', JSON.stringify(dwellSt));

    // 等待超过 2.8s 延迟 + 约 1.8s 进入化龙演出中段，截取演出帧
    await page.waitForTimeout(3800);
    const cerSt = await st();
    report.steps.push({ ceremony: cerSt });
    log('ceremony @4.6s', JSON.stringify(cerSt));
    await shot('ceremony');

    // 等待演出播完进入 result 阶段，截取结算页
    await page.waitForTimeout(5200);
    const vicSt = await st();
    report.steps.push({ victory: vicSt });
    log('victory result', JSON.stringify(vicSt));
    await shot('victory');

    // 点击「继续遨游」进入 freeroam
    await tapRect(g.rectCss(det.vicContinueBtn), 80);
    await page.waitForTimeout(500);
    const roamSt = await st();
    report.steps.push({ freeroam: roamSt });
    await shot('freeroam');
  }
} catch (e) {
  report.error = String(e.stack || e);
  console.error(e);
} finally {
  report.errors = errors;
  fs.writeFileSync(path.join(outDir, prefix + 'report.json'), JSON.stringify(report, null, 1));
  log(JSON.stringify({ errors, error: report.error }));
  await browser.close();
}
