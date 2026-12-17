import { GameEngine } from './game/engine.js';
import { HudController } from './ui/hud.js';

const canvas = document.getElementById('game-canvas');
const hud = new HudController();
const engine = new GameEngine(canvas, hud);

engine.init().catch((err) => {
  console.error('[BigFish] Failed to initialize engine:', err);
});
