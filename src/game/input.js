/**
 * Analog virtual-joystick input controller (touch + mouse pointer only).
 * Keyboard directional keys (ArrowUp/Down/Left/Right & WASD) are intentionally
 * NOT bound so movement is exclusively controlled by the on-screen virtual joystick.
 */

export class InputController {
  constructor(onAnyAction) {
    this.vec = { x: 0, y: 0, magnitude: 0, active: false };
    this.onAnyAction = onAnyAction;

    this._onBlur = () => {
      this.clear();
    };

    this._onVisibilityChange = () => {
      if (document.hidden) {
        this.clear();
      }
    };

    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  /**
   * Sets the normalized analog joystick vector where hypot(x, y) is in [0, 1].
   */
  setJoystickVector(x, y) {
    const len = Math.hypot(x, y);
    if (len > 1e-4) {
      const clampedMag = Math.min(1, len);
      const scale = clampedMag / len;
      this.vec.x = x * scale;
      this.vec.y = y * scale;
      this.vec.magnitude = clampedMag;
      this.vec.active = true;
      this.onAnyAction?.('joystick');
    } else {
      this.vec.x = 0;
      this.vec.y = 0;
      this.vec.magnitude = 0;
      this.vec.active = false;
    }
  }

  clear() {
    this.vec.x = 0;
    this.vec.y = 0;
    this.vec.magnitude = 0;
    this.vec.active = false;
  }

  getVector() {
    return {
      x: this.vec.x,
      y: this.vec.y,
      magnitude: this.vec.magnitude,
      active: this.vec.active,
    };
  }

  destroy() {
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }
}
