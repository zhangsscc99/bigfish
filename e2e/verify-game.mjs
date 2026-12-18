#!/usr/bin/env node
/**
 * End-to-end Playwright verification suite for 神龙：吞噬进化 (Web MVP).
 * Serves the production `dist/` directory locally and verifies:
 *  - Virtual joystick control via Mouse (Desktop 1280x720) & real Touch (Mobile 390x844)
 *  - Keyboard Arrow keys & WASD completely disabled (no movement)
 *  - Three-lives system (same/lower edible keeps lives, higher deducts 1 + invuln + knockback,
 *    no duplicate loss during invuln, 3rd hit triggers Game Over + Restart, HUD icons stay in sync)
 *  - Evolution 1->2 & 1->8 victory, progression curves, infinite ocean, edge predator warning, FPS.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(rootDir, safeRel === '/' ? 'index.html' : safeRel);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const stat = fs.statSync(filePath);
      const total = stat.size;
      const range = req.headers.range;
      if (range && range.startsWith('bytes=')) {
        const [startStr, endStr] = range.replace(/^bytes=/, '').split('-');
        const start = startStr ? parseInt(startStr, 10) : 0;
        const end = endStr ? Math.min(parseInt(endStr, 10), total - 1) : total - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
          'Cache-Control': 'no-cache',
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': String(total),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function launchBrowser() {
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    if (fs.existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')) {
      return await chromium.launch({
        headless: true,
        channel: 'chrome',
      });
    }
    throw err;
  }
}

async function waitForMode(page, expectedMode, timeoutMs = 4000) {
  await page.waitForFunction(
    (m) => window.__BIGFISH_DEBUG__?.getState().mode === m,
    expectedMode,
    { timeout: timeoutMs }
  );
}

async function getJoystickCenter(page) {
  const rect = await page.locator('#joystick-base').boundingBox();
  assert(rect && rect.width >= 120 && rect.height >= 120, 'Joystick base should be visible with >=120px size');
  return {
    cx: rect.x + rect.width * 0.5,
    cy: rect.y + rect.height * 0.5,
    rect,
  };
}

async function ptrDown(page, cdp, useTouch, x, y) {
  if (useTouch) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: Math.round(x), y: Math.round(y), id: 1 }],
    });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'left' });
  }
}

async function ptrMove(page, cdp, useTouch, x, y) {
  if (useTouch) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.round(x), y: Math.round(y), id: 1 }],
    });
  } else {
    await page.mouse.move(x, y);
  }
}

async function ptrUp(page, cdp, useTouch) {
  if (useTouch) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } else {
    await page.mouse.up({ button: 'left' });
  }
}

async function tapPoint(page, cdp, useTouch, x, y) {
  if (useTouch) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: Math.round(x), y: Math.round(y), id: 2 }],
    });
    await page.waitForTimeout(30);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } else {
    await page.mouse.click(x, y);
  }
}

function angleDiffDeg(aRad, bRad) {
  let d = ((aRad - bRad) * 180) / Math.PI;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return Math.abs(d);
}

/**
 * Unified virtual joystick driver:
 * - Desktop: authentic mouse down -> move -> hold -> up
 * - Mobile: authentic Chromium CDP touchStart -> touchMove -> hold -> touchEnd (exercises Touch -> PointerEvents)
 */
async function dragJoystick(page, cdp, useTouch, { startOffsetX = 0, startOffsetY = 0, dx, dy, holdMs, onHeld = null }) {
  const { cx, cy } = await getJoystickCenter(page);
  const startX = cx + startOffsetX;
  const startY = cy + startOffsetY;
  const endX = startX + dx;
  const endY = startY + dy;
  const steps = 6;

  if (useTouch) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: Math.round(startX), y: Math.round(startY), id: 1 }],
    });
    for (let i = 1; i <= steps; i++) {
      const x = Math.round(startX + (dx * i) / steps);
      const y = Math.round(startY + (dy * i) / steps);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y, id: 1 }],
      });
      await page.waitForTimeout(16);
    }
    let heldResult = null;
    if (holdMs > 0) {
      await page.waitForTimeout(holdMs);
    }
    if (onHeld) {
      heldResult = await onHeld();
    }
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    return heldResult;
  }

  await page.mouse.move(startX, startY);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(endX, endY, { steps });
  let heldResult = null;
  if (holdMs > 0) {
    await page.waitForTimeout(holdMs);
  }
  if (onHeld) {
    heldResult = await onHeld();
  }
  await page.mouse.up({ button: 'left' });
  return heldResult;
}

async function getHudLivesSummary(page) {
  return page.evaluate(() => {
    const wrap = document.getElementById('hud-lives');
    const alive = wrap.querySelectorAll('.life-icon.is-alive').length;
    const lost = wrap.querySelectorAll('.life-icon.is-lost').length;
    return {
      dataLives: Number(wrap.dataset.lives),
      dataMaxLives: Number(wrap.dataset.maxLives),
      aliveIcons: alive,
      lostIcons: lost,
    };
  });
}

async function runSuiteForViewport(browser, baseUrl, label, viewport, isMobile) {
  console.log(`\n========== [${label}] ${viewport.width}x${viewport.height} (${isMobile ? 'Touch' : 'Mouse'} Joystick) ==========`);
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: isMobile ? 2 : 1,
    hasTouch: isMobile,
    isMobile,
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  const consoleErrors = [];
  const pageErrors = [];
  const initialRequests = [];
  const ceremonyRequests = [];
  const mp4Requests = [];
  const oceanResponses = [];
  const bgmResponses = [];
  let trackingInitial = true;
  let assertionCount = 0;
  const check = (cond, msg) => {
    assertionCount += 1;
    assert(cond, msg);
  };
  const checkEq = (actual, expected, msg) => {
    assertionCount += 1;
    assert.equal(actual, expected, msg);
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });
  page.on('request', (req) => {
    const u = req.url();
    if (u.includes('/fx/dragon-ascension/')) {
      ceremonyRequests.push({ url: u.replace(baseUrl, ''), ts: Date.now() });
    }
    if (u.includes('dragon-ascension-portrait.mp4') || u.endsWith('.mp4')) {
      mp4Requests.push({ url: u.replace(baseUrl, ''), ts: Date.now() });
    }
  });
  page.on('response', async (res) => {
    const isOcean = res.url().includes('/assets/ocean/ocean-bg.webp');
    const isBgm = res.url().includes('/audio/bgm.mp3');
    if (!trackingInitial && !isOcean && !isBgm) return;
    try {
      const buf = await res.body();
      const rec = {
        url: res.url().replace(baseUrl, ''),
        status: res.status(),
        bytes: buf.length,
        contentRange: res.headers()['content-range'] || '',
      };
      if (trackingInitial) initialRequests.push(rec);
      if (isOcean) oceanResponses.push(rec);
      if (isBgm) bgmResponses.push(rec);
    } catch {
      // ignore aborted
    }
  });

  // 1. Page load, canvas render, lazy assets, joystick & HUD layout safety
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__BIGFISH_DEBUG__), { timeout: 5000 });
  await page.waitForTimeout(250);
  trackingInitial = false;

  const canvasRect = await page.locator('#game-canvas').boundingBox();
  check(
    canvasRect && canvasRect.width >= viewport.width - 2 && canvasRect.height >= viewport.height - 2,
    `Canvas should fill viewport (${viewport.width}x${viewport.height})`
  );

  const totalInitialBytes = initialRequests.reduce((s, r) => s + r.bytes, 0);
  const loadedUrls = initialRequests.map((r) => r.url);
  check(!loadedUrls.some((url) => url.includes('/dragon-victory/')), 'Victory art must not load on the title screen');
  check(
    !loadedUrls.some((url) => url.includes('/fx/dragon-ascension/')) &&
      ceremonyRequests.length === 0 &&
      mp4Requests.length === 0,
    'Ascension ceremony WebP frames (and any mp4) must not load on the title screen'
  );
  const initialVideoCount = await page.evaluate(() => document.querySelectorAll('video').length);
  checkEq(initialVideoCount, 0, 'Page must contain zero <video> elements');
  check(
    !loadedUrls.some(
      (u) =>
        u.includes('shenlong-sheet') ||
        u.includes('peng-sheet') ||
        u.includes('kun-sheet') ||
        u.includes('shark-sheet')
    ),
    'High-stage sprite sheets (shark/kun/peng/shenlong) must be lazy-loaded, not fetched on initial screen'
  );

  const coverAssets = initialRequests.filter(r => r.url.includes('cover/'));
  const coverBytes = coverAssets.reduce((sum, r) => sum + r.bytes, 0);
  for (const file of ['ascension.webp', 'title.svg', 'start.svg', 'clouds.svg', 'orbit.svg', 'evolution.webp']) {
    checkEq(coverAssets.filter(r => r.url.endsWith('cover/' + file) && r.status === 200).length, 1,
      'Expected one successful cover request for ' + file);
  }
  check(coverBytes <= 218 * 1024, 'Cover art exceeds 218 KiB: ' + coverBytes);
  check(initialRequests.length <= 17 && totalInitialBytes <= 600 * 1024,
    'Initial load exceeds 17 requests or 600 KiB: ' + JSON.stringify(initialRequests));
  checkEq(oceanResponses.length, 0, 'Ocean background tile must stay lazy until gameplay starts (not on title screen)');
  checkEq(bgmResponses.length, 0, 'BGM must not be requested on the title screen');
  const titleAudio = await page.evaluate(() => window.__BIGFISH_DEBUG__.getAudioState());
  checkEq(titleAudio.created, false, 'BGM element must not be created on the title screen');
  checkEq(titleAudio.paused, true, 'BGM must not play on the title screen');

  const cover = page.locator('#overlay-title');
  const coverAnimations = () => cover.evaluate(el => el.getAnimations({ subtree: true }).length);
  check(await cover.isVisible() && await coverAnimations() > 0, 'Expected a visible animated title screen');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  checkEq(await coverAnimations(), 0, 'Reduced motion must stop all cover animations');
  const titleScreen = await cover.evaluate(el => {
    const title = el.querySelector('h1');
    const dragon = el.querySelector('.cover-scene img');
    const hero = dragon.getBoundingClientRect();
    const start = el.querySelector('#btn-start');
    const rect = start.getBoundingClientRect();
    const hint = el.querySelector('p');
    const chain = el.querySelector('.cover-evolution').getBoundingClientRect();
    return {
      docTitle: document.title,
      brand: title.getAttribute('aria-label'),
      lettering: title.querySelector('img').alt + ' · ' + title.querySelector('span').innerText,
      stages: [...el.querySelectorAll('.cover-labels span')].map(s => s.innerText).join('→'),
      hint: hint.innerText,
      singleLine: hint.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(hint).lineHeight)),
      art: dragon.currentSrc.endsWith('/cover/ascension.webp') &&
        dragon.naturalWidth === 1080 && dragon.naturalHeight === 1920,
      // In the source still, the whiskers start at y=80 and the tail ends at y=1425.
      fits: hero.width > 0 && hero.left >= 0 && hero.right <= innerWidth &&
        hero.top + hero.height * 80 / 1920 >= 0 && hero.top + hero.height * 1425 / 1920 <= innerHeight &&
        chain.bottom <= rect.top && rect.bottom <= hint.getBoundingClientRect().top &&
        hint.getBoundingClientRect().bottom <= innerHeight,
      button: start.innerText,
      tappable: !start.disabled && rect.height >= 44 && rect.width >= 44 && rect.left >= 0 &&
        rect.right <= innerWidth && document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === start,
    };
  });
  checkEq(titleScreen.docTitle, '神龙：吞噬进化', 'Document title');
  checkEq(titleScreen.brand, '神龙：吞噬进化 · 一尾蝌蚪 · 八阶化龙', 'Accessible cover title');
  checkEq(titleScreen.lettering, titleScreen.brand, 'Visible brand must match the accessible title');
  checkEq(titleScreen.stages, '蝌蚪→青蛙→金鱼→鲨鱼→鲸鱼→鲲→鹏→神龙', 'Visible evolution labels');
  check(titleScreen.singleLine && titleScreen.hint.includes('虚拟摇杆') && !/方向键|WASD/i.test(titleScreen.hint),
    'Expected one line of virtual joystick instructions');
  check(titleScreen.art && titleScreen.fits, 'Static dragon and controls must fit the viewport');
  check(titleScreen.button === '开始游戏' && titleScreen.tappable, 'Start button must be at least 44px and unobstructed');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  check(await coverAnimations() > 0, 'Cover motion must resume when permitted');

  // Verify cover 8-stage evolution illustration is loaded, complete (8 slots), and ends with Shenlong
  const coverChainCheck = await page.evaluate(async () => {
    const img = document.querySelector('.cover-chain');
    if (!img) return { exists: false };
    if (!img.complete) {
      await new Promise((r) => {
        img.onload = r;
        img.onerror = r;
      });
    }
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const widths = [88, 94, 100, 108, 118, 134, 142, 176];
    let left = 6;
    const slotOpaqueCounts = [];
    let lastSlotCrimsonPixels = 0;
    let lastSlotCharcoalPixels = 0;
    let lastSlotMinX = widths[7];
    let lastSlotMaxX = -1;
    let lastSlotMinY = c.height;
    let lastSlotMaxY = -1;
    for (let i = 0; i < widths.length; i++) {
      const x0 = left;
      const x1 = left + widths[i];
      let opaque = 0;
      for (let y = 0; y < c.height; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * c.width + x) * 4;
          if (data[idx + 3] >= 128) {
            opaque++;
            if (i === 7) {
              const lx = x - x0;
              if (lx < lastSlotMinX) lastSlotMinX = lx;
              if (lx > lastSlotMaxX) lastSlotMaxX = lx;
              if (y < lastSlotMinY) lastSlotMinY = y;
              if (y > lastSlotMaxY) lastSlotMaxY = y;
              if (data[idx] > 140 && data[idx] > data[idx + 1] + 40 && data[idx] > data[idx + 2] + 40) {
                lastSlotCrimsonPixels++;
              }
              if (data[idx] < 95 && data[idx + 1] < 95 && data[idx + 2] < 105) {
                lastSlotCharcoalPixels++;
              }
            }
          }
        }
      }
      slotOpaqueCounts.push(opaque);
      left += widths[i] + 44;
    }
    const lastSlotAspect =
      lastSlotMaxX >= lastSlotMinX
        ? (lastSlotMaxY - lastSlotMinY + 1) / Math.max(1, lastSlotMaxX - lastSlotMinX + 1)
        : 0;
    return {
      exists: true,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      alt: img.getAttribute('alt') || '',
      slotOpaqueCounts,
      lastSlotCrimsonPixels,
      lastSlotCharcoalPixels,
      lastSlotAspect,
    };
  });
  check(
    coverChainCheck.exists && coverChainCheck.naturalWidth === 1280 && coverChainCheck.naturalHeight === 128,
    `Cover evolution.webp must load at 1280x128, got ${coverChainCheck.naturalWidth}x${coverChainCheck.naturalHeight}`
  );
  checkEq(
    coverChainCheck.alt,
    '八阶进化，从蝌蚪到青蛙、金鱼、鲨鱼、鲸鱼、鲲、鹏，最终化为神龙',
    `Cover evolution alt text must reflect new 8-stage chain ending in 神龙, got: ${coverChainCheck.alt}`
  );
  check(
    coverChainCheck.slotOpaqueCounts.length === 8 &&
      coverChainCheck.slotOpaqueCounts.every((n) => n >= 300),
    `All 8 slots in cover evolution.webp must contain opaque creature art, got: ${JSON.stringify(coverChainCheck.slotOpaqueCounts)}`
  );
  check(
    coverChainCheck.lastSlotCrimsonPixels >= 400,
    `8th slot of cover evolution.webp must depict crimson-maned Shenlong, got ${coverChainCheck.lastSlotCrimsonPixels} crimson pixels`
  );
  check(
    coverChainCheck.lastSlotCharcoalPixels >= 600 &&
      coverChainCheck.lastSlotAspect > 0.15 &&
      coverChainCheck.lastSlotAspect <= 0.55,
    `8th slot of cover evolution.webp must depict horizontal charcoal-scaled Shenlong, got charcoal=${coverChainCheck.lastSlotCharcoalPixels}, aspect=${coverChainCheck.lastSlotAspect.toFixed(3)}`
  );

  // Start game via button
  checkEq(ceremonyRequests.length, 0, 'No ceremony requests through motion changes and until start');
  await page.click('#btn-start');
  await waitForMode(page, 'playing');
  await page.waitForTimeout(500);
  check(oceanResponses.length >= 1, 'Ocean background tile must be fetched once gameplay starts: ' + JSON.stringify(oceanResponses));
  const oceanOk = oceanResponses.find((r) => r.status === 200 && r.bytes > 40 * 1024 && r.bytes < 250 * 1024);
  check(Boolean(oceanOk), 'Ocean tile must load with 200 and 40-250 KiB: ' + JSON.stringify(oceanResponses));
  check(bgmResponses.length >= 1, 'BGM must be requested once gameplay starts: ' + JSON.stringify(bgmResponses));
  const expectedBgmBytes = fs.statSync(path.join(DIST_DIR, 'audio/bgm.mp3')).size;
  check(expectedBgmBytes > 100 * 1024 && expectedBgmBytes <= 1024 * 1024, `dist/audio/bgm.mp3 size out of budget: ${expectedBgmBytes}`);
  const bgmOk = bgmResponses.find((r) => (r.status === 200 || r.status === 206) && (r.bytes === expectedBgmBytes || r.contentRange.endsWith(`/${expectedBgmBytes}`)));
  check(Boolean(bgmOk), 'BGM response must be 200/206 matching built file size: ' + JSON.stringify(bgmResponses));
  const playingAudio = await page.evaluate(() => window.__BIGFISH_DEBUG__.getAudioState());
  checkEq(playingAudio.created, true, 'BGM element must exist during play');
  checkEq(playingAudio.loop, true, 'BGM must loop during play');
  checkEq(playingAudio.desired, true, 'BGM desired state must be true during play');
  checkEq(playingAudio.muted, false, 'BGM must default to unmuted');
  checkEq(playingAudio.paused, false, 'BGM must be playing after start click');
  await page.click('#btn-mute');
  const mutedAudio = await page.evaluate(() => window.__BIGFISH_DEBUG__.getAudioState());
  checkEq(mutedAudio.muted, true, 'Mute button must mute BGM');
  checkEq(mutedAudio.paused, true, 'Mute button must pause BGM');
  await page.click('#btn-mute');
  const unmutedAudio = await page.evaluate(() => window.__BIGFISH_DEBUG__.getAudioState());
  checkEq(unmutedAudio.muted, false, 'Second mute click must unmute BGM');
  checkEq(unmutedAudio.paused, false, 'Second mute click must resume BGM');
  check(await cover.isHidden() && await coverAnimations() === 0, 'Cover must stop animating during play');

  const joyVisible = await page.locator('#virtual-joystick').isVisible();
  check(joyVisible, `Virtual joystick must be visible on ${label}`);
  const { cx: joyCx, cy: joyCy, rect: joyRect } = await getJoystickCenter(page);
  const hudRect = await page.locator('#hud').boundingBox();
  check(hudRect && joyRect.y > hudRect.y + hudRect.height + 20, 'Joystick must not overlap top HUD');
  // Assert joystick is positioned in the lower-right comfort zone with safe edge margins
  check(
    joyCx > viewport.width * (isMobile ? 0.65 : 0.75),
    `Joystick center X must be in the right half on ${label} (cx=${joyCx.toFixed(1)}, W=${viewport.width})`
  );
  check(
    joyCy > viewport.height * 0.65,
    `Joystick center Y must be in the lower half on ${label} (cy=${joyCy.toFixed(1)}, H=${viewport.height})`
  );
  const rightMargin = viewport.width - (joyRect.x + joyRect.width);
  const bottomMargin = viewport.height - (joyRect.y + joyRect.height);
  check(
    rightMargin >= 20,
    `Joystick must keep >=20px right margin on ${label}, got ${rightMargin.toFixed(1)}px`
  );
  check(
    bottomMargin >= (isMobile ? 38 : 28),
    `Joystick must clear bottom safe area on ${label}, got ${bottomMargin.toFixed(1)}px`
  );
  // Ensure joystick does not block viewport center (where player spawns/swims)
  const centerX = viewport.width * 0.5;
  const centerY = viewport.height * 0.5;
  const joyOverlapsCenter =
    centerX >= joyRect.x &&
    centerX <= joyRect.x + joyRect.width &&
    centerY >= joyRect.y &&
    centerY <= joyRect.y + joyRect.height;
  check(!joyOverlapsCenter, `Joystick must not cover player center on ${label}`);
  // Debug FPS badge must remain off by default so player UI stays clean
  const debugBadgeCount = await page.locator('#debug-fps-badge').count();
  checkEq(debugBadgeCount, 0, 'Debug FPS overlay must be hidden by default');

  const initialHudLives = await getHudLivesSummary(page);
  checkEq(initialHudLives.dataLives, 3, 'Initial HUD data-lives should be 3');
  checkEq(initialHudLives.aliveIcons, 3, 'Initial HUD should display 3 alive life icons');
  checkEq(initialHudLives.lostIcons, 0, 'Initial HUD should display 0 lost life icons');
  console.log(
    `[PASS 1] Load, Lazy Assets & Layout: ${initialRequests.length} reqs, ${(totalInitialBytes / 1024).toFixed(1)} KB, joystick visible & clear of HUD/player, 3/3 lives HUD`
  );

  // 2. Assert keyboard Arrow keys & WASD do NOT move the player
  const beforeKeyState = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setStartGrace(0);
    return dbg.getState();
  });
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'KeyD', 'KeyW']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(120);
    const vecDuringKey = await page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector());
    checkEq(vecDuringKey.active, false, `Keyboard key ${key} must NOT activate movement input`);
    await page.keyboard.up(key);
  }
  const afterKeyState = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const keyDrift = Math.hypot(
    afterKeyState.player.x - beforeKeyState.player.x,
    afterKeyState.player.y - beforeKeyState.player.y
  );
  check(keyDrift < 0.01, `Keyboard Arrow/WASD keys must not move player (moved ${keyDrift.toFixed(4)}u)`);
  console.log(`[PASS 2] Keyboard Disabled: Arrow keys & WASD produced ${keyDrift.toFixed(4)}u movement (0 input)`);

  // 3. Virtual Joystick mechanics: lowered sensitivity curve (9px deadzone, 44px fullSpeed, exp 1.65) + outside-base + release stops
  // 3a. Deadzone test (drag ~6.7px <= 9px from off-center landing point -> 0 input)
  const deadzoneCheck = await dragJoystick(page, cdp, isMobile, {
    startOffsetX: -10,
    startOffsetY: 6,
    dx: 6,
    dy: 3,
    holdMs: 120,
    onHeld: () => page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector()),
  });
  checkEq(deadzoneCheck.active, false, 'Dragging within 9px deadzone should produce zero input');

  // 3b. Lowered-sensitivity progressive curve checks (15px gentle nudge, 26.5px mid push, 36px sub-max)
  const smallPushVec = await dragJoystick(page, cdp, isMobile, {
    startOffsetX: -6,
    startOffsetY: 0,
    dx: 15,
    dy: 0,
    holdMs: 120,
    onHeld: () => page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector()),
  });
  check(
    smallPushVec.active && smallPushVec.magnitude >= 0.02 && smallPushVec.magnitude <= 0.12,
    `Small drag (15px) should yield calm precision magnitude ~0.054 (was 0.30), got ${smallPushVec.magnitude}`
  );

  const midPushVec = await dragJoystick(page, cdp, isMobile, {
    startOffsetX: -6,
    startOffsetY: 0,
    dx: 27,
    dy: 0,
    holdMs: 120,
    onHeld: () => page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector()),
  });
  check(
    midPushVec.active && midPushVec.magnitude >= 0.25 && midPushVec.magnitude <= 0.42,
    `Mid drag (27px) should yield gentler progressive magnitude ~0.33 (was 0.70), got ${midPushVec.magnitude}`
  );

  const nearRimVec = await dragJoystick(page, cdp, isMobile, {
    startOffsetX: -6,
    startOffsetY: 0,
    dx: 36,
    dy: 0,
    holdMs: 120,
    onHeld: () => page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector()),
  });
  check(
    nearRimVec.active && nearRimVec.magnitude >= 0.56 && nearRimVec.magnitude <= 0.75,
    `36px drag should now stay sub-max (~0.65 vs old 1.00), got ${nearRimVec.magnitude}`
  );

  // 3c. Drag far OUTSIDE the joystick base inward (dx=-125, dy=-65 from lower-right) -> continues tracking at full magnitude 1.0 + diagonal movement
  const beforeDrag = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const fullOutVec = await dragJoystick(page, cdp, isMobile, {
    startOffsetX: 0,
    startOffsetY: 0,
    dx: -125,
    dy: -65,
    holdMs: 420,
    onHeld: () => page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector()),
  });
  const afterDrag = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  check(fullOutVec.active && fullOutVec.magnitude > 0.99, `Dragging outside base should track at full speed (1.0), got ${fullOutVec.magnitude}`);
  check(afterDrag.player.x < beforeDrag.player.x - 0.7, 'Joystick left-up drag should move player.x negative');
  check(afterDrag.player.y < beforeDrag.player.y - 0.3, 'Joystick left-up drag should move player.y negative');

  // 3d. Release immediately stops ("松手即停")
  const vecAfterRelease = await page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector());
  checkEq(vecAfterRelease.active, false, 'Releasing joystick must immediately clear active input');
  await page.waitForTimeout(320);
  const stoppedState = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const residualSpeed = Math.hypot(stoppedState.player.vx, stoppedState.player.vy);
  check(residualSpeed < 0.08, `Player should stop smoothly after release, residual speed=${residualSpeed.toFixed(3)}`);
  console.log(
    `[PASS 3] Virtual Joystick (${isMobile ? 'Touch' : 'Mouse'}): deadzone(<=9px)=0, 15px=${smallPushVec.magnitude.toFixed(3)}, 27px=${midPushVec.magnitude.toFixed(2)}, 36px=${nearRimVec.magnitude.toFixed(2)}, outside-base=${fullOutVec.magnitude.toFixed(2)}, moved (${(afterDrag.player.x - beforeDrag.player.x).toFixed(2)}u, ${(afterDrag.player.y - beforeDrag.player.y).toFixed(2)}u), release stop=${residualSpeed.toFixed(3)}u/s`
  );

  // 4. Real-collision evolution (Stage 1 -> Stage 2) + same/lower edible leaves lives intact
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(42);
    dbg.clearCreatures();
    dbg.setStartGrace(0);
    for (let i = 1; i <= 4; i++) {
      dbg.spawnCreature({ stage: 1, offsetX: i * 0.85, offsetY: 0, vx: 0, vy: 0 });
    }
  });
  await dragJoystick(page, cdp, isMobile, { dx: 60, dy: 0, holdMs: 1450 });

  const stage2State = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  checkEq(stage2State.player.stage, 2, 'Eating 4 tadpoles via virtual joystick should evolve to Stage 2 (青蛙)');
  check(stage2State.stats.eatenCount >= 4, `Should have eaten >=4 tadpoles, got ${stage2State.stats.eatenCount}`);
  checkEq(stage2State.player.lives, 3, 'Eating same-stage prey must NOT deduct lives');
  const hudStageText = await page.locator('#hud-stage-name').textContent();
  checkEq(hudStageText?.trim(), '青蛙', 'HUD should display 青蛙 after evolving to Stage 2');

  // Consecutive lower-stage (+10 XP) & same-stage (+18 XP) eating -> lives stay 3
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.spawnCreature({ stage: 1, offsetX: 1.05, offsetY: 0, vx: 0, vy: 0 });
  });
  const xpBeforeLower = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player.xp);
  await dragJoystick(page, cdp, isMobile, { dx: 60, dy: 0, holdMs: 480 });
  const afterLower = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const deltaLower = afterLower.player.xp - xpBeforeLower;
  checkEq(deltaLower, 10, `Eating lower-stage (Stage 1) should grant +10 XP, got ${deltaLower}`);
  checkEq(afterLower.player.lives, 3, 'Eating lower-stage prey must keep lives at 3');

  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.spawnCreature({ stage: 2, offsetX: 1.25, offsetY: 0, vx: 0, vy: 0 });
  });
  const xpBeforeSame = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player.xp);
  await dragJoystick(page, cdp, isMobile, { dx: 60, dy: 0, holdMs: 540 });
  const afterSame = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const deltaSame = afterSame.player.xp - xpBeforeSame;
  checkEq(deltaSame, 18, `Eating same-stage (Stage 2) should grant +18 XP, got ${deltaSame}`);
  check(deltaSame > deltaLower, 'Higher-stage prey must award strictly more XP than lower-stage prey');
  checkEq(afterSame.player.lives, 3, 'Consecutive lower/same-stage eating must keep lives at 3');
  console.log(
    `[PASS 4] Joystick Evolution & Edible Lives Safety: evolved 蝌蚪 -> 青蛙, lower=+${deltaLower} XP, same=+${deltaSame} XP, lives unchanged (3/3)`
  );

  // 5. Three-Lives System: higher-stage collision deducts 1 life, invuln blocks repeat hits, 3rd hit -> Game Over + Restart
  // Hit #1 (3 -> 2)
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.spawnCreature({ stage: 3, offsetX: 1.25, offsetY: 0, vx: 0, vy: 0 });
  });
  await dragJoystick(page, cdp, isMobile, { dx: 60, dy: 0, holdMs: 540 });
  const afterHit1 = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  checkEq(afterHit1.mode, 'playing', 'First higher-stage hit must NOT kill player');
  checkEq(afterHit1.player.lives, 2, 'First higher-stage hit should reduce lives 3 -> 2');
  check(afterHit1.player.invulnTimer > 0.8, `Post-hit invulnerability should be active, got ${afterHit1.player.invulnTimer}`);
  check(
    afterHit1.creatures.some((c) => c.stage === 3),
    'Higher-stage predator must NOT be eaten/removed on contact'
  );
  const hudLivesAfterHit1 = await getHudLivesSummary(page);
  checkEq(hudLivesAfterHit1.dataLives, 2, 'HUD data-lives should sync to 2');
  checkEq(hudLivesAfterHit1.aliveIcons, 2, 'HUD should show 2 alive life icons');
  checkEq(hudLivesAfterHit1.lostIcons, 1, 'HUD should show 1 lost life icon');

  // Invulnerability guard: colliding again during invuln window must NOT deduct a second life
  const afterInvulnOverlap = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.spawnCreature({ stage: 3, offsetX: 0.08, offsetY: 0, vx: 0, vy: 0 });
    return dbg.stepSeconds(0.25, { x: 0, y: 0 });
  });
  checkEq(afterInvulnOverlap.player.lives, 2, 'Colliding during invulnerability window must NOT deduct another life');
  checkEq(afterInvulnOverlap.mode, 'playing', 'Player must remain alive during invulnerability window');

  // Hit #2 (2 -> 1)
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.spawnCreature({ stage: 3, offsetX: 1.25, offsetY: 0, vx: 0, vy: 0 });
  });
  await dragJoystick(page, cdp, isMobile, { dx: 60, dy: 0, holdMs: 540 });
  const afterHit2 = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  checkEq(afterHit2.mode, 'playing', 'Second higher-stage hit must NOT kill player');
  checkEq(afterHit2.player.lives, 1, 'Second higher-stage hit should reduce lives 2 -> 1');
  const hudLivesAfterHit2 = await getHudLivesSummary(page);
  checkEq(hudLivesAfterHit2.aliveIcons, 1, 'HUD should show 1 alive life icon');
  checkEq(hudLivesAfterHit2.lostIcons, 2, 'HUD should show 2 lost life icons');

  // Hit #3 (1 -> 0 -> Game Over)
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.spawnCreature({ stage: 3, offsetX: 1.25, offsetY: 0, vx: 0, vy: 0 });
  });
  await dragJoystick(page, cdp, isMobile, { dx: 60, dy: 0, holdMs: 580 });
  await waitForMode(page, 'gameover', 3500);

  const gameOverState = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  checkEq(gameOverState.player.lives, 0, 'Lives should be 0 on Game Over');
  const killerText = await page.locator('#go-killer').textContent();
  check(killerText?.includes('金鱼'), `Game over overlay should name killer 金鱼, got: ${killerText}`);
  check(await page.locator('#btn-restart').isVisible(), 'Restart button should be visible on game over');

  // Restart restores full 3 lives & resets stage
  await page.click('#btn-restart');
  await waitForMode(page, 'playing');
  const restartedState = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  checkEq(restartedState.player.stage, 1, 'Restart should reset to Stage 1');
  checkEq(restartedState.player.lives, 3, 'Restart should restore 3 lives');
  checkEq(restartedState.stats.eatenCount, 0, 'Restart should reset eatenCount');
  const hudLivesRestart = await getHudLivesSummary(page);
  checkEq(hudLivesRestart.aliveIcons, 3, 'HUD should restore 3 alive life icons on restart');
  console.log(
    `[PASS 5] Three-Lives System: hit1(3->2, invuln=${afterHit1.player.invulnTimer.toFixed(2)}s, HUD=2/3) -> invuln guard(stays 2) -> hit2(2->1, HUD=1/3) -> hit3(0, "${killerText?.trim()}") -> restart(3/3 OK)`
  );

  // 6. Progression, Balance, 0.8x Speeds & Joystick Config assertions
  const { stagesCfg, balanceCfg, joyCfg } = await page.evaluate(() => ({
    stagesCfg: window.__BIGFISH_DEBUG__.getConfig(),
    balanceCfg: window.__BIGFISH_DEBUG__.getBalance(),
    joyCfg: window.__BIGFISH_DEBUG__.getJoystickConfig(),
  }));
  checkEq(stagesCfg.length, 8, 'Must have exactly 8 stages');
  checkEq(balanceCfg.maxLives, 3, 'Balance maxLives must be 3');
  check(balanceCfg.hitInvulnSeconds >= 1.2, 'Post-hit invuln duration must be >= 1.2s');
  checkEq(joyCfg.deadzonePx, 9, 'Joystick deadzonePx must be 9px');
  checkEq(joyCfg.fullSpeedPx, 44, 'Joystick fullSpeedPx must be 44px');
  checkEq(joyCfg.responseExponent, 1.65, 'Joystick responseExponent must be 1.65');
  const expectedSpeeds = [3.28, 4.08, 5.28, 8.8, 11.36, 19.6, 23.52, 28.0];
  for (let i = 0; i < 8; i++) {
    check(
      Math.abs(stagesCfg[i].playerSpeed - expectedSpeeds[i]) < 0.01,
      `Stage ${i + 1} playerSpeed must be 0.8x scaled (${expectedSpeeds[i]}), got ${stagesCfg[i].playerSpeed}`
    );
    const expectedScale = i === 6 ? 0.8 : 1.0;
    checkEq(
      stagesCfg[i].displayScale,
      expectedScale,
      `Stage ${i + 1} displayScale must be ${expectedScale}, got ${stagesCfg[i].displayScale}`
    );
  }
  checkEq(stagesCfg[6].hitRadius, 3.36, 'Stage 7 Peng hitRadius must scale 0.8x to 3.36u');
  check(
    balanceCfg.predatorChaseMaxRatio === 0.72 &&
      balanceCfg.preySpeedMinRatio === 0.42 &&
      balanceCfg.preySpeedMaxRatio === 0.66,
    'Relative creature speed ratios must remain invariant under global 0.8x speed scaling'
  );
  for (let i = 1; i < stagesCfg.length; i++) {
    check(
      stagesCfg[i].preyXp > stagesCfg[i - 1].preyXp,
      `preyXp must strictly increase: stage ${i} vs ${i + 1}`
    );
  }
  for (let i = 1; i < stagesCfg.length - 1; i++) {
    check(
      stagesCfg[i].xpToNext > stagesCfg[i - 1].xpToNext,
      `xpToNext must strictly increase: stage ${i} vs ${i + 1}`
    );
    const prevCount = stagesCfg[i - 1].xpToNext / stagesCfg[i - 1].preyXp;
    const currCount = stagesCfg[i].xpToNext / stagesCfg[i].preyXp;
    check(currCount > prevCount, `Same-tier prey count required must strictly increase: ${prevCount} -> ${currCount}`);
  }
  const expectedSlugs = ['tadpole', 'frog', 'goldfish', 'shark', 'whale', 'kun', 'peng', 'shenlong'];
  const expectedNames = ['蝌蚪', '青蛙', '金鱼', '鲨鱼', '鲸鱼', '鲲', '鹏', '神龙'];
  for (let i = 0; i < 8; i++) {
    checkEq(stagesCfg[i].slug, expectedSlugs[i], `Stage ${i + 1} slug must be ${expectedSlugs[i]}`);
    checkEq(stagesCfg[i].name, expectedNames[i], `Stage ${i + 1} name must be ${expectedNames[i]}`);
  }
  checkEq(stagesCfg[7].xpToNext, null, 'Stage 8 (神龙) should be the final stage');
  console.log('[PASS 6] Progression & Lives Config: 8 stages strictly increasing, maxLives=3, invuln=1.8s');

  // 7. Infinite Ocean: 30s straight travel with zero boundary & continuous spawning
  const infResult = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(101);
    dbg.setInvuln(35);
    const startX = dbg.getState().player.x;
    const after30s = dbg.stepSeconds(30, { x: 1, y: 0 });
    const nearbyCount = after30s.creatures.filter(
      (c) => Math.hypot(c.x - after30s.player.x, c.y - after30s.player.y) < after30s.camera.viewShortUnits * 2.4
    ).length;
    return {
      mode: after30s.mode,
      dx: after30s.player.x - startX,
      creatureCount: after30s.creatureCount,
      nearbyCount,
    };
  });
  check(infResult.mode === 'playing' || infResult.mode === 'victory', `Expected active mode after 30s, got ${infResult.mode}`);
  check(infResult.dx > 90, `Expected >90u unobstructed travel over 30s at 0.8x speed, got ${infResult.dx.toFixed(1)}u`);
  check(infResult.nearbyCount >= 10, `Expected >=10 nearby creatures, got ${infResult.nearbyCount}`);
  console.log(
    `[PASS 7] Infinite Ocean (30s): moved +${infResult.dx.toFixed(1)}u with zero boundary, ${infResult.nearbyCount}/${infResult.creatureCount} nearby`
  );

  // 8. Fair Predator Edge Warning BEFORE entering viewport
  const warnCheck = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(202);
    dbg.clearCreatures();
    dbg.setStartGrace(0);
    const st = dbg.getState();
    const halfW = (window.innerWidth / st.camera.ppu) * 0.5;
    dbg.spawnCreature({ stage: 2, offsetX: halfW + 2.0, offsetY: 0, vx: -2.4, vy: 0 });
    const after = dbg.stepSeconds(0.08, { x: 0, y: 0 });

    const w = after.warnings[0];
    let hasRedWarningPixel = false;
    if (w) {
      const canvas = document.getElementById('game-canvas');
      const ctx = canvas.getContext('2d');
      const dpr = canvas.width / window.innerWidth;
      const px = Math.round(w.screenX * dpr);
      const py = Math.round(w.screenY * dpr);
      const data = ctx.getImageData(Math.max(0, px - 12), Math.max(0, py - 12), 24, 24).data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 180 && data[i + 1] < 140 && data[i + 2] < 130) {
          hasRedWarningPixel = true;
          break;
        }
      }
    }
    const pred = after.creatures[0];
    return {
      warningCount: after.warnings.length,
      warning: w || null,
      stillOffscreen: pred ? pred.x > after.camera.x + halfW : false,
      hasRedWarningPixel,
    };
  });
  check(warnCheck.stillOffscreen, 'Predator should still be outside viewport when edge warning fires');
  check(warnCheck.warningCount >= 1 && warnCheck.warning?.edge === 'right', 'Expected right-edge predator warning');
  check(warnCheck.hasRedWarningPixel, 'Expected crimson edge-ripple warning rendered on canvas');
  // 8b. Verify predator escape remains reliable after global 0.8x speed scaling (S1 & S7)
  const escapeCheck = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    const testEscape = (targetStage, predStage, initDist) => {
      dbg.startGame(203 + targetStage);
      dbg.clearCreatures();
      dbg.setStartGrace(0);
      dbg.setInvuln(120);
      const plan = [[1, 4], [2, 5], [3, 6], [4, 7], [5, 8], [6, 9]];
      for (const [st, cnt] of plan) {
        if (st >= targetStage) break;
        dbg.clearCreatures();
        for (let i = 0; i < cnt; i++) {
          dbg.spawnCreature({ stage: st, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
          dbg.stepSeconds(0.12, { x: 1, y: 0 });
        }
      }
      dbg.clearCreatures();
      dbg.setInvuln(5); // isolate pure chaser-vs-player speed test from random forward spawns while still checking real minDist > dangerThreshold
      const cfg = dbg.getConfig()[targetStage - 1];
      const predCfg = dbg.getConfig()[predStage - 1];
      const predChaseMax = cfg.playerSpeed * dbg.getBalance().predatorChaseMaxRatio;
      const dangerThreshold = (cfg.hitRadius + predCfg.hitRadius) * dbg.getBalance().dangerRadiusMultiplier;
      const spawned = dbg.spawnCreature({ stage: predStage, offsetX: -initDist, offsetY: 0, vx: predChaseMax, vy: 0 });
      let minDist = initDist;
      for (let step = 0; step < 25; step++) {
        const snap = dbg.stepSeconds(0.1, { x: 1, y: 0 });
        const pred = snap.creatures.find((c) => c.id === spawned.id);
        if (pred) {
          const d = Math.hypot(pred.x - snap.player.x, pred.y - snap.player.y);
          if (d < minDist) minDist = d;
        }
      }
      const after = dbg.getState();
      const pred = after.creatures.find((c) => c.id === spawned.id);
      const endDist = pred ? Math.hypot(pred.x - after.player.x, pred.y - after.player.y) : 0;
      return {
        initDist,
        minDist: Number(minDist.toFixed(2)),
        endDist: Number(endDist.toFixed(2)),
        gained: Number((endDist - initDist).toFixed(2)),
        neverCaught: minDist > dangerThreshold,
      };
    };
    return {
      s1: testEscape(1, 2, 2.2),
      s7: testEscape(7, 8, 16.0),
    };
  });
  check(
    escapeCheck.s1.neverCaught && escapeCheck.s1.gained >= 1.5,
    `Stage 1 player at 0.8x speed must cleanly outrun chasing predator, got ${JSON.stringify(escapeCheck.s1)}`
  );
  check(
    escapeCheck.s7.neverCaught && escapeCheck.s7.gained >= 12.0,
    `Stage 7 Peng at 0.8x speed must cleanly outrun chasing Shenlong, got ${JSON.stringify(escapeCheck.s7)}`
  );
  console.log(
    `[PASS 8] Fair Predator Warning & 0.8x Escape: edge="${warnCheck.warning.edge}" intensity=${warnCheck.warning.intensity.toFixed(2)}, S1 escape +${escapeCheck.s1.gained.toFixed(2)}u, S7 escape +${escapeCheck.s7.gained.toFixed(2)}u`
  );

  // 9. Live FPS measurement while steering actively with the Virtual Joystick
  await page.evaluate(() => {
    window.__BIGFISH_DEBUG__.startGame(303);
  });
  const fpsSamples = await dragJoystick(page, cdp, isMobile, {
    dx: -60,
    dy: -20,
    holdMs: 0,
    onHeld: () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            let frames = 0;
            const start = performance.now();
            function count(ts) {
              frames++;
              if (ts - start >= 1200) {
                const measured = (frames * 1000) / (ts - start);
                resolve({
                  measuredFps: Number(measured.toFixed(1)),
                  engineFps: window.__BIGFISH_DEBUG__.getState().fps,
                });
              } else {
                requestAnimationFrame(count);
              }
            }
            requestAnimationFrame(count);
          })
      ),
  });
  check(fpsSamples.measuredFps >= 25, `Expected smooth FPS >= 25 in headless Chromium, got ${fpsSamples.measuredFps}`);
  console.log(`[PASS 9] Performance: measured ${fpsSamples.measuredFps} fps (engine avg ${fpsSamples.engineFps} fps)`);

  // 9b. Feed real prey through collision detection:
  //     - Verify zero <video> elements and zero .mp4 requests throughout the entire session
  //     - Verify Stages 1-6 and Stage 7 (0 XP) make ZERO ceremony frame requests
  //     - Verify Stage 7 (>=30% XP) prefetches ceremony manifest + WebP frames in background (stays idle/not playing)
  //     - Verify final bite triggers native Canvas 2D 24fps WebP playback -> seamless 1.0s merging -> result screen
  //     - Verify bounded sliding ImageBitmap window & GPU cleanup on completion
  //     - Verify non-skippable playback (zero skip controls/copy, clicks/taps/keys mid-animation & merging cannot skip,
  //       result actions stay hidden/disabled until ~5.5s completion), restart, re-trigger, continue freeroam,
  //       full playback under reduced-motion, and network error fallback.
  const feedToPreVictory = async ({ verifyLazyPrefetch = false } = {}) => {
    await page.evaluate(() => window.__BIGFISH_DEBUG__.startGame(274));
    if (verifyLazyPrefetch) {
      // Advance through Stages 1-6 (up to 8/9 Kuns in Stage 6) and assert ZERO ceremony requests
      const s6State = await page.evaluate(() => {
        const dbg = window.__BIGFISH_DEBUG__;
        dbg.setInvuln(120);
        const feed = (stage) => {
          dbg.clearCreatures();
          dbg.spawnCreature({ stage, offsetX: 0.1, offsetY: 0, vx: 0, vy: 0 });
          dbg.stepSeconds(0.12);
        };
        for (const cfg of dbg.getConfig().slice(0, 6)) {
          const count = cfg.xpToNext / cfg.preyXp - Number(cfg.stage === 6);
          for (let i = 0; i < count; i++) feed(cfg.stage);
        }
        return {
          stage: dbg.getState().player.stage,
          ceremonyStats: dbg.getCeremonyStats(),
        };
      });
      await page.waitForTimeout(160);
      checkEq(s6State.stage, 6, 'Pre-prefetch check should be at Stage 6 (鲲)');
      checkEq(s6State.ceremonyStats.fetchedFrames, 0, 'Ceremony frames must remain unrequested through Stages 1-6');
      checkEq(ceremonyRequests.length, 0, `Stages 1-6 must not request ceremony frames, got ${ceremonyRequests.length}`);
      checkEq(mp4Requests.length, 0, `Stages 1-6 must make zero mp4 requests, got ${mp4Requests.length}`);

      // Evolve Stage 6 -> Stage 7 (0 XP) and verify no same-frame prefetch contention
      const s7Zero = await page.evaluate(() => {
        const dbg = window.__BIGFISH_DEBUG__;
        dbg.clearCreatures();
        dbg.spawnCreature({ stage: 6, offsetX: 0.1, offsetY: 0, vx: 0, vy: 0 });
        dbg.stepSeconds(0.12);
        return {
          stage: dbg.getState().player.stage,
          xp: dbg.getState().player.xp,
          ceremonyStats: dbg.getCeremonyStats(),
        };
      });
      await page.waitForTimeout(160);
      checkEq(s7Zero.stage, 7, 'Should evolve to Stage 7 (鹏)');
      checkEq(s7Zero.xp, 0, 'Fresh Stage 7 starts at 0 XP');
      checkEq(ceremonyRequests.length, 0, 'S6->S7 evolution frame (0 XP) must not trigger ceremony prefetch yet');

      // Feed 9 Pengs (3,240/3,600 XP): crosses 30% threshold (1,080 XP) & last-bite portrait threshold
      const before = await page.evaluate(() => {
        const dbg = window.__BIGFISH_DEBUG__;
        for (let i = 0; i < 9; i++) {
          dbg.clearCreatures();
          dbg.spawnCreature({ stage: 7, offsetX: 0.1, offsetY: 0, vx: 0, vy: 0 });
          dbg.stepSeconds(0.12);
        }
        return dbg.getState();
      });
      // Wait for deferred Stage 7 idle-paced WebP prefetch to initiate & pre-decode initial frames
      await page.waitForFunction(
        () => {
          const st = window.__BIGFISH_DEBUG__?.getCeremonyStats();
          return Boolean(st && st.fetchedFrames >= 4 && st.activeDecodedFrames >= 1);
        },
        null,
        { timeout: 5000 }
      );
      const preBiteCheck = await page.evaluate(() => ({
        portraitSrc: document.getElementById('vic-dragon')?.getAttribute('src') || null,
        ceremonyStats: window.__BIGFISH_DEBUG__.getCeremonyStats(),
      }));
      check(
        ceremonyRequests.length >= 2 && ceremonyRequests.some((r) => r.url.endsWith('.webp')),
        'Stage 7 (>=30% XP) must initiate background WebP ceremony prefetch before the final bite'
      );
      check(
        preBiteCheck.ceremonyStats.fetchedFrames >= 4 && preBiteCheck.ceremonyStats.activeDecodedFrames <= 10,
        `Prefetch should buffer frames with bounded initial decode window, got ${JSON.stringify(preBiteCheck.ceremonyStats)}`
      );
      check(
        !preBiteCheck.ceremonyStats.playing && preBiteCheck.ceremonyStats.currentTime === 0,
        'Prefetched ceremony player must remain idle (not playing) during Stage 7 gameplay'
      );
      checkEq(mp4Requests.length, 0, 'Zero mp4 requests allowed during Stage 7 prefetch');
      return { before, ...preBiteCheck };
    }

    return page.evaluate(() => {
      const dbg = window.__BIGFISH_DEBUG__;
      dbg.setInvuln(120);
      const feed = (stage) => {
        dbg.clearCreatures();
        dbg.spawnCreature({ stage, offsetX: 0.1, offsetY: 0, vx: 0, vy: 0 });
        dbg.stepSeconds(0.12);
      };
      for (const cfg of dbg.getConfig().slice(0, 7)) {
        const count = cfg.xpToNext / cfg.preyXp - Number(cfg.stage === 7);
        for (let i = 0; i < count; i++) feed(cfg.stage);
      }
      return {
        before: dbg.getState(),
        portraitSrc: document.getElementById('vic-dragon')?.getAttribute('src') || null,
        ceremonyStats: dbg.getCeremonyStats(),
      };
    });
  };

  const winDragon = async ({
    steer = false,
    verifyLazyPrefetch = false,
    minFloorSeconds = null,
    measureDelay = false,
  } = {}) => {
    const pre = await feedToPreVictory({ verifyLazyPrefetch });
    if (steer) {
      const { cx, cy } = await getJoystickCenter(page);
      await ptrDown(page, cdp, isMobile, cx - 48, cy);
      check(await page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector().active), 'Steer into the final bite');
    }
    const evolveRes = await page.evaluate((minSec) => {
      const dbg = window.__BIGFISH_DEBUG__;
      if (minSec !== null) {
        const cur = dbg.getState().survivedSeconds;
        const pad = minSec + 0.15 - cur;
        if (pad > 0) dbg.stepSeconds(pad);
      }
      if (window.__DRAGON_DELAY_OBSERVER__) {
        try {
          window.__DRAGON_DELAY_OBSERVER__.disconnect();
        } catch {
          // ignore
        }
      }
      const ov = document.getElementById('overlay-victory');
      const probe = {
        evolvedPerfMs: null,
        ceremonyStartedPerfMs: null,
        ceremonyStartedWallMs: null,
      };
      window.__DRAGON_DELAY_PROBE__ = probe;
      const obs = new MutationObserver(() => {
        if (probe.ceremonyStartedPerfMs === null && ov?.dataset.phase === 'ceremony') {
          probe.ceremonyStartedPerfMs = performance.now();
          probe.ceremonyStartedWallMs = Date.now();
        }
      });
      if (ov) obs.observe(ov, { attributes: true, attributeFilter: ['data-phase'] });
      window.__DRAGON_DELAY_OBSERVER__ = obs;

      dbg.resetPerfStats();
      dbg.clearCreatures();
      dbg.spawnCreature({ stage: 7, offsetX: 0.1, offsetY: 0, vx: 0, vy: 0 });
      // Advance a single physics tick (1/60s) so the real collision evolves Stage 7->8
      // without artificially fast-forwarding the post-evolution celebration dwell timer.
      dbg.stepSeconds(1 / 60);
      probe.evolvedPerfMs = performance.now();
      return {
        evolved: dbg.getState(),
        delayConfigMs: dbg.getBalance().dragonCeremonyDelayMs,
        ceremonyStats: dbg.getCeremonyStats(),
        phase: ov?.dataset.phase || null,
      };
    }, minFloorSeconds);

    const { evolved, delayConfigMs } = evolveRes;
    check(
      Number.isFinite(delayConfigMs) && delayConfigMs >= 2500,
      `Configured dragonCeremonyDelayMs must be >= 2500ms, got ${delayConfigMs}`
    );
    checkEq(evolved.player.stage, 8, 'Final bite must evolve immediately to Stage 8 Shenlong');
    checkEq(evolved.player.slug, 'shenlong', 'Stage 8 slug must be shenlong');
    checkEq(evolved.mode, 'playing', 'Game must stay in live playing ocean during post-evolution dragon dwell');
    check(
      evolved.victoryPending && evolved.victoryDelayTimer >= 2.5,
      `Post-evolution dwell timer must be active and >= 2.5s, got pending=${evolved.victoryPending}, timer=${evolved.victoryDelayTimer}`
    );
    check(
      evolved.toast && evolved.toast.text === '腾海化龙 · 终阶达成',
      `Dragon evolution toast "腾海化龙 · 终阶达成" must be visible during dwell, got ${JSON.stringify(evolved.toast)}`
    );
    check(!await page.locator('#overlay-victory').isVisible(), 'Victory ceremony overlay must NOT cover screen immediately upon evolving');
    check(
      !evolveRes.ceremonyStats.playing && evolveRes.phase === null,
      `Ceremony must not start immediately after evolution, got phase=${evolveRes.phase}, playing=${evolveRes.ceremonyStats.playing}`
    );

    if (measureDelay) {
      check(await page.locator('#virtual-joystick').isVisible(), 'Joystick must stay visible and usable during Shenlong dwell');
      await page.waitForTimeout(1000);
      const mid1 = await page.evaluate(() => ({
        state: window.__BIGFISH_DEBUG__.getState(),
        ceremonyStats: window.__BIGFISH_DEBUG__.getCeremonyStats(),
        phase: document.getElementById('overlay-victory')?.dataset.phase || null,
        victoryHidden: document.getElementById('overlay-victory')?.classList.contains('hidden') ?? true,
      }));
      const swimDist = Math.hypot(mid1.state.player.x - evolved.player.x, mid1.state.player.y - evolved.player.y);
      checkEq(mid1.state.mode, 'playing', 'At ~1.0s post-evolution, game must still be in live playing mode');
      checkEq(mid1.state.player.stage, 8, 'Player must remain Stage 8 Shenlong during dwell');
      check(mid1.state.victoryPending, 'victoryPending must remain true at ~1.0s post-evolution');
      check(mid1.victoryHidden && mid1.phase === null && !mid1.ceremonyStats.playing, 'Ceremony must still not have started at ~1.0s');
      check(
        swimDist > 2 && mid1.state.player.animFrame !== evolved.player.animFrame,
        `Shenlong must remain controllable and animated in live ocean during dwell (dist=${swimDist.toFixed(2)}u, anim=${evolved.player.animFrame.toFixed(1)}->${mid1.state.player.animFrame.toFixed(1)})`
      );
      checkEq(mid1.state.survivedSeconds, evolved.survivedSeconds, 'Completion clock must freeze at the exact moment of evolving to Shenlong');
      check(
        mid1.state.player.alive && mid1.state.player.lives === evolved.player.lives,
        'Shenlong must remain invulnerable with no life loss or death during dwell'
      );

      await page.waitForTimeout(1000);
      const mid2 = await page.evaluate(() => ({
        state: window.__BIGFISH_DEBUG__.getState(),
        ceremonyStats: window.__BIGFISH_DEBUG__.getCeremonyStats(),
        phase: document.getElementById('overlay-victory')?.dataset.phase || null,
        victoryHidden: document.getElementById('overlay-victory')?.classList.contains('hidden') ?? true,
      }));
      checkEq(mid2.state.mode, 'playing', 'At ~2.0s post-evolution (<2.5s), game must still be in live playing mode');
      check(mid2.victoryHidden && mid2.phase === null && !mid2.ceremonyStats.playing, 'Ceremony must still not have started at ~2.0s (<2.5s)');
      check(
        mid2.state.player.alive && mid2.state.player.lives === evolved.player.lives,
        'Shenlong must still have zero life loss or death at ~2.0s'
      );
    }

    await page.locator('#overlay-victory[data-phase="ceremony"]').waitFor({ timeout: 5500 });
    const afterDelay = await page.evaluate(() => {
      if (window.__DRAGON_DELAY_OBSERVER__) {
        try {
          window.__DRAGON_DELAY_OBSERVER__.disconnect();
        } catch {
          // ignore
        }
        window.__DRAGON_DELAY_OBSERVER__ = null;
      }
      const probe = window.__DRAGON_DELAY_PROBE__ || {};
      const endPerf = probe.ceremonyStartedPerfMs ?? performance.now();
      const endWall = probe.ceremonyStartedWallMs ?? Date.now();
      return {
        won: window.__BIGFISH_DEBUG__.getState(),
        delayMs: probe.evolvedPerfMs !== null ? Math.round(endPerf - probe.evolvedPerfMs) : -1,
        wonAt: endWall,
      };
    });
    check(
      afterDelay.delayMs >= 2500 && afterDelay.delayMs <= 4500,
      `Measured Stage-8 evolution to ceremony start delay must be >= 2500ms (and <= 4500ms), got ${afterDelay.delayMs}ms`
    );
    return { ...pre, evolved, won: afterDelay.won, wonAt: afterDelay.wonAt, delayMs: afterDelay.delayMs };
  };

  const assertNoSkipControls = async (targetPage, ctxLabel) => {
    const skipAudit = await targetPage.evaluate(() => {
      const bySelector = document.querySelectorAll(
        '#btn-vic-skip, #btn-skip, [data-skip], [aria-label*="跳过"], [title*="跳过"]'
      ).length;
      let byText = 0;
      for (const el of document.querySelectorAll('button, a, [role="button"], #overlay-victory *')) {
        if (el.children.length === 0 && (el.textContent || '').includes('跳过')) byText++;
      }
      const bodyTextHasSkip = (document.body?.innerText || '').includes('跳过');
      return { bySelector, byText, bodyTextHasSkip };
    });
    checkEq(skipAudit.bySelector, 0, `${ctxLabel}: page must not contain any skip button or [data-skip] element`);
    checkEq(skipAudit.byText, 0, `${ctxLabel}: page must not contain any element with "跳过" copy`);
    checkEq(skipAudit.bodyTextHasSkip, false, `${ctxLabel}: visible page text must not contain "跳过"`);
  };

  const victory = page.locator('#overlay-victory');
  const hero = page.locator('#vic-dragon');
  const restart = page.locator('#btn-vic-restart');
  const continueBtn = page.locator('#btn-vic-continue');
  const tap = (button) => (isMobile ? button.tap() : button.click());

  const { before, portraitSrc, won, wonAt, delayMs: dragonDelayMs, ceremonyStats: preStats } = await winDragon({
    steer: true,
    verifyLazyPrefetch: true,
    measureDelay: true,
  });
  check(!await page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector().active), 'Winning must release active joystick input');
  await ptrUp(page, cdp, isMobile);
  check(portraitSrc?.endsWith('dragon-victory/shenlong.webp'), 'Last-bite prefetch should select the new portrait');
  checkEq(before.player.stage, 7, 'Last bite must start at Peng');
  checkEq(before.player.xp, 3240, 'One more Peng should complete the evolution');
  checkEq(won.mode, 'victory', 'After dragon dwell delay, game should enter victory and freeze');
  check(await victory.isVisible(), 'Victory overlay must be visible upon ascending to Shenlong');
  check(!await page.locator('#virtual-joystick').isVisible(), 'Joystick must hide during victory');
  await assertNoSkipControls(page, 'ceremony');

  // Verify native Canvas 2D ceremony stage, zero <video> elements, viewport fill, z-index above HUD, and NO skip controls
  const canvasInspect = await page.evaluate(() => {
    const c = document.getElementById('vic-canvas');
    const stage = c?.parentElement || null;
    const ov = document.getElementById('overlay-victory');
    const hud = document.getElementById('hud');
    const stageRect = stage ? stage.getBoundingClientRect() : null;
    const cRect = c ? c.getBoundingClientRect() : null;
    return {
      exists: Boolean(c && c.tagName === 'CANVAS'),
      videoCount: document.querySelectorAll('video').length,
      phase: ov?.dataset.phase || null,
      overlayZ: ov ? Number(getComputedStyle(ov).zIndex) || 0 : 0,
      hudZ: hud ? Number(getComputedStyle(hud).zIndex) || 0 : 0,
      stageRect: stageRect ? { w: stageRect.width, h: stageRect.height } : null,
      cRect: cRect ? { w: cRect.width, h: cRect.height } : null,
    };
  });
  check(canvasInspect.exists, 'Ceremony canvas element #vic-canvas must exist');
  checkEq(canvasInspect.videoCount, 0, 'Ceremony must NOT render any <video> element');
  checkEq(canvasInspect.phase, 'ceremony', `Victory should start in data-phase="ceremony", got "${canvasInspect.phase}"`);
  check(canvasInspect.overlayZ > canvasInspect.hudZ, `Victory overlay z-index (${canvasInspect.overlayZ}) must sit above HUD (${canvasInspect.hudZ})`);
  check(
    !await restart.isVisible() && await restart.isDisabled() && !await continueBtn.isVisible() && await continueBtn.isDisabled(),
    'Victory action buttons must stay hidden and disabled during main ceremony'
  );
  check(
    canvasInspect.stageRect &&
      canvasInspect.stageRect.w >= viewport.width - 2 &&
      canvasInspect.stageRect.h >= viewport.height - 2 &&
      canvasInspect.cRect &&
      canvasInspect.cRect.w >= (isMobile ? viewport.width - 2 : 360) &&
      canvasInspect.cRect.h >= viewport.height - 2,
    `Ceremony stage must fill viewport (${viewport.width}x${viewport.height}) with full-height canvas, got stage=${JSON.stringify(canvasInspect.stageRect)} canvas=${JSON.stringify(canvasInspect.cRect)}`
  );

  // Verify Canvas 2D is actively painting non-blank WebP frames at 24fps reference timeline & >=50fps rAF
  await page.waitForTimeout(350);
  const t1Sample = await page.evaluate(() => {
    const c = document.getElementById('vic-canvas');
    const ctx = c.getContext('2d');
    const cx = Math.floor(c.width * 0.5);
    const cy = Math.floor(c.height * 0.45);
    const patch = ctx.getImageData(Math.max(0, cx - 24), Math.max(0, cy - 24), 48, 48).data;
    let sumLuma = 0;
    let nonZeroAlpha = 0;
    for (let i = 0; i < patch.length; i += 4) {
      if (patch[i + 3] > 200) nonZeroAlpha++;
      sumLuma += (patch[i] + patch[i + 1] + patch[i + 2]) / 3;
    }
    return {
      stats: window.__BIGFISH_DEBUG__.getCeremonyStats(),
      meanLuma: sumLuma / (patch.length / 4),
      nonZeroAlpha,
    };
  });
  check(
    t1Sample.stats.hasDrawnFirst && t1Sample.nonZeroAlpha > 100 && t1Sample.meanLuma > 10,
    `Ceremony canvas must draw visible non-blank imagery, got ${JSON.stringify(t1Sample)}`
  );

  // Attempt to interrupt playback via clicks/taps at arbitrary viewport points and keyboard keys -> must NOT skip
  await tapPoint(page, cdp, isMobile, viewport.width - 52, 38);
  await tapPoint(page, cdp, isMobile, viewport.width * 0.5, viewport.height * 0.5);
  await tapPoint(page, cdp, isMobile, viewport.width * 0.72, viewport.height * 0.8);
  for (const key of ['Escape', 'Space', 'Enter']) {
    await page.keyboard.press(key);
  }
  await page.waitForTimeout(100);
  const afterTapAttempt = await page.evaluate(() => ({
    mode: window.__BIGFISH_DEBUG__.getState().mode,
    phase: document.getElementById('overlay-victory')?.dataset.phase || null,
    stats: window.__BIGFISH_DEBUG__.getCeremonyStats(),
  }));
  checkEq(afterTapAttempt.mode, 'victory', 'Clicks/taps/keys during ceremony must NOT exit victory mode');
  checkEq(afterTapAttempt.phase, 'ceremony', `Clicks/taps/keys during ceremony must NOT end animation early, got phase="${afterTapAttempt.phase}"`);
  check(
    afterTapAttempt.stats.playing && afterTapAttempt.stats.currentFrame < afterTapAttempt.stats.totalFrames - 1,
    `Ceremony must remain actively playing after mid-playback taps, got ${JSON.stringify(afterTapAttempt.stats)}`
  );
  check(
    !await restart.isVisible() && await restart.isDisabled() && !await continueBtn.isVisible() && await continueBtn.isDisabled(),
    'Victory action buttons must remain hidden and disabled after mid-ceremony taps'
  );

  await page.evaluate(() => window.__BIGFISH_DEBUG__.resetPerfStats());
  await page.waitForTimeout(1200);
  const t2State = await page.evaluate(() => window.__BIGFISH_DEBUG__.getCeremonyStats());
  const ceremonyPerf = await page.evaluate(() => window.__BIGFISH_DEBUG__.getPerfStats());

  check(
    t2State.currentFrame > t1Sample.stats.currentFrame + 15 &&
      t2State.currentTime > t1Sample.stats.currentTime + 0.8 &&
      t2State.drawnFrames > t1Sample.stats.drawnFrames + 12,
    `Ceremony 24fps frame timeline must advance smoothly (f=${t1Sample.stats.currentFrame}->${t2State.currentFrame}, t=${t1Sample.stats.currentTime}->${t2State.currentTime}s, drawn=${t1Sample.stats.drawnFrames}->${t2State.drawnFrames})`
  );
  check(
    t2State.activeDecodedFrames <= 14 && t2State.peakDecodedFrames <= 14,
    `Sliding ImageBitmap decode window must stay bounded (<=14 frames), got active=${t2State.activeDecodedFrames}, peak=${t2State.peakDecodedFrames}`
  );
  check(
    ceremonyPerf.samples >= 45 && ceremonyPerf.fps >= 50,
    'Ceremony canvas playback FPS too low: ' + JSON.stringify(ceremonyPerf)
  );

  // Verify seamless 1.0s merging overlap phase (4.50s..5.50s / F108..F131) before final result lock
  await page.locator('#overlay-victory[data-phase="merging"]').waitFor({ timeout: 5000 });
  const mergeState = await page.evaluate(() => {
    const st = window.__BIGFISH_DEBUG__.getCeremonyStats();
    const resEl = document.querySelector('.vic-results');
    const cEl = document.getElementById('vic-canvas');
    const actEl = document.querySelector('.vic-actions');
    const actRect = actEl ? actEl.getBoundingClientRect() : null;
    return {
      stats: st,
      frameRect: cEl.getBoundingClientRect().toJSON(),
      resultsDisplayed: resEl ? getComputedStyle(resEl).display !== 'none' : false,
      canvasDisplayed: cEl ? getComputedStyle(cEl.parentElement).display !== 'none' : false,
      actCenter: actRect ? { x: actRect.x + actRect.width * 0.5, y: actRect.y + actRect.height * 0.5 } : null,
    };
  });
  check(
    mergeState.resultsDisplayed && mergeState.canvasDisplayed && mergeState.stats.currentFrame >= 108,
    `Seamless merging phase must overlap canvas and settlement UI starting at F108, got ${JSON.stringify(mergeState)}`
  );
  check(
    !await restart.isVisible() && await restart.isDisabled() && !await continueBtn.isVisible() && await continueBtn.isDisabled(),
    'Victory action buttons must stay hidden and disabled during merging phase to prevent premature click-through'
  );
  if (mergeState.actCenter) {
    await tapPoint(page, cdp, isMobile, mergeState.actCenter.x, mergeState.actCenter.y);
    const mergeAfterTap = await page.evaluate(() => ({
      mode: window.__BIGFISH_DEBUG__.getState().mode,
      phase: document.getElementById('overlay-victory')?.dataset.phase || null,
    }));
    checkEq(mergeAfterTap.mode, 'victory', 'Tapping button region during merging must NOT trigger restart/continue early');
    checkEq(mergeAfterTap.phase, 'merging', 'Tapping button region during merging must NOT skip remaining ceremony');
  }

  // Wait for natural animation completion (~5.5s) -> result screen + deterministic bitmap release
  await page.locator('#overlay-victory[data-phase="result"]').waitFor({ timeout: 3500 });
  const ceremonyElapsedMs = Date.now() - wonAt;
  const endStats = await page.evaluate(() => window.__BIGFISH_DEBUG__.getCeremonyStats());
  check(
    ceremonyElapsedMs >= 5000,
    `Ceremony must play full ~5.5s before entering result screen, elapsed=${ceremonyElapsedMs}ms`
  );
  checkEq(endStats.endedReason, 'ended', `Expected natural canvas ceremony completion, got endedReason=${endStats.endedReason}`);
  checkEq(endStats.currentFrame, endStats.totalFrames - 1, `Expected final frame ${endStats.totalFrames - 1}, got ${endStats.currentFrame}`);
  checkEq(endStats.activeDecodedFrames, 0, `Decoded ImageBitmaps must be released on completion, got ${endStats.activeDecodedFrames}`);
  checkEq(endStats.activeRgbaMB, 0, `Ceremony GPU RGBA memory must drop to 0 MB after completion, got ${endStats.activeRgbaMB}`);
  checkEq(mp4Requests.length, 0, 'Session must make zero .mp4 requests');

  // F126 is held through F131. Compare the actual final blit with the distributed
  // frame and its 1080p poster, including the head, sun and tail (top 75%).
  const continuity = await hero.evaluate(async (img) => {
    const frame = new Image();
    frame.src = './fx/dragon-ascension/frames/frame-126.webp';
    await Promise.all([frame.decode(), img.decode()]);
    const canvas = document.getElementById('vic-canvas');
    const sample = document.createElement('canvas');
    sample.width = 180;
    sample.height = 320;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    const pixels = (source) => {
      ctx.drawImage(source, 0, 0, sample.width, sample.height);
      return ctx.getImageData(0, 0, sample.width, 240).data;
    };
    const ref = pixels(frame);
    const meanError = (source) => {
      const data = pixels(source);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += Math.abs(data[i] - ref[i]) + Math.abs(data[i + 1] - ref[i + 1]) + Math.abs(data[i + 2] - ref[i + 2]);
      }
      return sum / (data.length / 4 * 3);
    };
    return {
      canvasError: meanError(canvas),
      posterError: meanError(img),
      posterRect: img.getBoundingClientRect().toJSON(),
      rankTop: document.querySelector('.vic-rank').getBoundingClientRect().top,
    };
  });
  const { posterRect, rankTop, canvasError, posterError } = continuity;
  check(canvasError < 1, `Canvas must retain F126 after bitmap disposal, RGB error=${canvasError}`);
  check(posterError < 5, `Victory dragon must match the overhead final frame, RGB error=${posterError}`);
  check(
    ['x', 'y', 'width', 'height'].every(key => Math.abs(mergeState.frameRect[key] - posterRect[key]) < 0.5),
    'The dragon must keep its framing from merge to result: ' + JSON.stringify(continuity)
  );
  check(
    posterRect.top >= 0 && posterRect.top + posterRect.height * 0.75 <= (isMobile ? rankTop : viewport.height),
    'Keep the head and tail fully in view and clear of the portrait title: ' + JSON.stringify(continuity)
  );

  const playbackSummary = {
    mode: endStats.renderer,
    t1: t1Sample.stats.currentTime,
    t2: t2State.currentTime,
    f1: t1Sample.stats.currentFrame,
    f2: t2State.currentFrame,
    startupLatencyMs: endStats.startupLatencyMs,
    peakDecodedFrames: endStats.peakDecodedFrames,
    peakRgbaMB: endStats.peakRgbaMB,
    endedReason: endStats.endedReason,
  };

  const inspectDragon = async (phase) => {
    await hero.evaluate((img) => img.decode());
    const box = await hero.evaluate((img) => {
      const r = img.getBoundingClientRect();
      return {
        width: Math.min(r.right, innerWidth) - Math.max(r.left, 0),
        height: Math.min(r.bottom, innerHeight) - Math.max(r.top, 0),
        resolution: [img.naturalWidth, img.naturalHeight].join('x'),
        visible: img.naturalWidth >= 1024 && Number(getComputedStyle(img).opacity) > 0.9,
      };
    });
    checkEq(box.resolution, '1080x1920', phase + ' should use the HD vertical final frame');
    check(await hero.isVisible() && box.visible, phase + ' must show a decoded full-resolution dragon');
    check(
      box.width >= viewport.width * (isMobile ? 0.5 : 0.35) && box.height >= viewport.height * 0.35,
      phase + ' dragon must dominate the screen, got ' + JSON.stringify(box)
    );
    return Math.round(box.width);
  };

  await page.evaluate(() => window.__BIGFISH_DEBUG__.resetPerfStats());
  await page.waitForTimeout(1150);
  const resultPerf = await page.evaluate(() => window.__BIGFISH_DEBUG__.getPerfStats());
  check(resultPerf.samples >= 45 && resultPerf.fps >= 50, 'Result FPS too low: ' + JSON.stringify(resultPerf));
  const heroWidth = await inspectDragon('result');
  const fmtClock = (sec) => {
    const total = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };
  const expectedTime = fmtClock(won.survivedSeconds);
  check(await victory.locator('h2').isVisible() && (await victory.locator('h2').textContent()).includes('化龙'), 'Show 化龙 title');
  checkEq(await page.locator('#vic-time').textContent(), expectedTime, 'Completion time should match simulation clock');
  checkEq(await page.locator('#vic-eaten').textContent(), String(won.stats.eatenCount), 'Show actual prey count');
  checkEq(await page.locator('#vic-best').textContent(), expectedTime, 'First run sets the best time');
  check(await page.locator('#vic-new').isVisible(), 'First clear should celebrate a new record');
  const frozen = await page.evaluate(() => window.__BIGFISH_DEBUG__.stepSeconds(2, { x: 1, y: 0 }));
  checkEq(frozen.survivedSeconds, won.survivedSeconds, 'Victory must freeze time');
  checkEq(frozen.player.lives, won.player.lives, 'Victory must preserve lives');
  checkEq(frozen.player.x, won.player.x, 'Victory must block movement');
  check(await restart.isVisible() && await restart.isEnabled() && (await restart.innerText()) === '再来一局', 'Restart must be available');
  check(await continueBtn.isVisible() && await continueBtn.isEnabled() && (await continueBtn.innerText()) === '继续遨游', 'Continue must be available');
  await tap(restart);
  await waitForMode(page, 'playing');
  const fresh = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  checkEq(fresh.player.stage, 1, 'Restart at tadpole');
  checkEq(fresh.player.lives, 3, 'Restart with three lives');
  check(fresh.survivedSeconds < 1 && !await victory.isVisible(), 'Restart resets the clock and closes victory');

  // Re-trigger victory after restart: verify ceremony is still non-skippable and runs full ~5.5s before entering result
  const { wonAt: replayWonAt, delayMs: replayDelayMs } = await winDragon({
    minFloorSeconds: Math.floor(won.survivedSeconds),
  });
  const phaseAfterRestart = await victory.getAttribute('data-phase');
  checkEq(phaseAfterRestart, 'ceremony', 'Restarting and winning again must re-trigger native ceremony');
  await page.waitForTimeout(450);
  await tapPoint(page, cdp, isMobile, viewport.width - 52, 38);
  await tapPoint(page, cdp, isMobile, viewport.width * 0.5, viewport.height * 0.5);
  await page.waitForTimeout(100);
  const replayMidStats = await page.evaluate(() => window.__BIGFISH_DEBUG__.getCeremonyStats());
  checkEq(await victory.getAttribute('data-phase'), 'ceremony', 'Re-triggered ceremony must not skip on tap/click');
  check(
    replayMidStats.playing && replayMidStats.currentFrame < replayMidStats.totalFrames - 1,
    `Re-triggered ceremony must stay in progress mid-animation, got ${JSON.stringify(replayMidStats)}`
  );
  check(!await restart.isVisible() && await restart.isDisabled(), 'Result buttons must stay unavailable during re-triggered ceremony');
  await page.locator('#overlay-victory[data-phase="result"]').waitFor({ timeout: 7000 });
  const replayElapsedMs = Date.now() - replayWonAt;
  check(replayElapsedMs >= 5000, `Re-triggered ceremony must play full ~5.5s, elapsed=${replayElapsedMs}ms`);
  const replayEndStats = await page.evaluate(() => window.__BIGFISH_DEBUG__.getCeremonyStats());
  checkEq(replayEndStats.endedReason, 'ended', `Re-triggered ceremony should end naturally, got ${replayEndStats.endedReason}`);
  check(!replayEndStats.playing && replayEndStats.activeDecodedFrames === 0, 'Completed replay must stop playback and release decoded bitmaps');
  check(await restart.isVisible() && await restart.isEnabled(), 'Result actions must be visible and enabled after replay completion');
  await inspectDragon('replay');
  check(!await page.locator('#vic-new').isVisible(), 'Tied record should not trigger a new record');
  await tap(continueBtn);
  await waitForMode(page, 'freeroam');
  checkEq(await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player.stage), 8, 'Continue as Shenlong');
  check(await page.locator('#virtual-joystick').isVisible(), 'Restore steering after victory');

  // Verify reduced-motion still plays the full ~5.5s ending animation (never skips) while disabling extra CSS animations
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { wonAt: rmWonAt, delayMs: rmDelayMs } = await winDragon();
  checkEq(await victory.getAttribute('data-phase'), 'ceremony', 'Reduced motion must still play full ceremony animation');
  check(!await restart.isVisible() && await restart.isDisabled(), 'Reduced motion must not expose result actions prematurely');
  await page.waitForTimeout(500);
  await tapPoint(page, cdp, isMobile, viewport.width - 52, 38);
  await tapPoint(page, cdp, isMobile, viewport.width * 0.5, viewport.height * 0.5);
  await page.waitForTimeout(100);
  const rmMidCheck = await page.evaluate(() => ({
    phase: document.getElementById('overlay-victory')?.dataset.phase || null,
    cssAnimations: document.getElementById('overlay-victory')?.getAnimations({ subtree: true }).length ?? -1,
    stats: window.__BIGFISH_DEBUG__.getCeremonyStats(),
  }));
  checkEq(rmMidCheck.phase, 'ceremony', 'Reduced-motion ceremony must remain unskippable on tap/click');
  checkEq(rmMidCheck.cssAnimations, 0, 'Reduced motion must disable auxiliary CSS animations on victory overlay');
  check(
    rmMidCheck.stats.playing && rmMidCheck.stats.hasDrawnFirst && rmMidCheck.stats.drawnFrames > 0 && rmMidCheck.stats.currentFrame < rmMidCheck.stats.totalFrames - 1,
    `Reduced motion must actively render ceremony frames, got ${JSON.stringify(rmMidCheck.stats)}`
  );
  await page.locator('#overlay-victory[data-phase="result"]').waitFor({ timeout: 7000 });
  const rmElapsedMs = Date.now() - rmWonAt;
  const rmEndStats = await page.evaluate(() => window.__BIGFISH_DEBUG__.getCeremonyStats());
  check(rmElapsedMs >= 5000, `Reduced-motion ceremony must play full ~5.5s, elapsed=${rmElapsedMs}ms`);
  checkEq(rmEndStats.endedReason, 'ended', `Reduced-motion ceremony should complete naturally, got ${rmEndStats.endedReason}`);
  check(rmEndStats.drawnFrames >= 40 && rmEndStats.activeDecodedFrames === 0, `Reduced motion should render full sequence and release bitmaps, got ${JSON.stringify(rmEndStats)}`);
  check(await restart.isVisible() && await restart.isEnabled(), 'Reduced motion must enable actions after full animation completes');
  await inspectDragon('reduced motion');
  await tap(restart);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Verify frame/manifest network failure fallback never stalls and lands on usable standalone result screen
  {
    const fbCtx = await browser.newContext({
      viewport,
      deviceScaleFactor: isMobile ? 2 : 1,
      hasTouch: isMobile,
      isMobile,
    });
    const fbPage = await fbCtx.newPage();
    await fbPage.route('**/fx/dragon-ascension/**', (route) => route.abort('failed'));
    await fbPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await fbPage.waitForFunction(() => Boolean(window.__BIGFISH_DEBUG__), { timeout: 5000 });
    await fbPage.evaluate(() => {
      const dbg = window.__BIGFISH_DEBUG__;
      dbg.startGame(275);
      dbg.setInvuln(120);
      for (const cfg of dbg.getConfig().slice(0, 7)) {
        const count = cfg.xpToNext / cfg.preyXp;
        for (let i = 0; i < count; i++) {
          dbg.clearCreatures();
          dbg.spawnCreature({ stage: cfg.stage, offsetX: 0.1, offsetY: 0, vx: 0, vy: 0 });
          dbg.stepSeconds(cfg.stage === 7 && i === count - 1 ? 1 / 60 : 0.12);
        }
      }
    });
    await fbPage.waitForTimeout(1200);
    const fbMidMode = await fbPage.evaluate(() => window.__BIGFISH_DEBUG__.getState().mode);
    checkEq(fbMidMode, 'playing', 'Fallback path must also honor the post-evolution dragon dwell delay');
    await fbPage.locator('#overlay-victory[data-phase="result"]').waitFor({ timeout: 6500 });
    await assertNoSkipControls(fbPage, 'fallback');
    const fbVisible = await fbPage.locator('#btn-vic-restart').isVisible();
    const fbEnabled = await fbPage.locator('#btn-vic-restart').isEnabled();
    const fbDragonOk = await fbPage.locator('#vic-dragon').evaluate(async (img) => {
      try {
        await img.decode();
      } catch {
        // ignore
      }
      return img.naturalWidth >= 1024;
    });
    const fbStats = await fbPage.evaluate(() => window.__BIGFISH_DEBUG__.getCeremonyStats());
    check(fbVisible && fbEnabled && fbDragonOk, 'Ceremony frame load failure must fall back directly to usable result screen with dragon');
    check(
      ['error', 'start-timeout', 'hard-timeout'].includes(fbStats.endedReason),
      `Expected fallback endedReason on aborted ceremony frames, got ${fbStats.endedReason}`
    );
    await fbCtx.close();
  }

  console.log(
    `[PASS 9b] Dragon ceremony (${playbackSummary.mode}/${playbackSummary.endedReason}, 0 <video>, non-skippable): ` +
      `dragonDelay=${dragonDelayMs}ms (replay=${replayDelayMs}ms, reducedMotion=${rmDelayMs}ms), ` +
      `prefetch=${preStats?.prefetchDurationMs ?? 'n/a'}ms, startup=${playbackSummary.startupLatencyMs ?? 'n/a'}ms, ` +
      `frames=${playbackSummary.f1}->${playbackSummary.f2} (${playbackSummary.t1.toFixed(2)}->${playbackSummary.t2.toFixed(2)}s), ` +
      `elapsed=${ceremonyElapsedMs}ms (replay=${replayElapsedMs}ms, reducedMotion=${rmElapsedMs}ms), ` +
      `peakMem=${playbackSummary.peakDecodedFrames}f/${playbackSummary.peakRgbaMB}MB->0MB, ` +
      `canvasPerf=${ceremonyPerf.fps}fps (p95 ${ceremonyPerf.p95Ms}ms, max ${ceremonyPerf.maxMs}ms, >33ms=${ceremonyPerf.longFrames33}), ` +
      `result=${resultPerf.fps}fps, hero=${heroWidth}px, F126 RGB error=${canvasError.toFixed(2)}/${posterError.toFixed(2)}, merge/lazy/noskip/fallback/reduced-motion OK`
  );

  // 10. Full 1->8 Evolution Victory (Desktop) + verify lives maintained across evolution
  if (!isMobile) {
    const vicCheck = await page.evaluate(() => {
      const dbg = window.__BIGFISH_DEBUG__;
      dbg.startGame(404);
      dbg.clearCreatures();
      dbg.setInvuln(0);
      // Take 1 hit first so lives=2, then evolve 1->8 to verify lives are maintained (not healed)
      dbg.spawnCreature({ stage: 2, offsetX: 0.1, offsetY: 0, vx: 0, vy: 0 });
      dbg.stepSeconds(0.05, { x: 0, y: 0 });
      const livesAfterHit = dbg.getState().player.lives;
      dbg.setInvuln(30);

      const plan = [
        [1, 4],
        [2, 5],
        [3, 6],
        [4, 7],
        [5, 8],
        [6, 9],
        [7, 10],
      ];
      for (const [st, count] of plan) {
        dbg.clearCreatures();
        for (let i = 0; i < count; i++) {
          dbg.spawnCreature({ stage: st, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
          dbg.stepSeconds(0.12, { x: 1, y: 0 });
        }
      }
      return { livesAfterHit, finalState: dbg.getState() };
    });
    checkEq(vicCheck.finalState.mode, 'playing', 'Desktop 1->8 evolution must dwell in playing mode before victory');
    check(vicCheck.finalState.victoryPending, 'Desktop 1->8 evolution must set victoryPending during dwell');
    await waitForMode(page, 'victory', 6000);
    const vicVisible = await page.locator('#overlay-victory').isVisible();
    const vicText = await page.locator('#overlay-victory').textContent();
    check(vicVisible, 'Victory overlay should appear upon reaching Stage 8 (神龙)');
    checkEq(vicCheck.finalState.player.stage, 8, 'Final victory stage must be 8');
    checkEq(vicCheck.finalState.player.slug, 'shenlong', 'Final victory slug must be shenlong');
    checkEq(vicCheck.finalState.player.name, '神龙', 'Final victory name must be 神龙');
    check(
      Boolean(vicText && vicText.includes('神龙通关') && vicText.includes('第 8 阶 · 神龙')),
      `Victory overlay copy should celebrate 神龙通关 and 第 8 阶 · 神龙, got: ${vicText?.trim()}`
    );
    checkEq(vicCheck.livesAfterHit, 2, 'Should have 2 lives after 1 hit before evolving');
    checkEq(vicCheck.finalState.player.lives, 2, 'Evolution should maintain lives (2 -> 2) without healing');
    console.log('[PASS 10] Full 1->8 Evolution Victory: reached 第 8 阶 · 神龙, lives maintained (2/3), victory overlay visible');
  }

  // 11. Steering Feel & Responsiveness: 360° heading accuracy, 90° turn, 180° reversal, overshoot leash, outer-ring tap, release stop
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(505);
    dbg.clearCreatures();
    dbg.setStartGrace(0);
    dbg.setInvuln(60);
  });
  const { cx: jcx, cy: jcy } = await getJoystickCenter(page);
  const s1Cfg = stagesCfg[0];

  // 11a. Outer-ring tap steers immediately on press
  await ptrDown(page, cdp, isMobile, jcx + 42, jcy);
  await page.waitForTimeout(80);
  const outerTapVec = await page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector());
  await ptrUp(page, cdp, isMobile);
  check(
    outerTapVec.active && outerTapVec.x > 0.85,
    `Tapping outer right ring (42px) should immediately steer right, got ${JSON.stringify(outerTapVec)}`
  );

  // 11b. 360° top-down visual heading & velocity alignment (including UP and UP-LEFT)
  await ptrDown(page, cdp, isMobile, jcx, jcy);
  const checkDirs = [
    { name: 'R', ang: 0 },
    { name: 'D', ang: Math.PI / 2 },
    { name: 'UL', ang: (-3 * Math.PI) / 4 },
    { name: 'U', ang: -Math.PI / 2 },
  ];
  let maxVisualErrDeg = 0;
  let maxVelErrDeg = 0;
  for (const d of checkDirs) {
    await page.evaluate(() => window.__BIGFISH_DEBUG__.clearCreatures());
    await ptrMove(page, cdp, isMobile, jcx + Math.cos(d.ang) * 44, jcy + Math.sin(d.ang) * 44);
    await page.waitForTimeout(300);
    const p = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player);
    const velAng = Math.atan2(p.vy, p.vx);
    const velErr = angleDiffDeg(d.ang, velAng);
    const visErr = angleDiffDeg(velAng, p.heading);
    maxVelErrDeg = Math.max(maxVelErrDeg, velErr);
    maxVisualErrDeg = Math.max(maxVisualErrDeg, visErr);
    check(velErr <= 6, `Direction ${d.name} velocity angle error should be <=6°, got ${velErr.toFixed(1)}°`);
    check(visErr <= 6, `Direction ${d.name} visual heading vs velocity error should be <=6°, got ${visErr.toFixed(1)}°`);
  }
  await ptrUp(page, cdp, isMobile);

  // 11c. 90° sharp turn alignment latency (Right -> Up)
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(506);
    dbg.clearCreatures();
    dbg.setInvuln(60);
  });
  await ptrDown(page, cdp, isMobile, jcx, jcy);
  await ptrMove(page, cdp, isMobile, jcx + 44, jcy);
  await page.waitForTimeout(260);
  const t90Start = Date.now();
  await ptrMove(page, cdp, isMobile, jcx, jcy - 44);
  let t90AlignMs = null;
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(16);
    const elapsed = Date.now() - t90Start;
    const p = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player);
    const velAng = Math.atan2(p.vy, p.vx);
    if (angleDiffDeg(velAng, -Math.PI / 2) <= 15 && angleDiffDeg(p.heading, -Math.PI / 2) <= 15) {
      t90AlignMs = elapsed;
      break;
    }
  }
  await ptrUp(page, cdp, isMobile);
  check(
    t90AlignMs !== null && t90AlignMs <= 240,
    `90° turn should align velocity & heading within 15° in <=240ms, got ${t90AlignMs}ms`
  );

  // 11d. 180° sudden reversal latency (Right -> Left)
  await ptrDown(page, cdp, isMobile, jcx, jcy);
  await ptrMove(page, cdp, isMobile, jcx + 44, jcy);
  await page.waitForTimeout(280);
  const t180Start = Date.now();
  await ptrMove(page, cdp, isMobile, jcx - 44, jcy);
  let t180SignMs = null;
  let t180FullMs = null;
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(16);
    const elapsed = Date.now() - t180Start;
    const p = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player);
    if (t180SignMs === null && p.vx < 0) t180SignMs = elapsed;
    if (t180FullMs === null && p.vx <= -s1Cfg.playerSpeed * 0.85) {
      t180FullMs = elapsed;
      break;
    }
  }
  await ptrUp(page, cdp, isMobile);
  check(t180SignMs !== null && t180SignMs <= 130, `180° U-turn should flip vx sign in <=130ms, got ${t180SignMs}ms`);
  check(
    t180FullMs !== null && t180FullMs <= 300,
    `180° U-turn should reach >=85% reverse speed in <=300ms, got ${t180FullMs}ms`
  );

  // 11e. Overshoot reversal leash: drag -110px left outside base, then pull right 80px -> must immediately steer right
  await ptrDown(page, cdp, isMobile, jcx, jcy);
  await ptrMove(page, cdp, isMobile, jcx - 110, jcy);
  await page.waitForTimeout(220);
  await ptrMove(page, cdp, isMobile, jcx - 30, jcy); // pulled right 80px while still -30px left of base center
  await page.waitForTimeout(140);
  const overshootCheck = await page.evaluate(() => ({
    vec: window.__BIGFISH_DEBUG__.getInputVector(),
    vx: window.__BIGFISH_DEBUG__.getState().player.vx,
  }));
  await ptrUp(page, cdp, isMobile);
  check(
    overshootCheck.vec.active && overshootCheck.vec.x > 0.3 && overshootCheck.vx > 0,
    `Dynamic follow-origin leash must reverse immediately on 80px pullback after -110px overshoot, got input.x=${overshootCheck.vec.x}, vx=${overshootCheck.vx}`
  );

  // 11f. Crisp release-to-stop ("松手即停") duration & low drift
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(507);
    dbg.clearCreatures();
    dbg.setInvuln(60);
  });
  await ptrDown(page, cdp, isMobile, jcx, jcy);
  await ptrMove(page, cdp, isMobile, jcx + 44, jcy);
  await page.waitForTimeout(240);
  const preStop = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player);
  const tStopStart = Date.now();
  await ptrUp(page, cdp, isMobile);
  let tStop5PctMs = null;
  let stopDriftUnits = 0;
  for (let i = 0; i < 18; i++) {
    await page.waitForTimeout(16);
    const elapsed = Date.now() - tStopStart;
    const p = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player);
    stopDriftUnits = Math.hypot(p.x - preStop.x, p.y - preStop.y);
    if (tStop5PctMs === null && Math.hypot(p.vx, p.vy) <= s1Cfg.playerSpeed * 0.05) {
      tStop5PctMs = elapsed;
    }
  }
  check(tStop5PctMs !== null && tStop5PctMs <= 220, `Release should brake to <=5% speed in <=220ms, got ${tStop5PctMs}ms`);
  check(stopDriftUnits <= 0.35, `Release coasting drift should be <=0.35u, got ${stopDriftUnits.toFixed(3)}u`);
  console.log(
    `[PASS 11] Steering Feel (${isMobile ? 'Touch' : 'Mouse'}): 360° err<=${maxVisualErrDeg.toFixed(1)}°, 90°=${t90AlignMs}ms, 180° flip=${t180SignMs}ms/85%=${t180FullMs}ms, overshoot-pullback vx=${overshootCheck.vx.toFixed(2)}, stop=${tStop5PctMs}ms (drift ${stopDriftUnits.toFixed(3)}u)`
  );

  // 12. Subject Scale Integrity (Peng 0.8x -> 11.76u; all other 7 stages unchanged)
  const expectedLengths = [1.0, 1.41, 2.0, 4.0, 5.66, 11.31, 11.76, 19.11];
  for (let i = 0; i < 8; i++) {
    checkEq(
      stagesCfg[i].length,
      expectedLengths[i],
      `Stage ${i + 1} length must be ${expectedLengths[i]}u, got ${stagesCfg[i].length}`
    );
  }
  const kunPengRatio = stagesCfg[6].length / stagesCfg[5].length;
  check(
    kunPengRatio >= 1.03 && kunPengRatio <= 1.05,
    `Peng (0.8x) / Kun length ratio must be ~1.040x, got ${kunPengRatio.toFixed(4)}`
  );
  const pengShenlongRatio = stagesCfg[7].length / stagesCfg[6].length;
  check(
    pengShenlongRatio >= 1.61 && pengShenlongRatio <= 1.64,
    `Shenlong / Peng (0.8x) length ratio must be ~1.625x, got ${pengShenlongRatio.toFixed(4)}`
  );

  const shortSide = Math.min(viewport.width, viewport.height);
  const s1PctW = ((stagesCfg[0].length * (shortSide / stagesCfg[0].viewShortUnits)) / viewport.width) * 100;
  const s4PctW = ((stagesCfg[3].length * (shortSide / stagesCfg[3].viewShortUnits)) / viewport.width) * 100;
  const s7BodyPx = stagesCfg[6].length * (shortSide / stagesCfg[6].viewShortUnits);
  const s7PctW = (s7BodyPx / viewport.width) * 100;
  const s8PctShort = ((stagesCfg[7].length * (shortSide / stagesCfg[7].viewShortUnits)) / shortSide) * 100;

  if (!isMobile) {
    check(s1PctW >= 8.5, `Desktop Stage 1 subject width % should be >=8.5%, got ${s1PctW.toFixed(2)}%`);
    check(s4PctW >= 11.0, `Desktop Stage 4 subject width % should be >=11.0%, got ${s4PctW.toFixed(2)}%`);
    check(
      s7PctW >= 10.2 && s7PctW <= 11.3,
      `Desktop Stage 7 Peng (0.8x) width % should be ~10.72% (was 13.40%), got ${s7PctW.toFixed(2)}%`
    );
  } else {
    check(s1PctW >= 15.0, `Mobile Stage 1 subject width % should be >=15.0%, got ${s1PctW.toFixed(2)}%`);
    check(s4PctW >= 19.5, `Mobile Stage 4 subject width % should be >=19.5%, got ${s4PctW.toFixed(2)}%`);
    check(
      s7PctW >= 18.0 && s7PctW <= 20.0,
      `Mobile Stage 7 Peng (0.8x) width % should be ~19.06% (was 23.82%), got ${s7PctW.toFixed(2)}%`
    );
  }
  check(s8PctShort <= 35.0, `Stage 8 subject must stay well under half-screen (<=35% short side), got ${s8PctShort.toFixed(2)}%`);
  // Ensure enlarged Stage 8 player sprite never overlaps the joystick
  const s8HalfSpanPx = (stagesCfg[7].length * 1.34 * (shortSide / stagesCfg[7].viewShortUnits)) * 0.5;
  const distCenterToJoy = Math.hypot(
    viewport.width * 0.5 - (joyRect.x + joyRect.width * 0.5),
    viewport.height * 0.5 - (joyRect.y + joyRect.height * 0.5)
  );
  check(
    distCenterToJoy > s8HalfSpanPx + joyRect.width * 0.5 + 30,
    `Enlarged Stage 8 subject must stay clear of joystick (dist=${distCenterToJoy.toFixed(0)}px vs needed=${(s8HalfSpanPx + joyRect.width * 0.5 + 30).toFixed(0)}px)`
  );

  // Live Stage 8 Shenlong verification: real measured ratio, animation playing, right-facing S-curve asset match,
  // unified 360° dorsal rotation (no upright-bank), live canvas right/left orientation flip,
  // unclipped & clear of HUD/joystick, and S7->S8 warning readability.
  const srcShenlongDataUrl =
    'data:image/png;base64,' +
    fs.readFileSync(path.join(ROOT, 'assets/renders/top-08-shenlong.png')).toString('base64');

  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(612);
    dbg.clearCreatures();
    dbg.setInvuln(120);
    const plan = [
      [1, 4],
      [2, 5],
      [3, 6],
      [4, 7],
      [5, 8],
      [6, 9],
      [7, 10],
    ];
    for (const [st, count] of plan) {
      dbg.clearCreatures();
      for (let i = 0; i < count; i++) {
        dbg.spawnCreature({ stage: st, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
        dbg.stepSeconds(0.12, { x: 1, y: 0 });
      }
    }
    if (dbg.getState().victoryPending) {
      dbg.stepSeconds(dbg.getState().victoryDelayTimer + 0.1);
    }
    if (dbg.getState().mode === 'victory') {
      dbg.continueFreeRoam();
    }
    dbg.clearCreatures();
    dbg.stepSeconds(2.5, { x: 0, y: 0 });
  });
  await page.waitForFunction(
    () => window.__BIGFISH_DEBUG__.getState().loadedSprites.some((s) => s.slug === 'shenlong' && s.animated),
    null,
    { timeout: 15000 }
  );
  const frameA = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player.animFrame);
  await page.waitForTimeout(220);

  // Verify Stage 8 unified 360° steering & dorsal rotation across 4 headings (R / D / L / U)
  // plus live rendered canvas pixel verification of right-facing vs left-facing dragon head/tail.
  const s8SteerCheck = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    const hasLegacyPolicyHook = typeof dbg.getShenlongRotationPolicy === 'function';
    const dirs = [
      { name: 'R', x: 1, y: 0, ang: 0 },
      { name: 'D', x: 0, y: 1, ang: Math.PI / 2 },
      { name: 'L', x: -1, y: 0, ang: Math.PI },
      { name: 'U', x: 0, y: -1, ang: -Math.PI / 2 },
    ];
    const results = [];
    for (const d of dirs) {
      dbg.clearCreatures();
      const snap = dbg.stepSeconds(0.35, { x: d.x, y: d.y });
      const velAng = Math.atan2(snap.player.vy, snap.player.vx);
      const renderAng = dbg.getRenderAngle('shenlong', snap.player.heading);
      results.push({
        name: d.name,
        targetAng: d.ang,
        heading: snap.player.heading,
        velAng,
        renderAng,
        renderAngDeg: (renderAng * 180) / Math.PI,
      });
    }

    // Sample live canvas left vs right head/tail brightness when facing RIGHT vs facing LEFT
    const sampleHorizontalSplit = () => {
      const st = dbg.getState();
      const canvas = document.getElementById('game-canvas');
      const ctx = canvas.getContext('2d');
      const dpr = canvas.width / window.innerWidth;
      const cx = Math.round(window.innerWidth * 0.5 * dpr);
      const cy = Math.round(window.innerHeight * 0.5 * dpr);
      const halfLenPx = Math.round(st.player.length * st.camera.ppu * 0.5 * dpr);
      const halfH = Math.max(8, Math.round(halfLenPx * 0.42));
      const boxW = Math.max(10, Math.round(halfLenPx * 0.52));
      const offsetX = Math.round(halfLenPx * 0.46);
      const measureBox = (x0) => {
        const data = ctx.getImageData(
          Math.max(0, x0),
          Math.max(0, cy - halfH),
          boxW,
          halfH * 2
        ).data;
        let warmIvory = 0;
        let crimson = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          if (r > 175 && g > 140 && b > 85) warmIvory++;
          if (r > 130 && r > g + 45 && r > b + 45) crimson++;
        }
        return { warmIvory, crimson };
      };
      return {
        left: measureBox(cx - offsetX - boxW),
        right: measureBox(cx + offsetX),
      };
    };

    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.stepSeconds(0.45, { x: 1, y: 0 });
    const rightFacingSplit = sampleHorizontalSplit();

    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.stepSeconds(0.45, { x: -1, y: 0 });
    const leftFacingSplit = sampleHorizontalSplit();

    const shenlongLeftRenderDeg = (dbg.getRenderAngle('shenlong', Math.PI) * 180) / Math.PI;
    const pengLeftRenderDeg = (dbg.getRenderAngle('peng', Math.PI) * 180) / Math.PI;
    dbg.setInvuln(120);

    return {
      hasLegacyPolicyHook,
      results,
      shenlongLeftRenderDeg,
      pengLeftRenderDeg,
      rightFacingSplit,
      leftFacingSplit,
    };
  });

  const shenlongLive = await page.evaluate(async (srcDataUrl) => {
    const st = window.__BIGFISH_DEBUG__.getState();
    const manifest = await fetch('./sprites/manifest.json').then((r) => r.json());
    const sMeta = manifest.stages.shenlong;
    const pMeta = manifest.stages.peng;
    const ppu = st.camera.ppu;
    const bodyLenPx = st.player.length * ppu;
    const pengLenPx = st.stagesConfig[6].length * ppu;
    const cellDrawPx = sMeta.worldSpan * ppu;
    const halfCell = cellDrawPx * 0.5;
    const cx = window.innerWidth * 0.5;
    const cy = window.innerHeight * 0.5;
    const hud = document.getElementById('hud').getBoundingClientRect();
    const joy = document.getElementById('joystick-base').getBoundingClientRect();

    // Load source top-08-shenlong.png, packed shenlong-still.webp, and sheet-0 frame 0 to verify同源 pixel/size match
    const loadImg = (url) =>
      new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = url;
      });
    const measureFeatures = (img, sx, sy, sw, sh) => {
      const c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      const g = c.getContext('2d');
      g.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const data = g.getImageData(0, 0, sw, sh).data;
      let minX = sw,
        minY = sh,
        maxX = -1,
        maxY = -1;
      for (let y = 0; y < sh; y += 2) {
        for (let x = 0; x < sw; x += 2) {
          if (data[(y * sw + x) * 4 + 3] >= 128) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const wSpan = Math.max(1, maxX - minX + 1);
      const hSpan = Math.max(1, maxY - minY + 1);
      const rightThresh = minX + Math.floor(wSpan * 0.72);
      const leftThresh = minX + Math.floor(wSpan * 0.28);
      let rSum = 0,
        gSum = 0,
        bSum = 0,
        opCnt = 0;
      let rrSum = 0,
        rgSum = 0,
        rbSum = 0,
        rCnt = 0,
        rIvory = 0;
      let lrSum = 0,
        lgSum = 0,
        lbSum = 0,
        lCnt = 0,
        lCrimson = 0;
      for (let y = minY; y <= maxY; y += 2) {
        for (let x = minX; x <= maxX; x += 2) {
          const idx = (y * sw + x) * 4;
          if (data[idx + 3] >= 128) {
            const r = data[idx];
            const gr = data[idx + 1];
            const b = data[idx + 2];
            opCnt++;
            rSum += r;
            gSum += gr;
            bSum += b;
            if (x >= rightThresh) {
              rCnt++;
              rrSum += r;
              rgSum += gr;
              rbSum += b;
              if (r > 180 && gr > 155 && b > 100) rIvory++;
            } else if (x <= leftThresh) {
              lCnt++;
              lrSum += r;
              lgSum += gr;
              lbSum += b;
              if (r > 140 && r > gr + 45 && r > b + 45) lCrimson++;
            }
          }
        }
      }
      return {
        w: sw,
        h: sh,
        wSpan,
        hSpan,
        aspect: hSpan / wSpan,
        avgR: rSum / Math.max(1, opCnt),
        avgG: gSum / Math.max(1, opCnt),
        avgB: bSum / Math.max(1, opCnt),
        headAvgR: rrSum / Math.max(1, rCnt),
        headAvgG: rgSum / Math.max(1, rCnt),
        headAvgB: rbSum / Math.max(1, rCnt),
        headIvoryFrac: rIvory / Math.max(1, rCnt),
        tailAvgR: lrSum / Math.max(1, lCnt),
        tailAvgG: lgSum / Math.max(1, lCnt),
        tailAvgB: lbSum / Math.max(1, lCnt),
        tailCrimsonFrac: lCrimson / Math.max(1, lCnt),
      };
    };

    const [srcImg, stillImg, sheet0Img] = await Promise.all([
      loadImg(srcDataUrl),
      loadImg(`./${sMeta.still}`),
      loadImg(`./${sMeta.sheets[0]}`),
    ]);
    const srcFeat = measureFeatures(srcImg, 0, 0, srcImg.naturalWidth, srcImg.naturalHeight);
    const stillFeat = measureFeatures(stillImg, 0, 0, stillImg.naturalWidth, stillImg.naturalHeight);
    const sheet0Feat = measureFeatures(sheet0Img, 0, 0, sMeta.cellSize, sMeta.cellSize);

    // Confirm nearby Stage 5-8 creatures are visible in Stage 8 camera framing
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.stepSeconds(1.8, { x: 0.4, y: 0 });
    const ecoState = dbg.getState();
    const halfWUnits = (window.innerWidth / ecoState.camera.ppu) * 0.5;
    const halfHUnits = (window.innerHeight / ecoState.camera.ppu) * 0.5;
    const nearbyVisible = ecoState.creatures.filter(
      (c) =>
        c.stage >= 5 &&
        Math.abs(c.x - ecoState.camera.x) <= halfWUnits * 1.15 &&
        Math.abs(c.y - ecoState.camera.y) <= halfHUnits * 1.15
    ).length;

    return {
      stage: st.player.stage,
      slug: st.player.slug,
      name: st.player.name,
      cellSize: sMeta.cellSize,
      worldSpan: sMeta.worldSpan,
      sheetCount: sMeta.sheets.length,
      animFrame: st.player.animFrame,
      animatedLoaded: st.loadedSprites.some((s) => s.slug === 'shenlong' && s.animated),
      measuredRatio: sMeta.measuredLengthUnits / pMeta.measuredLengthUnits,
      bodyLenPx,
      cellDrawPx,
      screenRatio: bodyLenPx / pengLenPx,
      pctWidth: (bodyLenPx / window.innerWidth) * 100,
      insideViewport:
        cx - halfCell >= 0 &&
        cx + halfCell <= window.innerWidth &&
        cy - halfCell >= 0 &&
        cy + halfCell <= window.innerHeight,
      clearOfHud: cy - halfCell > hud.y + hud.height + 10,
      hudGapPx: cy - halfCell - (hud.y + hud.height),
      clearOfJoystick:
        Math.hypot(cx - (joy.x + joy.width * 0.5), cy - (joy.y + joy.height * 0.5)) >
        halfCell + joy.width * 0.5 + 30,
      joyGapPx:
        Math.hypot(cx - (joy.x + joy.width * 0.5), cy - (joy.y + joy.height * 0.5)) -
        (halfCell + joy.width * 0.5),
      srcFeat,
      stillFeat,
      sheet0Feat,
      nearbyVisible,
    };
  }, srcShenlongDataUrl);

  // Verify Stage 7 Peng still receives readable offscreen edge warning against approaching Stage 8 Shenlong
  const s7WarnCheck = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(613);
    dbg.clearCreatures();
    dbg.setStartGrace(0);
    dbg.setInvuln(120);
    for (const [st, count] of [
      [1, 4],
      [2, 5],
      [3, 6],
      [4, 7],
      [5, 8],
      [6, 9],
    ]) {
      dbg.clearCreatures();
      for (let i = 0; i < count; i++) {
        dbg.spawnCreature({ stage: st, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
        dbg.stepSeconds(0.12, { x: 1, y: 0 });
      }
    }
    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.stepSeconds(2.0, { x: 0, y: 0 });
    dbg.clearCreatures();
    const st = dbg.getState();
    const halfW = (window.innerWidth / st.camera.ppu) * 0.5;
    dbg.spawnCreature({ stage: 8, offsetX: halfW + 12, offsetY: 0, vx: -16, vy: 0 });
    const after = dbg.stepSeconds(0.1, { x: 0, y: 0 });
    const rightShenlongWarn = after.warnings.find((w) => w.stage === 8 && w.edge === 'right');
    return {
      playerStage: after.player.stage,
      warningCount: after.warnings.length,
      warningEdge: rightShenlongWarn?.edge || after.warnings[0]?.edge || null,
      warningStage: rightShenlongWarn?.stage || after.warnings[0]?.stage || null,
    };
  });

  const animDelta = (shenlongLive.animFrame - frameA + 36) % 36;
  checkEq(shenlongLive.stage, 8, 'Live Stage 8 check should be at stage 8');
  checkEq(shenlongLive.slug, 'shenlong', 'Live Stage 8 slug must be shenlong');
  checkEq(shenlongLive.name, '神龙', 'Live Stage 8 name must be 神龙');
  checkEq(shenlongLive.cellSize, 984, `Rebuilt Shenlong cellSize must be 984px, got ${shenlongLive.cellSize}`);
  checkEq(shenlongLive.sheetCount, 4, `Rebuilt Shenlong must pack into 4 sheets, got ${shenlongLive.sheetCount}`);
  check(shenlongLive.animatedLoaded, 'Shenlong 36-frame animated sprite atlas must be loaded');
  check(animDelta >= 1.5, `Shenlong animation must be actively advancing, delta=${animDelta.toFixed(2)} frames`);
  check(
    shenlongLive.measuredRatio >= 1.29 && shenlongLive.measuredRatio <= 1.31,
    `Packed raw Shenlong/Peng source length ratio must remain ~1.30x, got ${shenlongLive.measuredRatio.toFixed(4)}`
  );
  check(
    shenlongLive.screenRatio >= 1.61 && shenlongLive.screenRatio <= 1.64,
    `On-screen Shenlong/Peng (0.8x) pixel length ratio must be ~1.625x, got ${shenlongLive.screenRatio.toFixed(4)}`
  );
  // New right-facing S-curve Shenlong asset provenance & pixel-feature consistency vs assets/renders/top-08-shenlong.png
  check(
    shenlongLive.stillFeat.aspect >= 0.35 &&
      shenlongLive.stillFeat.aspect <= 0.52 &&
      Math.abs(shenlongLive.stillFeat.aspect - shenlongLive.srcFeat.aspect) <= 0.02,
    `Packed shenlong-still aspect (${shenlongLive.stillFeat.aspect.toFixed(3)}) must match horizontal S-curve source (${shenlongLive.srcFeat.aspect.toFixed(3)})`
  );
  for (const [tag, feat] of [
    ['shenlong-still.webp', shenlongLive.stillFeat],
    ['shenlong-sheet-0.webp[0]', shenlongLive.sheet0Feat],
  ]) {
    check(
      feat.w === 984 &&
        feat.h === 984 &&
        Math.abs(feat.wSpan - shenlongLive.srcFeat.wSpan * 0.5) <= 4 &&
        Math.abs(feat.hSpan - shenlongLive.srcFeat.hSpan * 0.5) <= 4,
      `${tag} dimensions/bbox (${feat.wSpan}x${feat.hSpan} in ${feat.w}x${feat.h}) must match 0.5x top-08-shenlong.png (${(shenlongLive.srcFeat.wSpan * 0.5).toFixed(1)}x${(shenlongLive.srcFeat.hSpan * 0.5).toFixed(1)})`
    );
    check(
      Math.abs(feat.avgR - shenlongLive.srcFeat.avgR) <= 8 &&
        Math.abs(feat.avgG - shenlongLive.srcFeat.avgG) <= 8 &&
        Math.abs(feat.avgB - shenlongLive.srcFeat.avgB) <= 8,
      `${tag} overall RGB (${feat.avgR.toFixed(0)},${feat.avgG.toFixed(0)},${feat.avgB.toFixed(0)}) must match top-08-shenlong.png (${shenlongLive.srcFeat.avgR.toFixed(0)},${shenlongLive.srcFeat.avgG.toFixed(0)},${shenlongLive.srcFeat.avgB.toFixed(0)})`
    );
    check(
      feat.headIvoryFrac >= 0.35 &&
        feat.tailCrimsonFrac >= 0.45 &&
        Math.abs(feat.headAvgR - shenlongLive.srcFeat.headAvgR) <= 10 &&
        Math.abs(feat.tailAvgR - shenlongLive.srcFeat.tailAvgR) <= 10,
      `${tag} must face +X right (ivory/gold head right=${feat.headIvoryFrac.toFixed(2)}, crimson tail left=${feat.tailCrimsonFrac.toFixed(2)}) matching source`
    );
  }
  // Stage 8 unified 360° dorsal rotation (no upright-bank) + live canvas right/left orientation flip
  checkEq(
    s8SteerCheck.hasLegacyPolicyHook,
    false,
    'Legacy getShenlongRotationPolicy hook must be removed after unifying 360° rotation'
  );
  for (const r of s8SteerCheck.results) {
    const vErr = angleDiffDeg(r.targetAng, r.velAng);
    const hErr = angleDiffDeg(r.targetAng, r.heading);
    const rErr = angleDiffDeg(r.velAng, r.renderAng);
    check(vErr <= 6, `Stage 8 direction ${r.name} velocity angle err must be <=6°, got ${vErr.toFixed(1)}°`);
    check(hErr <= 6, `Stage 8 direction ${r.name} heading angle err must be <=6°, got ${hErr.toFixed(1)}°`);
    check(
      rErr <= 6,
      `Stage 8 unified 360° renderAngle vs velocity angle on ${r.name} must be <=6°, got ${rErr.toFixed(1)}° (render=${r.renderAngDeg.toFixed(1)}°)`
    );
  }
  check(
    Math.abs(Math.abs(s8SteerCheck.shenlongLeftRenderDeg) - 180) <= 1 &&
      Math.abs(Math.abs(s8SteerCheck.pengLeftRenderDeg) - 180) <= 1,
    `Stage 8 Shenlong (${s8SteerCheck.shenlongLeftRenderDeg.toFixed(1)}°) and Peng (${s8SteerCheck.pengLeftRenderDeg.toFixed(1)}°) must both rotate 180° at heading=pi`
  );
  check(
    s8SteerCheck.rightFacingSplit.right.warmIvory >= 40 &&
      s8SteerCheck.rightFacingSplit.right.warmIvory > s8SteerCheck.rightFacingSplit.left.warmIvory * 4 &&
      s8SteerCheck.rightFacingSplit.left.crimson >= 40,
    `Live canvas Stage 8 facing right must place golden/ivory head on right and crimson tail on left, got ${JSON.stringify(s8SteerCheck.rightFacingSplit)}`
  );
  check(
    s8SteerCheck.leftFacingSplit.left.warmIvory >= 40 &&
      s8SteerCheck.leftFacingSplit.left.warmIvory > s8SteerCheck.leftFacingSplit.right.warmIvory * 4 &&
      s8SteerCheck.leftFacingSplit.right.crimson >= 40,
    `Live canvas Stage 8 facing left must rotate 180° so golden/ivory head is on left and crimson tail is on right, got ${JSON.stringify(s8SteerCheck.leftFacingSplit)}`
  );
  check(shenlongLive.insideViewport, `Shenlong sprite must not clip outside ${label} viewport`);
  check(shenlongLive.clearOfHud, `Shenlong sprite must not overlap top HUD on ${label}`);
  check(shenlongLive.clearOfJoystick, `Shenlong sprite must not overlap joystick on ${label}`);
  check(
    shenlongLive.nearbyVisible >= 2,
    `Nearby high-tier creatures must remain visible in Stage 8 framing on ${label}, got ${shenlongLive.nearbyVisible}`
  );
  check(
    s7WarnCheck.playerStage === 7 && s7WarnCheck.warningCount >= 1 && s7WarnCheck.warningStage === 8 && s7WarnCheck.warningEdge === 'right',
    `Stage 7 Peng must receive readable right-edge warning for approaching Stage 8 Shenlong, got ${JSON.stringify(s7WarnCheck)}`
  );
  console.log(
    `[PASS 12] Subject Scale & Shenlong v3 (${label}): S1=${s1PctW.toFixed(2)}%W, S4=${s4PctW.toFixed(2)}%W, S7(鹏)=${s7PctW.toFixed(2)}%W, S8(神龙)=${shenlongLive.bodyLenPx.toFixed(1)}px (${shenlongLive.pctWidth.toFixed(2)}%W / ${s8PctShort.toFixed(2)}%short, hudGap=${shenlongLive.hudGapPx.toFixed(1)}px, joyGap=${shenlongLive.joyGapPx.toFixed(1)}px), Peng/Kun=${kunPengRatio.toFixed(3)}x, Shenlong/Peng=${pengShenlongRatio.toFixed(3)}x (measured ${shenlongLive.measuredRatio.toFixed(3)}x), cell=${shenlongLive.cellSize}px, srcMatch=OK, rot=unified-360, anim=+${animDelta.toFixed(1)}f`
  );

  // 13. Mobile Late-Game Performance & Lossless Quality Verification (390x844 DPR2 @ CDP CPU 4x)
  // Measurement methodology:
  //  - Evolves through real physics to Stage 7 (鹏) and Stage 8 (神龙, freeroam) so the exact
  //    production sprite loader, mip atlas pipeline, and renderer run end-to-end.
  //  - Waits for active stage animated atlases to finish baking, populates full 16-creature
  //    ecosystem around the player, enables CDP Emulation.setCPUThrottlingRate({ rate: 4 })
  //    to simulate a mid-range mobile CPU, actively steers via real touch joystick, and collects
  //    2,400ms of live requestAnimationFrame inter-frame deltas.
  //  - Asserts steady-state p95 <= 20ms, long frames (>33.3ms) < 1.0%, full DPR2 backing canvas
  //    (780x1688), active mip cell >= 1.15x physical display pixels (lossless), and pruned texture RAM.
  let latePerfSummary = null;
  if (isMobile) {
    const measureThrottledStage = async (targetStage) => {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await page.evaluate((target) => {
        const dbg = window.__BIGFISH_DEBUG__;
        dbg.startGame(888 + target);
        dbg.clearCreatures();
        dbg.setStartGrace(0);
        dbg.setInvuln(120);
        const plan = [
          [1, 4],
          [2, 5],
          [3, 6],
          [4, 7],
          [5, 8],
          [6, 9],
          [7, 10],
        ];
        for (const [st, count] of plan) {
          if (st >= target) break;
          dbg.clearCreatures();
          for (let i = 0; i < count; i++) {
            dbg.spawnCreature({ stage: st, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
            dbg.stepSeconds(0.12, { x: 1, y: 0 });
          }
        }
        if (dbg.getState().victoryPending) {
          dbg.stepSeconds(dbg.getState().victoryDelayTimer + 0.1);
        }
        if (dbg.getState().mode === 'victory') {
          dbg.continueFreeRoam();
        }
        dbg.clearCreatures();
        dbg.setInvuln(120);
        // Let natural 16-creature ecosystem spawn & camera zoom settle
        dbg.stepSeconds(2.5, { x: -0.6, y: -0.2 });
        dbg.setInvuln(120);
      }, targetStage);

      await page.waitForFunction(
        () => {
          const st = window.__BIGFISH_DEBUG__.getState();
          return ['whale', 'kun', 'peng', 'shenlong'].every((slug) =>
            st.loadedSprites.some((s) => s.slug === slug && s.animated)
          );
        },
        null,
        { timeout: 15000 }
      );
      // Let periodic texture pruning settle
      await page.waitForTimeout(300);

      await ptrDown(page, cdp, true, jcx, jcy);
      await ptrMove(page, cdp, true, jcx - 38, jcy - 12);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.waitForTimeout(350); // settle under throttle

      const perf = await page.evaluate(
        () =>
          new Promise((resolve) => {
            window.__BIGFISH_DEBUG__.resetPerfStats();
            const dts = [];
            let last = null;
            const start = performance.now();
            function sample(ts) {
              if (last !== null) dts.push(ts - last);
              last = ts;
              window.__BIGFISH_DEBUG__.setInvuln(120);
              if (ts - start >= 2400) {
                const sorted = [...dts].sort((a, b) => a - b);
                const pct = (p) =>
                  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
                const avg = dts.reduce((a, b) => a + b, 0) / Math.max(1, dts.length);
                const long33 = dts.filter((v) => v > 33.33).length;
                const st = window.__BIGFISH_DEBUG__.getState();
                const mem = window.__BIGFISH_DEBUG__.getSpriteMemoryStats();
                const enginePerf = window.__BIGFISH_DEBUG__.getPerfStats();
                const canvas = document.getElementById('game-canvas');
                resolve({
                  n: dts.length,
                  p50: Number(pct(50).toFixed(2)),
                  p95: Number(pct(95).toFixed(2)),
                  p99: Number(pct(99).toFixed(2)),
                  max: Number(sorted[sorted.length - 1].toFixed(2)),
                  fps: Number((1000 / avg).toFixed(1)),
                  long33,
                  long33Pct: Number(((long33 / Math.max(1, dts.length)) * 100).toFixed(2)),
                  canvasWidth: canvas.width,
                  canvasHeight: canvas.height,
                  ppu: st.camera.ppu,
                  stage: st.player.stage,
                  mem,
                  enginePerf,
                });
              } else {
                requestAnimationFrame(sample);
              }
            }
            requestAnimationFrame(sample);
          })
      );

      await ptrUp(page, cdp, true);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      return perf;
    };

    const s7Perf = await measureThrottledStage(7);
    const s8Perf = await measureThrottledStage(8);

    for (const [tag, perf] of [
      ['S7 鹏', s7Perf],
      ['S8 神龙', s8Perf],
    ]) {
      checkEq(
        perf.canvasWidth,
        viewport.width * 2,
        `${tag} must keep full DPR2 backing width (${viewport.width * 2}px), got ${perf.canvasWidth}`
      );
      checkEq(
        perf.canvasHeight,
        viewport.height * 2,
        `${tag} must keep full DPR2 backing height (${viewport.height * 2}px), got ${perf.canvasHeight}`
      );
      check(
        perf.p95 <= 20,
        `${tag} CPU 4x throttled steady-state p95 must be <=20ms, got ${perf.p95}ms`
      );
      check(
        perf.long33Pct < 1.0,
        `${tag} CPU 4x throttled long frames (>33.3ms) must be <1%, got ${perf.long33Pct}% (${perf.long33}/${perf.n})`
      );
      check(
        perf.fps >= 55,
        `${tag} CPU 4x throttled steady-state FPS must be >=55, got ${perf.fps}`
      );
      check(
        perf.mem.totalRgbaMB <= 60,
        `${tag} pruned mip sprite RGBA memory should be <=60MB (was ~234MB), got ${perf.mem.totalRgbaMB}MB`
      );
      // Verify every active mip maintains >=1.15x physical display pixels (lossless sharpness!)
      for (const sInfo of perf.mem.stages) {
        const sCfg = stagesCfg[sInfo.stage - 1];
        const metaSpan = (sInfo.rawCellPx / 50.0) * (sCfg?.displayScale ?? 1);
        const drawPhysPx = metaSpan * perf.ppu * 2;
        const minAllowedCell = Math.min(sInfo.rawCellPx, Math.floor(drawPhysPx * 1.15));
        check(
          sInfo.activeCellPx >= minAllowedCell,
          `${tag} stage ${sInfo.slug} active cell (${sInfo.activeCellPx}px) must stay >=1.15x physical draw size (${drawPhysPx.toFixed(1)}px)`
        );
      }
      check(
        perf.enginePerf.samples > 30 && perf.enginePerf.fps >= 50,
        `${tag} in-app perf telemetry should report healthy FPS, got ${JSON.stringify(perf.enginePerf)}`
      );
    }

    latePerfSummary = {
      s7: { fps: s7Perf.fps, p50: s7Perf.p50, p95: s7Perf.p95, p99: s7Perf.p99, long33Pct: s7Perf.long33Pct, rgbaMB: s7Perf.mem.totalRgbaMB },
      s8: { fps: s8Perf.fps, p50: s8Perf.p50, p95: s8Perf.p95, p99: s8Perf.p99, long33Pct: s8Perf.long33Pct, rgbaMB: s8Perf.mem.totalRgbaMB },
    };
    console.log(
      `[PASS 13] Mobile CPU4x Late-Game Steady Perf & Lossless Quality: ` +
        `S7(鹏)=${s7Perf.fps}fps p50=${s7Perf.p50}ms p95=${s7Perf.p95}ms >33ms=${s7Perf.long33Pct}% RAM=${s7Perf.mem.totalRgbaMB}MB | ` +
        `S8(神龙)=${s8Perf.fps}fps p50=${s8Perf.p50}ms p95=${s8Perf.p95}ms >33ms=${s8Perf.long33Pct}% RAM=${s8Perf.mem.totalRgbaMB}MB`
    );

    // 14. Stage-Transition & Cold-Start Stutter Probe (Mobile 390x844 DPR2 @ CDP CPU 4x)
    // Specifically exercises the exact user-reported Peng appearance & evolution moments WITHOUT
    // pre-warming assets or lifting CPU throttling:
    //  14a. Fresh context S4 -> S5 (Peng first prefetches & appears on screen) under CPU 4x
    //  14b. Fresh context S6 -> S7 evolution window (3s before + 5s after evolving to Peng) under CPU 4x
    //  14c. Fresh context Cold-Start S7 (Peng) first 3s & Cold-Start S8 (Shenlong) first 3s under CPU 4x
    const summarizeDts = (dts) => {
      const sorted = [...dts].sort((a, b) => a - b);
      const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
      const avg = dts.reduce((a, b) => a + b, 0) / Math.max(1, dts.length);
      const long33 = dts.filter((v) => v > 33.33).length;
      const long100 = dts.filter((v) => v > 100).length;
      return {
        n: dts.length,
        fps: Number((1000 / avg).toFixed(1)),
        p50: Number(pct(50).toFixed(2)),
        p95: Number(pct(95).toFixed(2)),
        p99: Number(pct(99).toFixed(2)),
        max: Number((sorted[sorted.length - 1] || 0).toFixed(2)),
        long33,
        long33Pct: Number(((long33 / Math.max(1, dts.length)) * 100).toFixed(2)),
        long100,
      };
    };

    const runFreshTransitionProbe = async (mode, targetStage) => {
      const pCtx = await browser.newContext({
        viewport,
        deviceScaleFactor: 2,
        hasTouch: true,
        isMobile: true,
      });
      const pPage = await pCtx.newPage();
      const pCdp = await pCtx.newCDPSession(pPage);
      await pPage.goto(baseUrl, { waitUntil: 'networkidle' });
      await pPage.waitForFunction(() => Boolean(window.__BIGFISH_DEBUG__), { timeout: 5000 });
      await pPage.click('#btn-start');
      await waitForMode(pPage, 'playing');
      const { cx: pcx, cy: pcy } = await getJoystickCenter(pPage);

      let out;
      if (mode === 's4_to_s5_peng') {
        // Bring player to S4 (0 XP), turn on CPU 4x, feed Sharks to trigger S4 45% Peng prefetch + S5 evolve + visible Peng
        await pPage.evaluate(() => {
          const dbg = window.__BIGFISH_DEBUG__;
          dbg.setStartGrace(0);
          dbg.setInvuln(180);
          for (const [st, cnt] of [[1, 4], [2, 5], [3, 6]]) {
            dbg.clearCreatures();
            for (let i = 0; i < cnt; i++) {
              dbg.spawnCreature({ stage: st, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
              dbg.stepSeconds(0.12, { x: 1, y: 0 });
            }
          }
          dbg.setInvuln(180);
        });
        await pCdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await ptrDown(pPage, pCdp, true, pcx, pcy);
        await ptrMove(pPage, pCdp, true, pcx - 44, pcy - 10);
        await pPage.evaluate(() => {
          window.__PROBE__ = { active: true, last: null, dts: [] };
          const tick = (ts) => {
            const p = window.__PROBE__;
            if (!p || !p.active) return;
            if (p.last !== null) p.dts.push(ts - p.last);
            p.last = ts;
            window.__BIGFISH_DEBUG__.setInvuln(180);
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        for (let i = 0; i < 7; i++) {
          await pPage.evaluate(() => {
            window.__BIGFISH_DEBUG__.spawnCreature({ stage: 4, offsetX: 0.12, offsetY: 0, vx: 0, vy: 0 });
          });
          await pPage.waitForTimeout(200);
        }
        await pPage.evaluate(() => {
          window.__BIGFISH_DEBUG__.spawnCreature({ stage: 7, offsetX: 8, offsetY: 0, vx: -4, vy: 0 });
        });
        await pPage.waitForTimeout(3200);
        out = await pPage.evaluate(() => {
          window.__PROBE__.active = false;
          return {
            dts: window.__PROBE__.dts,
            finalStage: window.__BIGFISH_DEBUG__.getState().player.stage,
            mem: window.__BIGFISH_DEBUG__.getSpriteMemoryStats(),
          };
        });
        await ptrUp(pPage, pCdp, true);
      } else if (mode === 's6_to_s7') {
        // Bring player to S6 at 7/9 Kuns (1400/1800 XP) under CPU 4x, steer 3s in S6, eat 2 Kuns to evolve -> S7, steer 5s in S7
        await pPage.evaluate(() => {
          const dbg = window.__BIGFISH_DEBUG__;
          dbg.setStartGrace(0);
          dbg.setInvuln(180);
          for (const [st, cnt] of [[1, 4], [2, 5], [3, 6], [4, 7], [5, 8]]) {
            dbg.clearCreatures();
            for (let i = 0; i < cnt; i++) {
              dbg.spawnCreature({ stage: st, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
              dbg.stepSeconds(0.12, { x: 1, y: 0 });
            }
          }
          dbg.clearCreatures();
          for (let i = 0; i < 7; i++) {
            dbg.spawnCreature({ stage: 6, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
            dbg.stepSeconds(0.12, { x: 1, y: 0 });
          }
          dbg.setInvuln(180);
        });
        await pCdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await ptrDown(pPage, pCdp, true, pcx, pcy);
        await ptrMove(pPage, pCdp, true, pcx - 44, pcy - 10);

        await pPage.evaluate(() => {
          window.__PROBE__ = { active: true, last: null, before: [], after: [], transitioned: false };
          const tick = (ts) => {
            const p = window.__PROBE__;
            if (!p || !p.active) return;
            if (p.last !== null) {
              const dt = ts - p.last;
              const st = window.__BIGFISH_DEBUG__.getState().player.stage;
              if (st >= 7) p.transitioned = true;
              (p.transitioned ? p.after : p.before).push(dt);
            }
            p.last = ts;
            window.__BIGFISH_DEBUG__.setInvuln(180);
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });

        await pPage.waitForTimeout(2800);
        await pPage.evaluate(() => {
          const dbg = window.__BIGFISH_DEBUG__;
          dbg.setInvuln(180);
          dbg.spawnCreature({ stage: 6, offsetX: 0.1, offsetY: 0, vx: 0, vy: 0 });
          dbg.spawnCreature({ stage: 6, offsetX: 0.12, offsetY: 0, vx: 0, vy: 0 });
        });
        await pPage.waitForTimeout(5000);
        out = await pPage.evaluate(() => {
          window.__PROBE__.active = false;
          return {
            before: window.__PROBE__.before,
            after: window.__PROBE__.after,
            finalStage: window.__BIGFISH_DEBUG__.getState().player.stage,
            mem: window.__BIGFISH_DEBUG__.getSpriteMemoryStats(),
          };
        });
        await ptrUp(pPage, pCdp, true);
      } else {
        // Cold-start direct jump to S7 or S8 under CPU 4x, measuring first 3s while all S5-S8 assets decode & slice live
        await pCdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await pPage.evaluate((target) => {
          const dbg = window.__BIGFISH_DEBUG__;
          dbg.setStartGrace(0);
          dbg.setInvuln(180);
          const plan = [[1, 4], [2, 5], [3, 6], [4, 7], [5, 8], [6, 9], [7, 10]];
          for (const [st, cnt] of plan) {
            if (st >= target) break;
            dbg.clearCreatures();
            for (let i = 0; i < cnt; i++) {
              dbg.spawnCreature({ stage: st, offsetX: 0.25, offsetY: 0, vx: 0, vy: 0 });
              dbg.stepSeconds(0.12, { x: 1, y: 0 });
            }
          }
          if (dbg.getState().victoryPending) {
            dbg.stepSeconds(dbg.getState().victoryDelayTimer + 0.1);
          }
          if (dbg.getState().mode === 'victory') dbg.continueFreeRoam();
          dbg.setInvuln(180);
        }, targetStage);
        await ptrDown(pPage, pCdp, true, pcx, pcy);
        await ptrMove(pPage, pCdp, true, pcx - 44, pcy - 10);
        out = await pPage.evaluate(
          () =>
            new Promise((resolve) => {
              const dts = [];
              let last = null;
              const start = performance.now();
              const tick = (ts) => {
                if (last !== null) dts.push(ts - last);
                last = ts;
                window.__BIGFISH_DEBUG__.setInvuln(180);
                if (ts - start >= 3000) {
                  resolve({
                    dts,
                    finalStage: window.__BIGFISH_DEBUG__.getState().player.stage,
                    mem: window.__BIGFISH_DEBUG__.getSpriteMemoryStats(),
                  });
                } else {
                  requestAnimationFrame(tick);
                }
              };
              requestAnimationFrame(tick);
            })
        );
        await ptrUp(pPage, pCdp, true);
      }

      await pCdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await pCtx.close();
      return out;
    };

    const s45Raw = await runFreshTransitionProbe('s4_to_s5_peng', 5);
    const s45 = summarizeDts(s45Raw.dts);
    const s67Raw = await runFreshTransitionProbe('s6_to_s7', 7);
    const s67All = summarizeDts([...s67Raw.before, ...s67Raw.after]);
    const s67After = summarizeDts(s67Raw.after);
    const coldS7Raw = await runFreshTransitionProbe('cold', 7);
    const coldS7 = summarizeDts(coldS7Raw.dts);
    const coldS8Raw = await runFreshTransitionProbe('cold', 8);
    const coldS8 = summarizeDts(coldS8Raw.dts);

    checkEq(s45Raw.finalStage, 5, 'S4->S5 Peng-appears probe must reach Stage 5');
    checkEq(s67Raw.finalStage, 7, 'S6->S7 transition probe must reach Stage 7 (鹏)');
    check(s67Raw.after.length >= 200, `S6->S7 probe should capture >=200 post-evolution frames, got ${s67Raw.after.length}`);
    for (const [tag, stats] of [
      ['S4->S5 Peng appears', s45],
      ['S6->S7 evolve window', s67All],
      ['S6->S7 post-evolve 5s', s67After],
      ['Cold S7 first 3s', coldS7],
      ['Cold S8 first 3s', coldS8],
    ]) {
      check(stats.fps >= 55, `${tag} (CPU4x) FPS must be >=55, got ${stats.fps}`);
      check(stats.p95 <= 20, `${tag} (CPU4x) p95 must be <=20ms, got ${stats.p95}ms`);
      check(stats.long100 === 0, `${tag} (CPU4x) must have ZERO >100ms stalls, got ${stats.long100} (max=${stats.max}ms)`);
      check(
        stats.long33Pct <= 1.5,
        `${tag} (CPU4x) >33ms long frames must be <=1.5%, got ${stats.long33Pct}% (${stats.long33}/${stats.n}, max=${stats.max}ms)`
      );
    }

    latePerfSummary.transition = {
      s4ToS5PengAppears: { ...s45, rgbaMB: s45Raw.mem.totalRgbaMB },
      s6ToS7: { ...s67All, afterFps: s67After.fps, afterP95: s67After.p95, afterLong33: s67After.long33, rgbaMB: s67Raw.mem.totalRgbaMB },
      coldS7First3s: { ...coldS7, rgbaMB: coldS7Raw.mem.totalRgbaMB },
      coldS8First3s: { ...coldS8, rgbaMB: coldS8Raw.mem.totalRgbaMB },
    };
    console.log(
      `[PASS 14] Mobile CPU4x Transition & Cold-Start Stutter Probe: ` +
        `S4->S5(鹏首现)=${s45.fps}fps p95=${s45.p95}ms max=${s45.max}ms >33ms=${s45.long33} (${s45Raw.mem.totalRgbaMB}MB) | ` +
        `S6->S7=${s67All.fps}fps p95=${s67All.p95}ms max=${s67All.max}ms >33ms=${s67All.long33} (${s67Raw.mem.totalRgbaMB}MB) | ` +
        `ColdS7(3s)=${coldS7.fps}fps p95=${coldS7.p95}ms max=${coldS7.max}ms >33ms=${coldS7.long33} (${coldS7Raw.mem.totalRgbaMB}MB) | ` +
        `ColdS8(3s)=${coldS8.fps}fps p95=${coldS8.p95}ms max=${coldS8.max}ms >33ms=${coldS8.long33} (${coldS8Raw.mem.totalRgbaMB}MB)`
    );
  }

  checkEq(consoleErrors.length, 0, `Unexpected console errors: ${consoleErrors.join('; ')}`);
  checkEq(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);

  await context.close();
  return {
    label,
    assertions: assertionCount,
    initialRequests: initialRequests.length,
    initialBytes: totalInitialBytes,
    coverBytes,
    initialKB: Number((totalInitialBytes / 1024).toFixed(1)),
    fps: fpsSamples.measuredFps,
    ...(latePerfSummary ? { latePerfSummary } : {}),
  };
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.error('dist/index.html missing — run `npm run build` first.');
    process.exit(1);
  }

  const { server, url } = await startStaticServer(DIST_DIR);
  const browser = await launchBrowser();

  try {
    const desktopSummary = await runSuiteForViewport(
      browser,
      url,
      'Desktop',
      { width: 1280, height: 720 },
      false
    );
    const mobileSummary = await runSuiteForViewport(
      browser,
      url,
      'Mobile',
      { width: 390, height: 844 },
      true
    );

    const totalAssertions = desktopSummary.assertions + mobileSummary.assertions;
    console.log('\n================ E2E SUMMARY ================');
    console.log(JSON.stringify({ totalAssertions, desktopSummary, mobileSummary }, null, 2));
    console.log('ALL E2E CHECKS PASSED!');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('\n[E2E FAILED]', err);
  process.exit(1);
});
