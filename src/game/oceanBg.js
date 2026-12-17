/**
 * Procedural infinite deep-sea background renderer.
 * Uses world-space modular tiling so swimming indefinitely in any direction
 * provides crisp parallax motion cues with zero world boundaries.
 */

function posMod(n, m) {
  return ((n % m) + m) % m;
}

// Deterministic pseudo-random table for plankton / light motes
const MOTE_COUNT = 54;
const MOTES = Array.from({ length: MOTE_COUNT }, (_, i) => {
  const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
  const s3 = Math.sin(i * 419.2 + 97.1) * 43758.5453;
  const fx = s1 - Math.floor(s1);
  const fy = s2 - Math.floor(s2);
  const fz = s3 - Math.floor(s3);
  return {
    fx,
    fy,
    size: 1.1 + fz * 2.4,
    alpha: 0.12 + fz * 0.24,
    phase: fz * Math.PI * 2,
    layer: i % 3, // 0: deep slow, 1: mid, 2: near crisp
    tint: i % 5 === 0 ? '#ffcf80' : i % 2 === 0 ? '#87dfd6' : '#b7e8f5',
  };
});

export class OceanBackground {
  render(ctx, width, height, camX, camY, ppu, time, stageProgress) {
    // 1. Rich deep-sea base gradient (subtle tonal shift from coastal indigo to mythic abyssal jade-navy)
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.68
    );
    const shift = Math.min(1, Math.max(0, stageProgress));
    const centerTop = shift > 0.65 ? '#0c2e4f' : '#0b2a4a';
    grad.addColorStop(0, centerTop);
    grad.addColorStop(0.55, '#08203a');
    grad.addColorStop(1, '#041120');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // 2. Soft drifting ocean caustic ribbons (tiled seamlessly in world space)
    const causticTile = 440;
    const causticScale = 0.28; // parallax factor
    const cOffX = posMod(camX * ppu * causticScale + time * 14, causticTile);
    const cOffY = posMod(camY * ppu * causticScale + time * 9, causticTile);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let gx = -causticTile; gx <= width + causticTile; gx += causticTile) {
      for (let gy = -causticTile; gy <= height + causticTile; gy += causticTile) {
        const bx = gx - cOffX;
        const by = gy - cOffY;
        const pulse = 0.5 + 0.5 * Math.sin(time * 0.75 + (gx + gy) * 0.01);
        const r = 130 + pulse * 35;
        const cg = ctx.createRadialGradient(bx + 180, by + 160, 8, bx + 180, by + 160, r);
        cg.addColorStop(0, `rgba(135, 223, 214, ${0.036 + pulse * 0.018})`);
        cg.addColorStop(0.6, 'rgba(52, 134, 178, 0.018)');
        cg.addColorStop(1, 'rgba(8, 33, 60, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(bx + 180, by + 160, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 3. Subtle underwater current contour lines (faint, tactile depth feel — NOT a programmer grid)
    const waveTile = 320;
    const wOffX = posMod(camX * ppu * 0.55, waveTile);
    const wOffY = posMod(camY * ppu * 0.55, waveTile);
    ctx.save();
    ctx.strokeStyle = 'rgba(135, 223, 214, 0.045)';
    ctx.lineWidth = 1.25;
    for (let gy = -waveTile; gy <= height + waveTile; gy += waveTile) {
      const baseY = gy - wOffY;
      ctx.beginPath();
      for (let x = -40; x <= width + 40; x += 40) {
        const worldSample = (x + wOffX) * 0.0196;
        const y = baseY + Math.sin(worldSample + time * 0.8) * 14;
        if (x === -40) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 4. Three parallax layers of drifting plankton & micro-bubbles
    const layerConfig = [
      { parallax: 0.35, tile: 360, scale: 0.8 },
      { parallax: 0.65, tile: 320, scale: 1.0 },
      { parallax: 1.0, tile: 280, scale: 1.15 },
    ];

    ctx.save();
    for (let l = 0; l < 3; l++) {
      const { parallax, tile, scale } = layerConfig[l];
      const ox = posMod(camX * ppu * parallax, tile);
      const oy = posMod(camY * ppu * parallax, tile);

      for (let i = 0; i < MOTES.length; i++) {
        const m = MOTES[i];
        if (m.layer !== l) continue;
        const driftX = Math.sin(time * 0.6 + m.phase) * 7;
        const driftY = Math.cos(time * 0.5 + m.phase) * 5;
        const localX = posMod(m.fx * tile - ox + driftX, tile);
        const localY = posMod(m.fy * tile - oy + driftY, tile);
        const twinkle = 0.65 + 0.35 * Math.sin(time * 1.6 + m.phase);
        ctx.fillStyle = m.tint;
        ctx.globalAlpha = m.alpha * twinkle;

        for (let px = localX; px < width + 10; px += tile) {
          for (let py = localY; py < height + 10; py += tile) {
            ctx.beginPath();
            ctx.arc(px, py, m.size * scale, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
    ctx.restore();

    // 5. Soft peripheral deep-sea vignette
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.36,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.58
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(2, 9, 18, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }
}
