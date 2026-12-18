import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DyAudio } from '../dy-audio.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeFakeDy() {
  const contexts = [];
  const dy = {
    createInnerAudioContext() {
      const ctx = {
        src: '',
        volume: 1,
        autoplay: false,
        loop: false,
        muted: false,
        plays: 0,
        pauses: 0,
        stops: 0,
        play() {
          this.plays += 1;
        },
        pause() {
          this.pauses += 1;
        },
        stop() {
          this.stops += 1;
        },
        seek() {},
      };
      contexts.push(ctx);
      return ctx;
    },
  };
  return { dy, contexts };
}

test('BGM asset exists in detail subpackage and is <= 1 MB', () => {
  const bgmPath = path.join(ROOT, 'detail/assets/audio/bgm.mp3');
  assert.ok(fs.existsSync(bgmPath), 'detail/assets/audio/bgm.mp3 must exist');
  const size = fs.statSync(bgmPath).size;
  assert.ok(size > 100_000 && size <= 1_048_576, `BGM size ${size} should be between 100KB and 1MB`);
});

test('DyAudio lazy-loads BGM only after gameplay starts, loops, and respects mute/pause/resume', () => {
  const prevDy = globalThis.dy;
  const { dy, contexts } = makeFakeDy();
  globalThis.dy = dy;
  try {
    const audio = new DyAudio();

    // Before gameplay start (Feed / Detail cover): no BGM context created, not playing.
    assert.equal(audio.getBgmState().created, false);
    assert.equal(audio.getBgmState().playing, false);
    assert.equal(contexts.length, 0);

    // Calling unlock() alone (e.g. Feed single-tap) must NOT start BGM.
    audio.unlock();
    assert.equal(audio.getBgmState().created, false);
    assert.equal(audio.getBgmState().playing, false);

    // Entering playing mode creates singleton BGM pointing at detail/assets/audio/bgm.mp3.
    audio.syncBgmForMode('playing');
    assert.equal(audio.getBgmState().created, true);
    assert.equal(audio.getBgmState().playing, true);
    assert.equal(audio.getBgmState().src, 'detail/assets/audio/bgm.mp3');
    const bgmCtx = contexts.find((c) => c.src === 'detail/assets/audio/bgm.mp3');
    assert.ok(bgmCtx, 'InnerAudioContext for BGM should be created');
    assert.equal(bgmCtx.loop, true);
    assert.equal(bgmCtx.autoplay, false);
    assert.equal(bgmCtx.volume, 0.38);
    assert.equal(bgmCtx.plays, 1);

    // Victory ducks BGM volume slightly and keeps playing.
    audio.syncBgmForMode('victory');
    assert.equal(bgmCtx.volume, 0.28);
    assert.equal(audio.getBgmState().playing, true);

    // Mute pauses BGM and SFX together.
    assert.equal(audio.toggleMute(), true);
    assert.equal(audio.getBgmState().playing, false);
    assert.equal(bgmCtx.muted, true);
    assert.ok(bgmCtx.pauses >= 1);

    // Unmute resumes BGM when desired.
    assert.equal(audio.toggleMute(), false);
    assert.equal(audio.getBgmState().playing, true);
    assert.equal(bgmCtx.muted, false);
    assert.equal(bgmCtx.plays, 3);

    // Background hide pauses BGM while preserving desired state.
    audio.pauseAll();
    assert.equal(audio.getBgmState().playing, false);
    assert.equal(audio.getBgmState().desired, true);
    audio.resumeBgm();
    assert.equal(audio.getBgmState().playing, true);

    // Gameover stops BGM cleanly.
    audio.syncBgmForMode('gameover');
    assert.equal(audio.getBgmState().playing, false);
    assert.equal(audio.getBgmState().desired, false);
    assert.ok(bgmCtx.stops >= 1);
  } finally {
    if (prevDy === undefined) delete globalThis.dy;
    else globalThis.dy = prevDy;
  }
});
