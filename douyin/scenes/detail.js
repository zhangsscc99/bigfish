// 详情页场景（独立文件，切到详情页或冷启动详情时按需挂载）：
// - 完整 8 阶《大鱼吞噬进化》玩法：无限海面、高阶进屏前边缘暗流预警、3 条命 + 1.8s 无敌 + 击退
// - 唯一移动控制：屏幕偏右下虚拟摇杆（触摸拖动，死区 9px / 满速 44px / raw^1.65 / 外环点击即转 / 动态随动锚点）
// - 升至第 8 阶神龙触发 5.5s 不可跳过化龙演出（dy.createOffscreenVideo），结束后展示「化龙」结算页
// - 所有 HUD、结算卡与按钮均在 Canvas 2D 内严格按 app.box 安全区绘制，无 DOM / 弹窗 / Toast

import {
  computeDetailLayout,
  drawGameOverOverlay,
  drawPlayHud,
  drawVictoryOverlay,
  insideRect,
} from '../dy-hud.js';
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
  let pressedBtn = null; // 'restart' | 'vic-restart' | 'vic-continue' | null
  let pressedPointerId = null;
  let pruneAccum = 0;

  function syncLayout() {
    if (!app || !app.box) return;
    layout = computeDetailLayout(app.box);
    joystick?.layout(app.box, app.designPerCss);
    app.renderer.setSafeTopCss(app.designToCssY(layout.hudRect.y + layout.hudRect.h + 10));
  }

  function clearPress() {
    pressedBtn = null;
    pressedPointerId = null;
    joystick?.reset();
    app?.session?.input?.clear();
  }

  function inBox(p) {
    const b = app?.box;
    return Boolean(b && p && p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom);
  }

  return {
    mount(hostApp) {
      app = hostApp;
      pressedBtn = null;
      pressedPointerId = null;
      pruneAccum = 0;

      joystick = new DyVirtualJoystick((vx, vy) => {
        app?.session?.input?.setJoystickVector(vx, vy);
      });

      app.session.enterDetailGameplay();
      syncLayout();
    },

    unmount() {
      clearPress();
      app?.session?.ceremony?.setPaused(true);
      joystick = null;
      layout = null;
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

      if (sim.mode === 'victory') {
        ceremony.update(dt);
        // Ceremony animates smoothly; once in 'result' phase keep lightweight redraws on pointer input
        return ceremony.phase !== 'result';
      }

      sim.step(dt, input.getVector());

      pruneAccum += dt;
      if (pruneAccum >= 2.0) {
        pruneAccum = 0;
        sprites.pruneUnusedStages(sim.player.stage, sim.creatures);
      }
      return true;
    },

    onPointer(type, p, e) {
      if (!app || !app.box) return;
      if (!layout) syncLayout();
      const { sim, audio, ceremony } = app.session;

      // 1. 化龙结局：5.5s 演出期间严格不可跳过；仅 phase === 'result' 后接受全新按下-抬起点击
      if (sim.mode === 'victory') {
        if (ceremony.phase !== 'result') {
          return;
        }
        if (type === 'pointerdown') {
          if (insideRect(p, layout.vicRestartBtn)) {
            pressedBtn = 'vic-restart';
            pressedPointerId = e.pointerId;
            app.invalidate();
          } else if (insideRect(p, layout.vicContinueBtn)) {
            pressedBtn = 'vic-continue';
            pressedPointerId = e.pointerId;
            app.invalidate();
          }
          return;
        }
        if (e.pointerId !== pressedPointerId) return;
        if (type === 'pointerup') {
          const action = pressedBtn;
          pressedBtn = null;
          pressedPointerId = null;
          if (action === 'vic-restart' && insideRect(p, layout.vicRestartBtn)) {
            app.vibrate();
            app.session.restartRun();
          } else if (action === 'vic-continue' && insideRect(p, layout.vicContinueBtn)) {
            app.vibrate();
            app.session.continueFreeRoam();
          }
          app.invalidate();
        } else if (type === 'pointercancel') {
          pressedBtn = null;
          pressedPointerId = null;
          app.invalidate();
        }
        return;
      }

      // 2. Game Over 结算：点击「重新开始」按钮开新局
      if (sim.mode === 'gameover') {
        if (type === 'pointerdown') {
          if (insideRect(p, layout.goRestartBtn)) {
            pressedBtn = 'restart';
            pressedPointerId = e.pointerId;
            app.invalidate();
          }
          return;
        }
        if (e.pointerId !== pressedPointerId) return;
        if (type === 'pointerup') {
          const hit = pressedBtn === 'restart' && insideRect(p, layout.goRestartBtn);
          pressedBtn = null;
          pressedPointerId = null;
          if (hit) {
            app.vibrate();
            app.session.restartRun();
          }
          app.invalidate();
        } else if (type === 'pointercancel') {
          pressedBtn = null;
          pressedPointerId = null;
          app.invalidate();
        }
        return;
      }

      // 3. 游玩态（playing / freeroam）：仅安全区内静音按钮 + 偏右下虚拟摇杆
      if (sim.mode === 'playing' || sim.mode === 'freeroam') {
        if (type === 'pointerdown') {
          audio.unlock();
          if (insideRect(p, layout.muteBtn)) {
            audio.toggleMute();
            app.vibrate();
            app.invalidate();
            return;
          }
          if (inBox(p) && joystick?.onPointerDown(p, e.pointerId)) {
            app.invalidate();
          }
          return;
        }
        if (type === 'pointermove') {
          joystick?.onPointerMove(p, e.pointerId);
          return;
        }
        if (type === 'pointerup' || type === 'pointercancel') {
          joystick?.onPointerEnd(e.pointerId);
        }
      }
    },

    render(ctx) {
      if (!app) return;
      const { sim, audio, ceremony } = app.session;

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
          pressedBtn:
            pressedBtn === 'vic-restart'
              ? 'restart'
              : pressedBtn === 'vic-continue'
                ? 'continue'
                : null,
        });
        return;
      }

      // 2. 无限深海世界与 8 阶生物渲染（复用网页版共享渲染管线，全画布铺满）
      app.renderer.render(sim);

      if (!app.box) return;
      if (!layout) syncLayout();
      app.applyDesignTransform(ctx);

      const hudState = sim.getHudState();

      // 3. 顶部安全区 HUD
      if (sim.mode === 'playing' || sim.mode === 'dying' || sim.mode === 'freeroam') {
        drawPlayHud(ctx, app.font, layout, hudState, audio.muted, app.session.hurtPulse);
      }

      // 4. 屏幕偏右下虚拟摇杆
      if (sim.mode === 'playing' || sim.mode === 'freeroam') {
        joystick?.render(ctx);
      }

      // 5. 三条命耗尽结算卡
      if (sim.mode === 'gameover') {
        drawGameOverOverlay(ctx, app.font, layout, hudState, pressedBtn === 'restart');
      }
    },
  };
}
