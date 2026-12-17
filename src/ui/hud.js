import { MAX_STAGE, getStageConfig } from '../config/stages.js';

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class HudController {
  constructor() {
    this.elHud = document.getElementById('hud');
    this.elStageNum = document.getElementById('hud-stage-num');
    this.elStageName = document.getElementById('hud-stage-name');
    this.elNextHint = document.getElementById('hud-next-hint');
    this.elXpFill = document.getElementById('hud-xp-fill');
    this.elXpText = document.getElementById('hud-xp-text');
    this.elEaten = document.getElementById('hud-eaten');
    this.elTime = document.getElementById('hud-time');
    this.btnMute = document.getElementById('btn-mute');

    this.overlayTitle = document.getElementById('overlay-title');
    this.overlayGameOver = document.getElementById('overlay-gameover');
    this.overlayVictory = document.getElementById('overlay-victory');

    this.elGoKiller = document.getElementById('go-killer');
    this.elGoStage = document.getElementById('go-stage');
    this.elGoTime = document.getElementById('go-time');
    this.elGoEaten = document.getElementById('go-eaten');

    this.elVicTime = document.getElementById('vic-time');
    this.elVicEaten = document.getElementById('vic-eaten');

    this.btnStart = document.getElementById('btn-start');
    this.btnRestart = document.getElementById('btn-restart');
    this.btnVicRestart = document.getElementById('btn-vic-restart');
    this.btnVicContinue = document.getElementById('btn-vic-continue');

    this.elDpad = document.getElementById('touch-dpad');
    this.elDpadKnob = document.getElementById('dpad-knob');
    this._dpadPointerId = null;
  }

  bindActions({ onStart, onRestart, onContinue, onToggleMute, onTouchDirection }) {
    this.btnStart.addEventListener('click', () => onStart?.());
    this.btnRestart.addEventListener('click', () => onRestart?.());
    this.btnVicRestart.addEventListener('click', () => onRestart?.());
    this.btnVicContinue.addEventListener('click', () => onContinue?.());

    this.btnMute.addEventListener('click', () => {
      const muted = onToggleMute?.();
      this.btnMute.textContent = muted ? '🔇' : '🔊';
    });

    this._setupDpad(onTouchDirection);
  }

  _setupDpad(onTouchDirection) {
    const ring = this.elDpad.querySelector('.dpad-ring');
    const maxOffset = 34;

    const updateFromClient = (clientX, clientY) => {
      const rect = ring.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (dist < 8) {
        this.elDpadKnob.style.transform = 'translate(0px, 0px)';
        onTouchDirection?.(0, 0);
        return;
      }

      // Snap cleanly to 8-way directions to match Arrow-key mechanics
      const angle = Math.atan2(dy, dx);
      const octant = Math.round(angle / (Math.PI / 4));
      const snappedAngle = octant * (Math.PI / 4);
      const nx = Math.cos(snappedAngle);
      const ny = Math.sin(snappedAngle);

      const clamped = Math.min(maxOffset, dist);
      this.elDpadKnob.style.transform = `translate(${(nx * clamped).toFixed(1)}px, ${(ny * clamped).toFixed(1)}px)`;
      onTouchDirection?.(nx, ny);
    };

    const release = () => {
      this._dpadPointerId = null;
      this.elDpadKnob.style.transform = 'translate(0px, 0px)';
      onTouchDirection?.(0, 0);
    };

    ring.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this._dpadPointerId = e.pointerId;
      ring.setPointerCapture?.(e.pointerId);
      updateFromClient(e.clientX, e.clientY);
    });

    ring.addEventListener('pointermove', (e) => {
      if (this._dpadPointerId !== e.pointerId) return;
      e.preventDefault();
      updateFromClient(e.clientX, e.clientY);
    });

    ring.addEventListener('pointerup', (e) => {
      if (this._dpadPointerId !== e.pointerId) return;
      release();
    });

    ring.addEventListener('pointercancel', (e) => {
      if (this._dpadPointerId !== e.pointerId) return;
      release();
    });
  }

  sync(snapshot) {
    const { mode, player, survivedSeconds, stats } = snapshot;

    const showHud = mode === 'playing' || mode === 'dying' || mode === 'freeroam';
    this.elHud.classList.toggle('hidden', !showHud);
    this.elDpad.classList.toggle('hidden', mode !== 'playing' && mode !== 'freeroam');

    this.overlayTitle.classList.toggle('hidden', mode !== 'title');
    this.overlayGameOver.classList.toggle('hidden', mode !== 'gameover');
    this.overlayVictory.classList.toggle('hidden', mode !== 'victory');

    if (showHud) {
      this.elStageNum.textContent = `第 ${player.stage} 阶`;
      this.elStageName.textContent = player.name;

      if (player.stage < MAX_STAGE && player.xpToNext) {
        const nextCfg = getStageConfig(player.stage + 1);
        this.elNextHint.textContent = `→ ${nextCfg.name}`;
        const pct = Math.min(100, Math.max(0, (player.xp / player.xpToNext) * 100));
        this.elXpFill.style.width = `${pct.toFixed(1)}%`;
        this.elXpText.textContent = `${Math.floor(player.xp)} / ${player.xpToNext}`;
      } else {
        this.elNextHint.textContent = '终阶';
        this.elXpFill.style.width = '100%';
        this.elXpText.textContent = '扶摇化鹏 · 自由遨游';
      }

      this.elEaten.textContent = `吞 ${stats.eatenCount}`;
      this.elTime.textContent = formatTime(survivedSeconds);
    }

    if (mode === 'gameover') {
      const killer = stats.killedByName || '高阶生物';
      this.elGoKiller.textContent = `被【${killer}】吞噬`;
      this.elGoStage.textContent = `第 ${player.stage} 阶 · ${player.name}`;
      this.elGoTime.textContent = formatTime(survivedSeconds);
      this.elGoEaten.textContent = `${stats.eatenCount} 只`;
    }

    if (mode === 'victory') {
      this.elVicTime.textContent = formatTime(survivedSeconds);
      this.elVicEaten.textContent = `${stats.eatenCount} 只`;
    }
  }
}
