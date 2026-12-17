// Optional, offline rebuild of the single title-screen illustration strip.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const stages = ['tadpole', 'frog', 'goldfish', 'shark', 'whale', 'kun', 'peng', 'shenlong'];
const sources = await Promise.all(stages.map(async (stage, i) => {
  const file = new URL(`../assets/renders/stage-0${i + 1}-${stage}.png`, import.meta.url);
  return 'data:image/png;base64,' + await readFile(file, 'base64');
}));

const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
try {
  const page = await browser.newPage();
  const data = await page.evaluate(async (sources) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const widths = [88, 94, 100, 108, 118, 134, 142, 176];
    let left = 6;
    for (const [i, src] of sources.entries()) {
      const image = new Image();
      image.src = src;
      await image.decode();
      // The side views use independent framing. Peng has wider transparent margins in its 1024² PNG,
      // while Shenlong (final stage) fills ~90% of its frame and gets a subtle golden glow.
      const last = i === sources.length - 1;
      const isPeng = i === 6;
      const size = widths[i] * (isPeng ? 1.6 : last ? 1.08 : 1.05);
      if (last) {
        ctx.shadowColor = '#ffb338';
        ctx.shadowBlur = 18;
      }
      ctx.drawImage(image, left + (widths[i] - size) / 2, 64 - size / 2, size, size);
      left += widths[i];
      if (!last) {
        ctx.fillStyle = '#ffe7aa';
        ctx.fill(new Path2D(`M${left + 11} 49 l18 15 -18 15 8 -15Z`));
        left += 44;
      }
    }
    return canvas.toDataURL('image/webp', .9);
  }, sources);
  await writeFile(new URL('../public/cover/evolution.webp', import.meta.url),
    Buffer.from(data.split(',')[1], 'base64'));
} finally {
  await browser.close();
}
