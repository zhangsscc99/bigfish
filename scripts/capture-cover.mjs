// Run from the repository root after vite build. Optionally pass the old dist
// directory for a side-by-side cold-cache measurement.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const sizes = [
  ['mobile', 390, 844],
  ['small', 360, 740],
  ['desktop', 1280, 720],
];
const samples = 7;
const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function capture(browser, directory, baseline) {
  const server = await preview({
    build: { outDir: resolve(directory) },
    preview: { host: '127.0.0.1', port: 0 },
  });
  try {
    const url = server.resolvedUrls.local[0];
    console.log(directory, browser.version());
    for (const [name, width, height] of sizes) {
      const mobile = width < 500;
      const runs = [];
      for (let i = 0; i < samples; i++) {
        // newPage creates a fresh isolated browser context on every run.
        const page = await browser.newPage({
          viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
          deviceScaleFactor: mobile ? 2 : 1,
        });
        await page.goto(url);
        await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length &&
          performance.getEntriesByType('resource').some(r => r.name.includes('goldfish-sheet')));
        runs.push(await page.evaluate(() => {
          const [nav] = performance.getEntriesByType('navigation');
          const resources = performance.getEntriesByType('resource');
          return {
            requests: resources.length + 1,
            bytes: resources.reduce((total, r) => total + r.decodedBodySize, nav.decodedBodySize),
            fcp: performance.getEntriesByName('first-contentful-paint')[0].startTime,
            load: nav.loadEventEnd,
          };
        }));

        if (!baseline && !i) {
          const cover = page.locator('#overlay-title');
          const animations = () => cover.evaluate(el => el.getAnimations({ subtree: true }).length);
          const start = page.locator('#btn-start');
          const box = await start.boundingBox();
          assert(box.height >= 44 && box.width >= 44 && box.y + box.height <= height);
          console.log('button', Math.round(box.width), Math.round(box.height));
          assert(await animations() > 0);
          await page.emulateMedia({ reducedMotion: 'reduce' });
          assert.equal(await animations(), 0);
          await page.screenshot({ path: `docs/cover/cover-${name}.png`, scale: 'css' });
          await page.emulateMedia({ reducedMotion: 'no-preference' });
          if (mobile) await start.tap();
          else await start.click();
          await page.waitForFunction(() => window.__BIGFISH_DEBUG__.getState().mode === 'playing');
          assert(await cover.isHidden());
          assert.equal(await animations(), 0);
        }
        await page.close();
      }
      console.log(name, Object.fromEntries(['requests', 'bytes', 'fcp', 'load'].map(key =>
        [key, median(runs.map(run => run[key]))])));
    }
  } finally {
    await server.close();
  }
}

await mkdir('docs/cover', { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
try {
  if (process.argv[2]) await capture(browser, process.argv[2], true);
  await capture(browser, 'dist', false);
} finally {
  await browser.close();
}
