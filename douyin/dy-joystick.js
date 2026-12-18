import { JOYSTICK_CONFIG } from './shared/config/stages.js';

/**
 * Pure math step for the virtual joystick (unit-tested via `node --test`).
 * Operates in CSS-pixel units so deadzone (9px), fullSpeed (44px), leash (52px),
 * and progressive power curve (raw^1.65) match the web version 1:1.
 */
export function computeJoystickStep(origin, point, config = JOYSTICK_CONFIG) {
  const {
    maxTravelPx = 44,
    deadzonePx = 9,
    fullSpeedPx = 44,
    responseExponent = 1.65,
    leashRadiusPx = 52,
  } = config;

  let originX = origin.x;
  let originY = origin.y;
  let dx = point.x - originX;
  let dy = point.y - originY;
  let dist = Math.hypot(dx, dy);

  if (dist > leashRadiusPx) {
    const pull = dist - leashRadiusPx;
    const ux = dx / dist;
    const uy = dy / dist;
    originX += ux * pull;
    originY += uy * pull;
    dx = ux * leashRadiusPx;
    dy = uy * leashRadiusPx;
    dist = leashRadiusPx;
  }

  if (dist <= deadzonePx) {
    return {
      originX,
      originY,
      knobX: dx * 0.4,
      knobY: dy * 0.4,
      angle: 0,
      magnitude: 0,
      vx: 0,
      vy: 0,
    };
  }

  const ux = dx / dist;
  const uy = dy / dist;
  const angle = Math.atan2(dy, dx);
  const effectiveSpan = Math.max(1, fullSpeedPx - deadzonePx);
  const rawNorm = Math.min(1, Math.max(0, (dist - deadzonePx) / effectiveSpan));
  const magnitude = responseExponent > 1 ? Math.pow(rawNorm, responseExponent) : rawNorm;
  const visualDist = Math.min(maxTravelPx, dist);

  return {
    originX,
    originY,
    knobX: ux * visualDist,
    knobY: uy * visualDist,
    angle,
    magnitude,
    vx: ux * magnitude,
    vy: uy * magnitude,
  };
}

/**
 * Pure Canvas 2D lower-right virtual joystick for Douyin Detail scene.
 * Pre-bakes the frosted abyssal dial disc into an offscreen canvas (zero per-frame gradient, zero shadowBlur).
 */
export class DyVirtualJoystick {
  constructor(onVector) {
    this.onVector = onVector;
    this.activePointerId = null;
    this.active = false;
    this.centerDesign = { x: 540, y: 1220 };
    this.designPerCss = 720 / 390;

    // Internal tracking in CSS-equivalent design units
    this._originCss = { x: 0, y: 0 };
    this.knobCss = { x: 0, y: 0 };
    this.angle = 0;
    this.magnitude = 0;

    this._dialCanvas = null;
    this._knobCanvas = null;
    this._bakedRadiusPx = 0;
  }

  layout(box, designPerCss) {
    if (!box) return;
    this.designPerCss = Math.max(0.5, designPerCss || 720 / 390);
    const rDesign = this.getBaseRadiusDesign();
    const boxW = box.right - box.left;
    const boxH = box.bottom - box.top;
    const marginX = Math.min(28, boxW * 0.05);
    const marginY = Math.min(44, boxH * 0.045);

    this.centerDesign.x = Math.max(box.left + rDesign + 16, box.right - rDesign - marginX);
    this.centerDesign.y = Math.max(box.top + rDesign + 160, box.bottom - rDesign - marginY);
  }

  getBaseRadiusDesign() {
    return JOYSTICK_CONFIG.baseRadiusPx * this.designPerCss;
  }

  getHitRadiusDesign() {
    // Slightly generous outer hit ring so rapid thumb taps always land cleanly
    return (JOYSTICK_CONFIG.baseRadiusPx + 18) * this.designPerCss;
  }

  containsDesignPoint(p) {
    return Math.hypot(p.x - this.centerDesign.x, p.y - this.centerDesign.y) <= this.getHitRadiusDesign();
  }

  reset() {
    this.activePointerId = null;
    this.active = false;
    this.knobCss.x = 0;
    this.knobCss.y = 0;
    this.angle = 0;
    this.magnitude = 0;
    this.onVector?.(0, 0);
  }

  onPointerDown(p, pointerId) {
    if (!this.containsDesignPoint(p)) return false;
    this.activePointerId = pointerId;
    this.active = true;

    const ptCss = { x: p.x / this.designPerCss, y: p.y / this.designPerCss };
    const cxCss = this.centerDesign.x / this.designPerCss;
    const cyCss = this.centerDesign.y / this.designPerCss;
    const centerDist = Math.hypot(ptCss.x - cxCss, ptCss.y - cyCss);

    if (centerDist <= JOYSTICK_CONFIG.centerAnchorThresholdPx) {
      // Touch near center anchors at real touchdown so resting thumb never jumps
      this._originCss.x = ptCss.x;
      this._originCss.y = ptCss.y;
      this.knobCss.x = 0;
      this.knobCss.y = 0;
      this.angle = 0;
      this.magnitude = 0;
      this.onVector?.(0, 0);
    } else {
      // Outer-ring tap steers immediately from dial center
      this._originCss.x = cxCss;
      this._originCss.y = cyCss;
      this._applyPointCss(ptCss);
    }
    return true;
  }

  onPointerMove(p, pointerId) {
    if (!this.active || pointerId !== this.activePointerId) return false;
    this._applyPointCss({ x: p.x / this.designPerCss, y: p.y / this.designPerCss });
    return true;
  }

  onPointerEnd(pointerId) {
    if (!this.active || pointerId !== this.activePointerId) return false;
    this.reset();
    return true;
  }

  _applyPointCss(ptCss) {
    const step = computeJoystickStep(this._originCss, ptCss, JOYSTICK_CONFIG);
    this._originCss.x = step.originX;
    this._originCss.y = step.originY;
    this.knobCss.x = step.knobX;
    this.knobCss.y = step.knobY;
    this.angle = step.angle;
    this.magnitude = step.magnitude;
    this.onVector?.(step.vx, step.vy);
  }

  _bakeDialCanvas(r) {
    const size = r * 2 + 8;
    const mid = size * 0.5;
    const dial = document.createElement('canvas');
    dial.width = size;
    dial.height = size;
    const dctx = dial.getContext('2d');
    const bg = dctx.createRadialGradient(mid, mid * 0.92, r * 0.1, mid, mid, r);
    bg.addColorStop(0, 'rgba(11, 42, 74, 0.56)');
    bg.addColorStop(0.72, 'rgba(5, 23, 44, 0.68)');
    bg.addColorStop(1, 'rgba(4, 17, 32, 0.84)');
    dctx.fillStyle = bg;
    dctx.beginPath();
    dctx.arc(mid, mid, r * 0.96, 0, Math.PI * 2);
    dctx.fill();

    // Outer hairline ring
    dctx.strokeStyle = 'rgba(135, 223, 214, 0.42)';
    dctx.lineWidth = Math.max(1.5, r * 0.024);
    dctx.beginPath();
    dctx.arc(mid, mid, r * 0.95, 0, Math.PI * 2);
    dctx.stroke();

    // Inner calibrated full-speed ring
    dctx.strokeStyle = 'rgba(135, 223, 214, 0.24)';
    dctx.lineWidth = Math.max(1, r * 0.016);
    if (typeof dctx.setLineDash === 'function') dctx.setLineDash([r * 0.05, r * 0.065]);
    dctx.beginPath();
    dctx.arc(mid, mid, r * (JOYSTICK_CONFIG.fullSpeedPx / JOYSTICK_CONFIG.baseRadiusPx), 0, Math.PI * 2);
    dctx.stroke();
    if (typeof dctx.setLineDash === 'function') dctx.setLineDash([]);

    // Center deadzone ring
    dctx.strokeStyle = 'rgba(255, 245, 217, 0.18)';
    dctx.lineWidth = Math.max(1, r * 0.015);
    dctx.beginPath();
    dctx.arc(mid, mid, r * (JOYSTICK_CONFIG.deadzonePx / JOYSTICK_CONFIG.baseRadiusPx), 0, Math.PI * 2);
    dctx.stroke();

    // 4 Cardinal compass diamond ticks
    dctx.fillStyle = 'rgba(135, 223, 214, 0.78)';
    const tickIn = r * 0.78;
    const tickOut = r * 0.9;
    const tickW = r * 0.048;
    const dirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    for (let i = 0; i < dirs.length; i++) {
      const [dx, dy] = dirs[i];
      const px = -dy;
      const py = dx;
      const tm = (tickIn + tickOut) * 0.5;
      dctx.beginPath();
      dctx.moveTo(mid + dx * tickOut, mid + dy * tickOut);
      dctx.lineTo(mid + dx * tm + px * tickW, mid + dy * tm + py * tickW);
      dctx.lineTo(mid + dx * tickIn, mid + dy * tickIn);
      dctx.lineTo(mid + dx * tm - px * tickW, mid + dy * tm - py * tickW);
      dctx.closePath();
      dctx.fill();
    }
    return dial;
  }

  _bakeKnobCanvas(kr) {
    const kSize = kr * 2 + 8;
    const kMid = kSize * 0.5;
    const knob = document.createElement('canvas');
    knob.width = kSize;
    knob.height = kSize;
    const kctx = knob.getContext('2d');
    // Layered opaque pearl-jade jewel (avoids Android/iOS gradient opacity inheritance quirk)
    kctx.fillStyle = '#1a6b73';
    kctx.beginPath();
    kctx.arc(kMid, kMid, kr * 0.94, 0, Math.PI * 2);
    kctx.fill();

    kctx.fillStyle = '#6ecfc8';
    kctx.beginPath();
    kctx.arc(kMid - kr * 0.08, kMid - kr * 0.08, kr * 0.72, 0, Math.PI * 2);
    kctx.fill();

    kctx.fillStyle = '#fff5d9';
    kctx.beginPath();
    kctx.arc(kMid - kr * 0.24, kMid - kr * 0.26, kr * 0.34, 0, Math.PI * 2);
    kctx.fill();

    kctx.strokeStyle = 'rgba(255, 245, 217, 0.78)';
    kctx.lineWidth = Math.max(1.5, kr * 0.08);
    kctx.beginPath();
    kctx.arc(kMid, kMid, kr * 0.94, 0, Math.PI * 2);
    kctx.stroke();
    return knob;
  }

  _ensureSprites(pixelRadius) {
    const r = Math.max(48, Math.min(220, Math.round(pixelRadius)));
    if (this._dialCanvas && Math.abs(this._bakedRadiusPx - r) < 4) return;
    this._bakedRadiusPx = r;
    this._dialCanvas = this._bakeDialCanvas(r);
    const kr = Math.max(20, Math.round(r * (JOYSTICK_CONFIG.knobRadiusPx / JOYSTICK_CONFIG.baseRadiusPx)));
    this._knobCanvas = this._bakeKnobCanvas(kr);
  }

  render(ctx) {
    const r = this.getBaseRadiusDesign();
    this._ensureSprites(r);

    const cx = this.centerDesign.x;
    const cy = this.centerDesign.y;
    const knobDx = this.knobCss.x * this.designPerCss;
    const knobDy = this.knobCss.y * this.designPerCss;

    ctx.save();
    ctx.globalAlpha = this.active ? 0.96 : 0.74;
    ctx.drawImage(this._dialCanvas, cx - r - 4, cy - r - 4, (r + 4) * 2, (r + 4) * 2);

    if (this.magnitude > 0.01) {
      // Dynamic tether line
      ctx.strokeStyle = 'rgba(135, 223, 214, ' + (0.28 + this.magnitude * 0.52).toFixed(2) + ')';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + knobDx, cy + knobDy);
      ctx.stroke();

      // Dynamic directional rim arc
      ctx.strokeStyle = this.magnitude > 0.85 ? '#ffcf80' : '#87dfd6';
      ctx.globalAlpha = 0.4 + this.magnitude * 0.55;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.86, this.angle - 0.52, this.angle + 0.52);
      ctx.stroke();
    }

    // Thumbstick knob
    const kr = JOYSTICK_CONFIG.knobRadiusPx * this.designPerCss;
    ctx.globalAlpha = this.active ? 1 : 0.86;
    ctx.drawImage(this._knobCanvas, cx + knobDx - kr - 4, cy + knobDy - kr - 4, (kr + 4) * 2, (kr + 4) * 2);
    ctx.restore();
  }
}
