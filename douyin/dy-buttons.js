// All geometry is in design units. A touch target may extend beyond its painted face.
export function minHit(designPerCss) {
  return Math.ceil(88 * designPerCss);
}

export function insideRect(p, r) {
  return Boolean(p && r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
}

const plates = new Map();
const gold = ['#fffbc3', '#ecaa47', '#975021', '#ffdc81', '#fff7bb'];
const palettes = {
  vermilion: ['#ff9e57', '#c8391c', '#a11712', '#7a1013', '#e94922'],
  sea: ['#388595', '#15506a', '#0b364c', '#092234', '#185773'],
  jade: ['#387e80', '#165560', '#0a343f', '#09232f', '#155456'],
  disabled: ['#687175', '#47434b', '#393337', '#30272a', '#544545'],
};

function enamel(ctx, y, height, colors) {
  const fill = ctx.createLinearGradient(0, y, 0, y + height);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

// Curved shoulders on the seals, round ends on the Feed and sound controls.
function outline(ctx, w, h, inset, round) {
  const x = w / 2 - inset;
  const y = h / 2 - inset;
  ctx.beginPath();
  if (round) {
    ctx.arc(x - y, 0, y, -Math.PI / 2, Math.PI / 2);
    ctx.arc(y - x, 0, y, Math.PI / 2, 1.5 * Math.PI);
  } else {
    const r = y * 0.48;
    ctx.moveTo(-x + r, -y);
    ctx.lineTo(x - r, -y);
    ctx.quadraticCurveTo(x - r * 0.8, -y + r * 0.8, x, -y + r);
    ctx.lineTo(x, y - r);
    ctx.quadraticCurveTo(x - r * 0.8, y - r * 0.8, x - r, y);
    ctx.lineTo(-x + r, y);
    ctx.quadraticCurveTo(-x + r * 0.8, y - r * 0.8, -x, y - r);
    ctx.lineTo(-x, -y + r);
    ctx.quadraticCurveTo(-x + r * 0.8, -y + r * 0.8, -x + r, -y);
  }
  ctx.closePath();
}

function gem(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.lineTo(x, y - r * 1.55);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r * 1.55);
  ctx.closePath();
  ctx.fill();
}

// Bake the gradients, recessed line and gilt details only when a style or size changes.
function plate(style, w, h, round) {
  const key = style + (w === h ? '-badge' : round ? '-round' : '-seal');
  const cached = plates.get(key);
  if (cached && cached.w === w && cached.h === h) return cached.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * 1.5);
  canvas.height = Math.ceil(h * 1.5);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.translate(w / 2, h / 2);
  const rim = style === 'jade' ? ['#ffebaf', '#a4dfca', '#4d9b9a', '#99e1d6'] : gold;
  const metal = enamel(ctx, -h / 2, h, rim);
  outline(ctx, w, h, 1, round);
  ctx.fillStyle = '#25191b';
  ctx.fill();
  ctx.translate(0, -2);
  outline(ctx, w, h, 4, round);
  ctx.fillStyle = enamel(ctx, -h / 2, h, palettes[style]);
  ctx.fill();
  ctx.strokeStyle = metal;
  ctx.lineWidth = 4;
  ctx.stroke();
  outline(ctx, w, h, 10, round);
  ctx.strokeStyle = style === 'vermilion' ? '#ffbc69' : '#83c7bc';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = '#fff6bf';
  ctx.beginPath();
  ctx.ellipse(0, 5 - h / 2, w * (w === h ? 0.11 : 0.24), 1.6, 0, 0, Math.PI * 2);
  ctx.fill();
  if (w > h * 1.7) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.translate(20 - w / 2, 0);
      ctx.fillStyle = '#ffdd87';
      gem(ctx, 0, 0, 5);
      if (w >= 315) {
        ctx.strokeStyle = '#ffe6a4';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(1, 0);
        ctx.bezierCurveTo(17, 0, 14, -21, 31, -17);
        ctx.bezierCurveTo(43, -14, 32, 0, 28, -9);
        ctx.moveTo(1, 0);
        ctx.bezierCurveTo(18, 0, 15, 21, 39, 14);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(2, -10);
        ctx.quadraticCurveTo(6, -23, 21, -27);
        ctx.moveTo(2, 10);
        ctx.quadraticCurveTo(6, 23, 21, 27);
        ctx.strokeStyle = '#edbd76';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  plates.set(key, { w, h, canvas });
  return canvas;
}

function icon(ctx, name) {
  ctx.lineWidth = 3.8;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath();
  if (name === 'restart') {
    ctx.arc(0, 0, 14, -2.7, 2.65);
    ctx.moveTo(-13, -16);
    ctx.lineTo(-13, -5);
    ctx.lineTo(-3, -5);
  } else if (name === 'wave') {
    for (const y of [-6, 5]) {
      ctx.moveTo(-17, y);
      ctx.bezierCurveTo(-3, y + 12, 1, y - 12, 17, y);
    }
  } else if (name === 'fish') {
    ctx.moveTo(-10, 0);
    ctx.quadraticCurveTo(5, -19, 19, 0);
    ctx.quadraticCurveTo(5, 19, -10, 0);
    ctx.lineTo(-18, -8);
    ctx.lineTo(-18, 8);
    ctx.closePath();
    ctx.moveTo(10, 0);
    ctx.arc(9, 0, 1, 0, 2 * Math.PI);
  } else {
    ctx.moveTo(-18, -6);
    ctx.lineTo(-11, -6);
    ctx.lineTo(-2, -14);
    ctx.lineTo(-2, 14);
    ctx.lineTo(-11, 6);
    ctx.lineTo(-18, 6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    if (name === 'muted') {
      ctx.moveTo(6, -6);
      ctx.lineTo(18, 6);
      ctx.moveTo(6, 6);
      ctx.lineTo(18, -6);
    } else {
      for (const r of [11, 19]) {
        ctx.moveTo(-2 + r * Math.cos(0.7), -r * Math.sin(0.7));
        ctx.arc(-2, 0, r, -0.7, 0.7);
      }
    }
  }
  ctx.stroke();
}

export function drawButton(ctx, font, rect, label, symbol, style, state = 'normal') {
  const badge = !label;
  const round = badge || symbol === 'fish';
  const h = Math.min(rect.h, badge ? 88 : round ? 94 : 104);
  const w = badge ? h : rect.w;
  const down = state === 'pressed';
  const disabled = state === 'disabled';
  const zoom = down ? 0.95 : 1;
  ctx.save();
  ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2 + (down ? 4 : 0));
  ctx.scale(zoom, zoom);
  if (disabled) ctx.globalAlpha *= 0.68;
  ctx.drawImage(plate(disabled ? 'disabled' : style, w, h, round), -w / 2, -h / 2, w, h);
  if (down || state === 'hover') {
    outline(ctx, w, h, 5, round);
    ctx.fillStyle = down ? 'rgba(255,219,132,0.22)' : 'rgba(255,242,194,0.12)';
    ctx.fill();
    ctx.strokeStyle = '#fff9c8';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const innerW = w - (w >= 315 ? 148 : 64);
  const size = Math.min(36, innerW / (label.length + 1.35));
  ctx.translate(0, -2);
  if (!badge) {
    ctx.scale(size / 36, size / 36);
    ctx.font = '700 36px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText ? ctx.measureText(label).width : label.length * 36;
    const iconW = 38;
    const iconGap = 14;
    const totalW = iconW + iconGap + textW;
    const textCx = -totalW / 2 + iconW + iconGap + textW / 2;
    ctx.fillStyle = style === 'vermilion' ? '#6c110a' : '#031524';
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.strokeText(label, textCx, 2);
    ctx.fillStyle = '#fff8df';
    ctx.fillText(label, textCx, 0);
    ctx.translate(-totalW / 2 + iconW / 2, 0);
  } else {
    ctx.scale(1.16, 1.16);
  }
  ctx.fillStyle = ctx.strokeStyle = style === 'jade' ? '#bcffec' : '#ffe5a3';
  icon(ctx, symbol);
  ctx.restore();
}

export function retryRect(box, designPerCss) {
  const h = minHit(designPerCss);
  const w = Math.max(h, Math.min(500, box.right - box.left - 12));
  return { x: (box.left + box.right - w) / 2, y: box.bottom - h, w, h };
}
