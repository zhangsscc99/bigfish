/**
 * 8-directional input controller.
 * Primary control: Keyboard Arrow keys (ArrowUp/Down/Left/Right) + WASD alias.
 * Mobile fallback: On-screen virtual directional pad (8-way).
 */

const KEY_TO_DIR = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
};

export class InputController {
  constructor(onAnyAction) {
    this.keys = new Set();
    this.touchDir = { x: 0, y: 0 };
    this.onAnyAction = onAnyAction;

    this._onKeyDown = (e) => {
      const dir = KEY_TO_DIR[e.code] || KEY_TO_DIR[e.key];
      if (dir) {
        e.preventDefault();
        this.keys.add(dir);
        this.onAnyAction?.('dir', dir);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        this.onAnyAction?.('confirm', e.code);
      }
    };

    this._onKeyUp = (e) => {
      const dir = KEY_TO_DIR[e.code] || KEY_TO_DIR[e.key];
      if (dir) {
        e.preventDefault();
        this.keys.delete(dir);
      }
    };

    this._onBlur = () => {
      this.keys.clear();
      this.touchDir.x = 0;
      this.touchDir.y = 0;
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp, { passive: false });
    window.addEventListener('blur', this._onBlur);
  }

  setTouchDirection(dx, dy) {
    this.touchDir.x = dx;
    this.touchDir.y = dy;
    if (dx !== 0 || dy !== 0) {
      this.onAnyAction?.('dir', 'touch');
    }
  }

  clear() {
    this.keys.clear();
    this.touchDir.x = 0;
    this.touchDir.y = 0;
  }

  getVector() {
    let x = 0;
    let y = 0;
    if (this.keys.has('left')) x -= 1;
    if (this.keys.has('right')) x += 1;
    if (this.keys.has('up')) y -= 1;
    if (this.keys.has('down')) y += 1;

    if (x === 0 && y === 0) {
      x = this.touchDir.x;
      y = this.touchDir.y;
    }

    const len = Math.hypot(x, y);
    if (len > 1e-4) {
      return { x: x / len, y: y / len, active: true };
    }
    return { x: 0, y: 0, active: false };
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
