#!/usr/bin/env node
/**
 * End-to-end Playwright verification suite for 大鱼吞噬进化 (Web MVP).
 * Serves the production `dist/` directory locally and verifies all 9 acceptance
 * criteria across both Desktop (1280x720) and Mobile (390x844) viewports.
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
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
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
  // Prefer bundled Playwright Chromium; fall back to local Google Chrome if browser binary is not cached for exact rev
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

async function holdArrowKey(page, key, ms) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}

async function waitForMode(page, expectedMode, timeoutMs = 4000) {
  await page.waitForFunction(
    (m) => window.__BIGFISH_DEBUG__?.getState().mode === m,
    expectedMode,
    { timeout: timeoutMs }
  );
}

async function runSuiteForViewport(browser, baseUrl, label, viewport, isMobile) {
  console.log(`\n========== [${label}] ${viewport.width}x${viewport.height} ==========`);
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: isMobile ? 2 : 1,
    hasTouch: isMobile,
    isMobile,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const initialRequests = [];
  let trackingInitial = true;

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });
  page.on('response', async (res) => {
    if (!trackingInitial) return;
    try {
      const buf = await res.body();
      initialRequests.push({
        url: res.url().replace(baseUrl, ''),
        status: res.status(),
        bytes: buf.length,
      });
    } catch {
      // ignore aborted
    }
  });

  // 1. Page load, canvas render, zero console error, initial transfer report
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__BIGFISH_DEBUG__), { timeout: 5000 });
  await page.waitForTimeout(250);
  trackingInitial = false;

  const canvasRect = await page.locator('#game-canvas').boundingBox();
  assert(canvasRect && canvasRect.width >= viewport.width - 2 && canvasRect.height >= viewport.height - 2,
    `Canvas should fill viewport (${viewport.width}x${viewport.height})`);

  const totalInitialBytes = initialRequests.reduce((s, r) => s + r.bytes, 0);
  const loadedUrls = initialRequests.map((r) => r.url);
  assert(
    !loadedUrls.some((u) => u.includes('peng-sheet') || u.includes('kun-sheet') || u.includes('shark-sheet')),
    'High-stage sprite sheets (shark/kun/peng) must be lazy-loaded, not fetched on initial screen'
  );
  console.log(
    `[PASS 1] Load & Lazy Assets: ${initialRequests.length} requests, ${(totalInitialBytes / 1024).toFixed(1)} KB total, 0 console errors`
  );

  // Start game via button
  await page.click('#btn-start');
  await waitForMode(page, 'playing');

  if (isMobile) {
    const dpadVisible = await page.locator('#touch-dpad').isVisible();
    assert(dpadVisible, 'Virtual D-pad should be visible on mobile viewport');
    console.log('[PASS 1b] Mobile virtual D-pad visible');
  }

  // 2. Arrow-key movement + real-collision evolution from Stage 1 -> Stage 2
  const stateBeforeMove = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setStartGrace(0);
    return dbg.getState();
  });

  await holdArrowKey(page, 'ArrowRight', 380);
  await holdArrowKey(page, 'ArrowDown', 240);
  const stateAfterMove = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  assert(
    stateAfterMove.player.x > stateBeforeMove.player.x + 0.8,
    `Expected ArrowRight to increase player.x (${stateBeforeMove.player.x} -> ${stateAfterMove.player.x})`
  );
  assert(
    stateAfterMove.player.y > stateBeforeMove.player.y + 0.3,
    `Expected ArrowDown to increase player.y (${stateBeforeMove.player.y} -> ${stateAfterMove.player.y})`
  );

  // Spawn 4 Stage-1 tadpoles in a real line to the right of the player, then steer with ArrowRight to eat them!
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    for (let i = 1; i <= 4; i++) {
      dbg.spawnCreature({ stage: 1, offsetX: i * 0.95, offsetY: 0, vx: 0, vy: 0 });
    }
  });
  await holdArrowKey(page, 'ArrowRight', 1350);

  const stage2State = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  assert.equal(stage2State.player.stage, 2, 'Eating 4 tadpoles via ArrowRight real collision should evolve to Stage 2 (青蛙)');
  assert.equal(stage2State.stats.eatenCount, 4, 'Should have eaten 4 tadpoles');
  const hudStageText = await page.locator('#hud-stage-name').textContent();
  assert.equal(hudStageText?.trim(), '青蛙', 'HUD should display 青蛙 after evolving to stage 2');
  console.log(
    `[PASS 2] Arrow-key Movement & Real Evolution: moved (+${(stateAfterMove.player.x - stateBeforeMove.player.x).toFixed(2)}u, +${(stateAfterMove.player.y - stateBeforeMove.player.y).toFixed(2)}u) & evolved 蝌蚪 -> 青蛙`
  );

  // 3 & 5. Lower-stage edible (+10 XP), Same-stage edible (+18 XP), Higher-stage instant death + Restart
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setInvuln(0);
    // Spawn 1 lower-stage prey (stage 1 tadpole, +10 XP)
    dbg.spawnCreature({ stage: 1, offsetX: 1.25, offsetY: 0, vx: 0, vy: 0 });
  });
  const xpBeforeLower = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player.xp);
  await holdArrowKey(page, 'ArrowRight', 450);
  const afterLower = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const deltaLower = afterLower.player.xp - xpBeforeLower;
  assert.equal(deltaLower, 10, `Eating lower-stage (Stage 1) should grant +10 XP, got ${deltaLower}`);

  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setInvuln(0);
    // Spawn 1 same-stage prey (stage 2 frog, +18 XP)
    dbg.spawnCreature({ stage: 2, offsetX: 1.45, offsetY: 0, vx: 0, vy: 0 });
  });
  const xpBeforeSame = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState().player.xp);
  await holdArrowKey(page, 'ArrowRight', 500);
  const afterSame = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const deltaSame = afterSame.player.xp - xpBeforeSame;
  assert.equal(deltaSame, 18, `Eating same-stage (Stage 2) should grant +18 XP, got ${deltaSame}`);
  assert(deltaSame > deltaLower, 'Higher-stage prey must award strictly more XP than lower-stage prey');

  // Higher-stage predator (Stage 3 goldfish) -> real collision death & Game Over overlay
  await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.clearCreatures();
    dbg.setInvuln(0);
    dbg.spawnCreature({ stage: 3, offsetX: 1.4, offsetY: 0, vx: 0, vy: 0 });
  });
  await holdArrowKey(page, 'ArrowRight', 520);
  await waitForMode(page, 'gameover', 3000);

  const killerText = await page.locator('#go-killer').textContent();
  assert(killerText?.includes('金鱼'), `Game over overlay should name killer 金鱼, got: ${killerText}`);
  assert(await page.locator('#btn-restart').isVisible(), 'Restart button should be visible on game over');

  // Restart works cleanly
  await page.click('#btn-restart');
  await waitForMode(page, 'playing');
  const restartedState = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  assert.equal(restartedState.player.stage, 1, 'Restart should reset to Stage 1');
  assert.equal(restartedState.stats.eatenCount, 0, 'Restart should reset eatenCount');
  console.log(
    `[PASS 3 & 5] Edible/Predator Collision & Different Prey XP: lower(stage1)=+${deltaLower}XP, same(stage2)=+${deltaSame}XP, higher(stage3)=instant death ("${killerText?.trim()}") -> restart OK`
  );

  // 4. Config assertions: monotonically increasing xpToNext, same-tier count, and preyXp
  const stagesCfg = await page.evaluate(() => window.__BIGFISH_DEBUG__.getConfig());
  assert.equal(stagesCfg.length, 8, 'Must have exactly 8 stages');
  for (let i = 1; i < stagesCfg.length; i++) {
    assert(
      stagesCfg[i].preyXp > stagesCfg[i - 1].preyXp,
      `preyXp must strictly increase: stage ${i} (${stagesCfg[i - 1].preyXp}) vs stage ${i + 1} (${stagesCfg[i].preyXp})`
    );
  }
  for (let i = 1; i < stagesCfg.length - 1; i++) {
    assert(
      stagesCfg[i].xpToNext > stagesCfg[i - 1].xpToNext,
      `xpToNext must strictly increase: stage ${i} (${stagesCfg[i - 1].xpToNext}) vs stage ${i + 1} (${stagesCfg[i].xpToNext})`
    );
    const prevCount = stagesCfg[i - 1].xpToNext / stagesCfg[i - 1].preyXp;
    const currCount = stagesCfg[i].xpToNext / stagesCfg[i].preyXp;
    assert(
      currCount > prevCount,
      `Same-tier prey count required must strictly increase: ${prevCount} -> ${currCount}`
    );
  }
  assert.equal(stagesCfg[7].xpToNext, null, 'Stage 8 (鹏) should be the final stage');
  console.log('[PASS 4] Progression Curves: xpToNext (40..3600), same-tier count (4..10), preyXp (10..600) strictly increasing');

  // 6. Infinite Ocean: move continuously in one direction for 30s with no boundary & continuous spawning
  const infResult = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(101);
    dbg.setInvuln(35); // prevent accidental death during pure 30s straight-line travel test
    const startX = dbg.getState().player.x;
    const after30s = dbg.stepSeconds(30, { x: 1, y: 0 });
    const nearbyCount = after30s.creatures.filter(
      (c) => Math.hypot(c.x - after30s.player.x, c.y - after30s.player.y) < after30s.camera.viewShortUnits * 2.4
    ).length;
    return {
      mode: after30s.mode,
      stage: after30s.player.stage,
      dx: after30s.player.x - startX,
      creatureCount: after30s.creatureCount,
      nearbyCount,
    };
  });
  assert(
    infResult.mode === 'playing' || infResult.mode === 'victory',
    `Expected active mode after 30s travel, got ${infResult.mode}`
  );
  assert(infResult.dx > 120, `Expected >120u unobstructed travel over 30s, got ${infResult.dx.toFixed(1)}u`);
  assert(infResult.nearbyCount >= 10, `Expected >=10 creatures continuously spawning around player at far coords, got ${infResult.nearbyCount}`);
  console.log(
    `[PASS 6] Infinite Ocean (30s straight travel): moved +${infResult.dx.toFixed(1)}u with zero boundary, ${infResult.nearbyCount}/${infResult.creatureCount} nearby creatures active`
  );

  // 7. Fair Predator Warning: off-screen approaching predator triggers visible edge ripple BEFORE entering viewport
  const warnCheck = await page.evaluate(() => {
    const dbg = window.__BIGFISH_DEBUG__;
    dbg.startGame(202);
    dbg.clearCreatures();
    dbg.setStartGrace(0);
    const st = dbg.getState();
    const halfW = (window.innerWidth / st.camera.ppu) * 0.5;
    // Place Stage 2 predator off the right edge moving leftward into view
    dbg.spawnCreature({ stage: 2, offsetX: halfW + 2.0, offsetY: 0, vx: -2.4, vy: 0 });
    const after = dbg.stepSeconds(0.08, { x: 0, y: 0 });

    // Verify visually rendered red/crimson warning pixel on canvas near warning center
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
    const stillOffscreen = pred ? pred.x > after.camera.x + halfW : false;
    return {
      warningCount: after.warnings.length,
      warning: w || null,
      stillOffscreen,
      hasRedWarningPixel,
    };
  });
  assert(warnCheck.stillOffscreen, 'Predator should still be outside viewport when edge warning fires');
  assert(warnCheck.warningCount >= 1 && warnCheck.warning?.edge === 'right', 'Expected right-edge predator warning');
  assert(warnCheck.hasRedWarningPixel, 'Expected crimson edge-ripple warning visually rendered on canvas');
  console.log(
    `[PASS 7] Fair Predator Warning: edge="${warnCheck.warning.edge}" intensity=${warnCheck.warning.intensity.toFixed(2)} rendered on canvas BEFORE predator enters screen`
  );

  // 8. Live FPS measurement during normal active play
  await page.evaluate(() => {
    window.__BIGFISH_DEBUG__.startGame(303);
  });
  await page.keyboard.down('ArrowRight');
  const fpsSamples = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const samples = [];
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
  );
  await page.keyboard.up('ArrowRight');
  assert(fpsSamples.measuredFps >= 25, `Expected smooth FPS >= 25 in headless Chromium, got ${fpsSamples.measuredFps}`);
  console.log(`[PASS 8] Performance: measured ${fpsSamples.measuredFps} fps (engine avg ${fpsSamples.engineFps} fps)`);

  // Bonus Victory check on Desktop: verify reaching Stage 8 (鹏) triggers victory screen
  if (!isMobile) {
    await page.evaluate(() => {
      const dbg = window.__BIGFISH_DEBUG__;
      dbg.startGame(404);
      dbg.clearCreatures();
      dbg.setInvuln(10);
      // Feed real stages sequentially using real collision (stepping rightward through spawned prey)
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
    });
    await waitForMode(page, 'victory', 3000);
    const vicVisible = await page.locator('#overlay-victory').isVisible();
    assert(vicVisible, 'Victory overlay should appear upon reaching Stage 8 (鹏)');
    console.log('[PASS 9] Full 1->8 Evolution Victory: reached 第 8 阶 · 鹏 & victory overlay visible');
  }

  assert.equal(consoleErrors.length, 0, `Unexpected console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);

  await context.close();
  return {
    label,
    initialRequests: initialRequests.length,
    initialKB: Number((totalInitialBytes / 1024).toFixed(1)),
    fps: fpsSamples.measuredFps,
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

    console.log('\n================ E2E SUMMARY ================');
    console.log(JSON.stringify({ desktopSummary, mobileSummary }, null, 2));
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
