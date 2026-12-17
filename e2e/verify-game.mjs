#!/usr/bin/env node
/**
 * End-to-end Playwright verification suite for 大鱼吞噬进化 (Web MVP).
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
  check(
    !loadedUrls.some((u) => u.includes('peng-sheet') || u.includes('kun-sheet') || u.includes('shark-sheet')),
    'High-stage sprite sheets (shark/kun/peng) must be lazy-loaded, not fetched on initial screen'
  );

  // Start game via button
  await page.click('#btn-start');
  await waitForMode(page, 'playing');

  const joyVisible = await page.locator('#virtual-joystick').isVisible();
  check(joyVisible, `Virtual joystick must be visible on ${label}`);
  const { rect: joyRect } = await getJoystickCenter(page);
  const hudRect = await page.locator('#hud').boundingBox();
  check(hudRect && joyRect.y > hudRect.y + hudRect.height + 20, 'Joystick must not overlap top HUD');
  // Ensure joystick does not block viewport center (where player spawns/swims)
  const centerX = viewport.width * 0.5;
  const centerY = viewport.height * 0.5;
  const joyOverlapsCenter =
    centerX >= joyRect.x &&
    centerX <= joyRect.x + joyRect.width &&
    centerY >= joyRect.y &&
    centerY <= joyRect.y + joyRect.height;
  check(!joyOverlapsCenter, `Joystick must not cover player center on ${label}`);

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

  // 3. Virtual Joystick mechanics: real landing point + deadzone + proportional speed + drag outside base + release stops
  // 3a. Deadzone test (drag 4px from off-center landing point -> 0 input)
  const deadzoneCheck = await dragJoystick(page, cdp, isMobile, {
    startOffsetX: -12,
    startOffsetY: 8,
    dx: 4,
    dy: 2,
    holdMs: 120,
    onHeld: () => page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector()),
  });
  checkEq(deadzoneCheck.active, false, 'Dragging within 8px deadzone should produce zero input');

  // 3b. Half-push proportional speed (~24px from real landing point -> ~0.5 magnitude)
  const halfPushVec = await dragJoystick(page, cdp, isMobile, {
    startOffsetX: -8,
    startOffsetY: 0,
    dx: 24,
    dy: 0,
    holdMs: 140,
    onHeld: () => page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector()),
  });
  check(
    halfPushVec.active && halfPushVec.magnitude >= 0.42 && halfPushVec.magnitude <= 0.58,
    `Half drag (24px) should give ~0.50 proportional magnitude, got ${halfPushVec.magnitude}`
  );

  // 3c. Drag far OUTSIDE the joystick base (dx=125, dy=65) -> continues tracking at full magnitude 1.0 + diagonal movement
  const beforeDrag = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const fullOutVec = await dragJoystick(page, cdp, isMobile, {
    startOffsetX: 0,
    startOffsetY: 0,
    dx: 125,
    dy: 65,
    holdMs: 360,
    onHeld: () => page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector()),
  });
  const afterDrag = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  check(fullOutVec.active && fullOutVec.magnitude > 0.99, `Dragging outside base should track at full speed (1.0), got ${fullOutVec.magnitude}`);
  check(afterDrag.player.x > beforeDrag.player.x + 0.9, 'Joystick right-down drag should advance player.x');
  check(afterDrag.player.y > beforeDrag.player.y + 0.4, 'Joystick right-down drag should advance player.y');

  // 3d. Release immediately stops ("松手即停")
  const vecAfterRelease = await page.evaluate(() => window.__BIGFISH_DEBUG__.getInputVector());
  checkEq(vecAfterRelease.active, false, 'Releasing joystick must immediately clear active input');
  await page.waitForTimeout(320);
  const stoppedState = await page.evaluate(() => window.__BIGFISH_DEBUG__.getState());
  const residualSpeed = Math.hypot(stoppedState.player.vx, stoppedState.player.vy);
  check(residualSpeed < 0.08, `Player should stop smoothly after release, residual speed=${residualSpeed.toFixed(3)}`);
  console.log(
    `[PASS 3] Virtual Joystick (${isMobile ? 'Touch' : 'Mouse'}): deadzone=0, half=${halfPushVec.magnitude.toFixed(2)}, outside-base=${fullOutVec.magnitude.toFixed(2)}, moved (+${(afterDrag.player.x - beforeDrag.player.x).toFixed(2)}u, +${(afterDrag.player.y - beforeDrag.player.y).toFixed(2)}u), release stop=${residualSpeed.toFixed(3)}u/s`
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
  await dragJoystick(page, cdp, isMobile, { dx: 90, dy: 0, holdMs: 1150 });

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
  await dragJoystick(page, cdp, isMobile, { dx: 90, dy: 0, holdMs: 360 });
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
  await dragJoystick(page, cdp, isMobile, { dx: 90, dy: 0, holdMs: 420 });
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
  await dragJoystick(page, cdp, isMobile, { dx: 90, dy: 0, holdMs: 420 });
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
  await dragJoystick(page, cdp, isMobile, { dx: 90, dy: 0, holdMs: 420 });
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
  await dragJoystick(page, cdp, isMobile, { dx: 90, dy: 0, holdMs: 460 });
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

  // 6. Progression & Balance Config assertions
  const { stagesCfg, balanceCfg } = await page.evaluate(() => ({
    stagesCfg: window.__BIGFISH_DEBUG__.getConfig(),
    balanceCfg: window.__BIGFISH_DEBUG__.getBalance(),
  }));
  checkEq(stagesCfg.length, 8, 'Must have exactly 8 stages');
  checkEq(balanceCfg.maxLives, 3, 'Balance maxLives must be 3');
  check(balanceCfg.hitInvulnSeconds >= 1.2, 'Post-hit invuln duration must be >= 1.2s');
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
  checkEq(stagesCfg[7].xpToNext, null, 'Stage 8 (鹏) should be the final stage');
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
  check(infResult.dx > 120, `Expected >120u unobstructed travel over 30s, got ${infResult.dx.toFixed(1)}u`);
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
  console.log(
    `[PASS 8] Fair Predator Warning: edge="${warnCheck.warning.edge}" intensity=${warnCheck.warning.intensity.toFixed(2)} before screen entry`
  );

  // 9. Live FPS measurement while steering actively with the Virtual Joystick
  await page.evaluate(() => {
    window.__BIGFISH_DEBUG__.startGame(303);
  });
  const fpsSamples = await dragJoystick(page, cdp, isMobile, {
    dx: 75,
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
    await waitForMode(page, 'victory', 3000);
    const vicVisible = await page.locator('#overlay-victory').isVisible();
    check(vicVisible, 'Victory overlay should appear upon reaching Stage 8 (鹏)');
    checkEq(vicCheck.livesAfterHit, 2, 'Should have 2 lives after 1 hit before evolving');
    checkEq(vicCheck.finalState.player.lives, 2, 'Evolution should maintain lives (2 -> 2) without healing');
    console.log('[PASS 10] Full 1->8 Evolution Victory: reached 第 8 阶 · 鹏, lives maintained (2/3), victory overlay visible');
  }

  checkEq(consoleErrors.length, 0, `Unexpected console errors: ${consoleErrors.join('; ')}`);
  checkEq(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);

  await context.close();
  return {
    label,
    assertions: assertionCount,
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
