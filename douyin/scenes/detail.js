// 详情页场景（独立文件，切到详情页或冷启动详情时按需挂载）：
// - 首屏对齐网页版封面/标题页：化龙主视觉 + 「神龙：吞噬进化」+ 「一尾蝌蚪 · 八阶化龙」+ 八阶进化链 + 金色「开始游戏」按钮
// - 点击「开始游戏」后进入完整 8 阶玩法：无限海面、高阶预警、3 条命 + 1.8s 无敌 + 击退、网页版样式 HUD 与虚拟摇杆
// - 升至第 8 阶神龙后停留 2.8s 再触发 5.5s 不可跳过化龙演出，结束后展示网页版同款「化龙」结算页
// - 所有界面元素在 Canvas 2D 内严格按 app.box 安全区绘制，无 DOM / 弹窗 / Toast

import {
  computeCoverLayout,
  drawDetailCover,
  ensureDetailCoverAssets,
} from '../dy-cover.js';
import {
  computeDetailLayout,
  drawGameOverOverlay,
  drawPlayHud,
  drawVictoryOverlay,
  ensureVictoryUiAssets,
} from '../dy-hud.js';
import { insideRect } from '../dy-buttons.js';
import { DyVirtualJoystick } from '../dy-joystick.js';

export async function prepareScene(app) {
  if (app?.session) {
    app.session.sprites.enableDetailAssets();
    await app.session.sprites.init();
  }
}

export function createScene() {
  let app = null;
  let joystick = null;
  let layout = null;
  let coverLayout = null;
  let press = null;
  let hovered = null;
  let pruneAccum = 0;
  let coverTime = 0;

  function syncLayout() {
    if (!app || !app.box) return;
    layout = computeDetailLayout(app.box, app.designPerCss);
    coverLayout = computeCoverLayout(app.box, app.designPerCss);
    joystick?.layout(app.box, app.designPerCss);
    app.renderer.setSafeTopCss(app.designToCssY(layout.hudRect.y + layout.hudRect.h + 10));
  }

  function clearPress() {
    press = null;
    hovered = null;
    joystick?.reset();
    app?.session?.input?.clear();
  }

  function state(key) {
    if (press) return press.key === key && press.inside ? 'pressed' : 'normal';
    return hovered === key ? 'hover' : 'normal';
  }

  function hitButton(p) {
    const { sim, ceremony } = app.session;
    if (sim.mode === 'title') {
      if (coverLayout && insideRect(p, coverLayout.startBtn)) return 'startBtn';
      return null;
    }
    if (sim.mode === 'victory' && ceremony.phase === 'result') {
      if (insideRect(p, layout.vicRestartBtn)) return 'vicRestartBtn';
      if (insideRect(p, layout.vicContinueBtn)) return 'vicContinueBtn';
    }
    if (sim.mode === 'gameover' && insideRect(p, layout.goRestartBtn)) return 'goRestartBtn';
    if ((sim.mode === 'playing' || sim.mode === 'freeroam') && insideRect(p, layout.muteBtn)) return 'muteBtn';
    return null;
  }

  function inBox(p) {
    const b = app?.box;
    return Boolean(b && p && p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom);
  }

  return {
    mount(hostApp) {
      app = hostApp;
      clearPress();
      pruneAccum = 0;
      coverTime = 0;

      joystick = new DyVirtualJoystick((vx, vy) => {
        app?.session?.input?.setJoystickVector(vx, vy);
      });

      ensureDetailCoverAssets(() => app?.invalidate());
      ensureVictoryUiAssets(() => app?.invalidate());
      if (typeof app.session.prepareDetailAssets === 'function') {
        app.session.prepareDetailAssets();
      }
      syncLayout();
    },

    unmount() {
      clearPress();
      app?.session?.ceremony?.setPaused(true);
      joystick = null;
      layout = null;
      coverLayout = null;
      app = null;
    },

    onLayout() {
      clearPress();
      syncLayout();
    },

    cancelPress() {
      clearPress();
    },

    update(dt) {
      if (!app) return false;
      const { sim, input, ceremony, sprites } = app.session;
      app.session.tickEffects(dt);

      if (sim.mode === 'title') {
        coverTime += dt;
        return true;
      }

      if (sim.mode === 'victory') {
        ceremony.update(dt);
        // Ceremony animates smoothly; once in 'result' phase keep lightweight redraws on pointer input
        return ceremony.phase !== 'result';
      }

      const mode = sim.mode;
      sim.step(dt, input.getVector());
      if (sim.mode !== mode) clearPress();

      pruneAccum += dt;
      if (pruneAccum >= 2.0) {
        pruneAccum = 0;
        sprites.pruneUnusedStages(sim.player.stage, sim.creatures);
      }
      return true;
    },

    onPointer(type, p, e) {
      if (!app || !app.box) return;
      if (!layout || !coverLayout) syncLayout();
      const { sim, audio } = app.session;
      const playing = sim.mode === 'playing' || sim.mode === 'freeroam';
      const key = hitButton(p);
      if (type === 'pointerdown') {
        if (playing) audio.unlock();
        hovered = null;
        if (key && !press) {
          press = { key, id: e.pointerId, inside: true };
          app.invalidate();
        } else if (!key && playing && inBox(p)) {
          joystick?.onPointerDown(p, e.pointerId);
        }
        return;
      }
      if (type === 'pointermove') {
        if (press && e.pointerId === press.id) {
          press.inside = key === press.key;
          app.invalidate();
        } else if (!joystick?.onPointerMove(p, e.pointerId) && hovered !== key) {
          hovered = key;
          app.invalidate();
        }
        return;
      }
      joystick?.onPointerEnd(e.pointerId);
      hovered = null;
      if (!press || e.pointerId !== press.id) return;
      const activate = type === 'pointerup' && key === press.key;
      press = null;
      if (activate) {
        app.vibrate();
        if (key === 'startBtn') app.session.enterDetailGameplay();
        else if (key === 'muteBtn') audio.toggleMute();
        else if (key === 'vicContinueBtn') app.session.continueFreeRoam();
        else app.session.restartRun();
      }
      app.invalidate();
    },

    render(ctx) {
      if (!app) return;
      const { sim, audio, ceremony } = app.session;

      // 0. 详情页首屏（对齐网页版封面/标题页）
      if (sim.mode === 'title') {
        if (!app.box) return;
        if (!coverLayout) syncLayout();
        drawDetailCover(ctx, app, coverLayout, coverTime, state('startBtn'));
        return;
      }

      // 1. 化龙结局全屏演出 + 「化龙」结算页
      if (sim.mode === 'victory') {
        ceremony.render(ctx, app.canvas.width, app.canvas.height);
        if (!app.box) return;
        if (!layout) syncLayout();
        app.applyDesignTransform(ctx);
        drawVictoryOverlay(ctx, app.font, layout, {
          phase: ceremony.phase,
          mergeProgress: ceremony.mergeProgress,
          seconds: sim.survivedSeconds,
          eaten: sim.stats.eatenCount,
          bestSeconds: app.session.bestVictorySeconds,
          isNewRecord: app.session.lastVictoryWasNewBest,
          restartState: state('vicRestartBtn'),
          continueState: state('vicContinueBtn'),
        });
        return;
      }

      // 2. 无限深海世界与 8 阶生物渲染（复用网页版共享渲染管线，全画布铺满）
      app.renderer.render(sim);

      if (!app.box) return;
      if (!layout) syncLayout();
      app.applyDesignTransform(ctx);

      const hudState = sim.getHudState();

      // 3. 顶部安全区 HUD（对齐网页版深海毛玻璃栏）
      if (sim.mode === 'playing' || sim.mode === 'dying' || sim.mode === 'freeroam') {
        drawPlayHud(
          ctx,
          app.font,
          layout,
          hudState,
          audio.muted,
          app.session.hurtPulse,
          sim.mode === 'dying' ? 'disabled' : state('muteBtn')
        );
      }

      // 4. 屏幕偏右下虚拟摇杆
      if (sim.mode === 'playing' || sim.mode === 'freeroam') {
        joystick?.render(ctx);
      }

      // 5. 三条命耗尽结算卡（对齐网页版）
      if (sim.mode === 'gameover') {
        drawGameOverOverlay(ctx, app.font, layout, hudState, state('goRestartBtn'));
      }
    },
  };
}
