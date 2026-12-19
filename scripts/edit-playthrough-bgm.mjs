#!/usr/bin/env node
/**
 * 《神龙：吞噬进化》「不加速 1× 完整通关 + BGM（+游戏内音效）+ 轻度剪辑」合成脚本
 *
 * - 严格保持 1.00× 真实游玩速度（不变速、不抽帧加速、不加假镜头/字幕）
 * - 轻度剪辑：仅裁剪封面初始静帧、游玩期无任何进食/经验进展的空追/绕行片段、结算多余尾帧；
 *   内部剪辑点使用 0.16s 短交叉淡化（xfade），完整保留 1→8 阶全部进化、化龙延迟、化龙演出、结算页
 * - 音频：
 *   - BGM 使用仓库 `public/audio/bgm.mp3`，裁去首尾极短静音填充后用 0.12s 等功率交叉淡化无缝循环铺满全片
 *   - 封面开头静音 0.35s 后 0.80s 淡入，结尾 0.90s 淡出
 *   - 若 `events.json` 含旁路录制的 `sfx-raw.webm`，按完全一致的时间轴与 0.16s 交叉淡化同步混入
 *   - 经 alimiter 限制峰值 ≤ -1.5 dB（防削波爆音）
 * - 输出：
 *   - docs/playtest/playthrough-bgm.mp4 (1080×1920, 30fps, H.264 yuv420p, AAC 立体声, faststart, ≤45 MB)
 *   - docs/playtest/playthrough-bgm-small.mp4 (720×1280, 30fps, H.264 yuv420p, AAC 立体声, faststart, ≤15 MB)
 *   - docs/playtest/rt-*.png 关键帧截图 + rt-contact-sheet.png
 *   - docs/playtest/rt-segments-2026-12-19.json 剪辑对照表
 *
 * 用法：
 *   env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node scripts/edit-playthrough-bgm.mjs <rawDir>
 */
import { readFile, writeFile, mkdir, stat, open } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const PLAYTEST_DIR = resolve(ROOT, 'docs/playtest');
const BGM_PATH = resolve(ROOT, 'public/audio/bgm.mp3');
const RAW_DIR = resolve(process.argv[2] || join(PLAYTEST_DIR, 'raw-rt'));

const XFADE = Number(process.env.XFADE ?? 0.16); // 短交叉淡化（秒）
const BGM_TRIM_START = Number(process.env.BGM_TRIM_START ?? 0.026);
const BGM_TRIM_END = Number(process.env.BGM_TRIM_END ?? 45.14);
const BGM_LOOP_XFADE = Number(process.env.BGM_LOOP_XFADE ?? 0.12);
const BGM_SILENCE_HEAD = Number(process.env.BGM_SILENCE_HEAD ?? 0.35);
const BGM_FADE_IN = Number(process.env.BGM_FADE_IN ?? 0.8);
const BGM_FADE_OUT = Number(process.env.BGM_FADE_OUT ?? 0.9);
const BGM_GAIN = Number(process.env.BGM_GAIN ?? 0.78);
const SFX_GAIN = Number(process.env.SFX_GAIN ?? 1.55);

function ff(args, label = 'ffmpeg') {
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${label} failed: ffmpeg ${args.join(' ')}`);
}

function probeDuration(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const m = (r.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) throw new Error('Could not determine duration for ' + file + '\n' + (r.stderr || '').slice(0, 400));
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function probeVolume(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  const out = r.stderr || '';
  const mean = out.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const max = out.match(/max_volume:\s*([-\d.]+)\s*dB/);
  return {
    meanDb: mean ? Number(mean[1]) : null,
    maxDb: max ? Number(max[1]) : null,
  };
}

function probeInfo(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const text = r.stderr || '';
  const dur = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const br = text.match(/bitrate:\s*(\d+)\s*kb\/s/);
  const vline = text.split('\n').find((l) => l.includes('Video:')) || '';
  const aline = text.split('\n').find((l) => l.includes('Audio:')) || '';
  return {
    duration: dur ? +(Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3])).toFixed(3) : null,
    totalBitrateKbps: br ? Number(br[1]) : null,
    videoLine: vline.trim(),
    audioLine: aline.trim(),
  };
}

async function checkFaststart(file) {
  const fh = await open(file, 'r');
  try {
    const boxes = [];
    let pos = 0;
    const st = await fh.stat();
    const hdr = Buffer.alloc(16);
    while (pos < st.size) {
      const { bytesRead } = await fh.read(hdr, 0, 16, pos);
      if (bytesRead < 8) break;
      let size = hdr.readUInt32BE(0);
      const type = hdr.toString('ascii', 4, 8);
      if (size === 1) {
        size = Number(hdr.readBigUInt64BE(8));
      } else if (size === 0) {
        size = st.size - pos;
      }
      boxes.push({ type, offset: pos, size });
      if (type === 'mdat' || type === 'moov') {
        if (boxes.some((b) => b.type === 'moov') && boxes.some((b) => b.type === 'mdat')) break;
      }
      pos += size;
    }
    const moov = boxes.find((b) => b.type === 'moov');
    const mdat = boxes.find((b) => b.type === 'mdat');
    return {
      faststart: Boolean(moov && mdat && moov.offset < mdat.offset),
      moovOffset: moov?.offset ?? null,
      mdatOffset: mdat?.offset ?? null,
    };
  } finally {
    await fh.close();
  }
}

async function main() {
  const ev = JSON.parse(await readFile(join(RAW_DIR, 'events.json'), 'utf8'));
  const rawVideo = join(RAW_DIR, ev.rawVideoFile || 'session-raw.mp4');
  const videoDur = probeDuration(rawVideo);
  const rawSfx = ev.sfx?.file ? join(RAW_DIR, ev.sfx.file) : null;
  const hasSfx = Boolean(rawSfx && existsSync(rawSfx));
  const sfxOffset = Number(ev.sfx?.startVSec ?? 0);

  // 轻度剪辑方案：仅剪掉封面初始等待、无进食/经验进展的空追/绕行片段、结算多余尾帧（全程 1.00× 不加速）
  const cuts = [
    { start: 0.0, end: 0.5, reason: '封面初始静帧微裁（保留 2.19s 清晰可读封面至点击开始）' },
    { start: 15.4, end: 16.9, reason: '第3阶金鱼期空追（14.73–17.59s 无进食/XP进展，中段轻裁）' },
    { start: 18.3, end: 21.1, reason: '第3阶金鱼期绕行避敌（17.59–22.00s 最长无进展段，中段轻裁）' },
    { start: 30.8, end: 32.0, reason: '第4阶鲨鱼期空追（30.13–32.63s 无进食/XP进展，中段轻裁）' },
    { start: 48.65, end: 50.15, reason: '第6阶鲲期无目标游荡避敌（48.38–50.75s 含 wander+avoid）' },
    { start: 51.45, end: 52.95, reason: '第6阶鲲期绕行（50.75–53.55s 无进食/XP进展，中段轻裁）' },
    { start: 56.05, end: 57.55, reason: '第6阶鲲期绕行（55.34–58.23s 无进食/XP进展，中段轻裁）' },
    { start: 61.9, end: 63.7, reason: '第7阶鹏进化后空追（保留 60.35s 进化音效与横幅完整呼吸 1.55s 后轻裁）' },
    { start: 88.4, end: videoDur, reason: '结算页尾帧微裁（保留 2.50s 清晰可读结算停顿）' },
  ];

  // 从 cuts 推导 keeps
  const keeps = [];
  let cursor = 0;
  for (const c of cuts) {
    if (c.start > cursor + 0.05) {
      keeps.push({ start: +cursor.toFixed(3), end: +c.start.toFixed(3), dur: +(c.start - cursor).toFixed(3) });
    }
    cursor = c.end;
  }
  if (videoDur > cursor + 0.05) {
    keeps.push({ start: +cursor.toFixed(3), end: +videoDur.toFixed(3), dur: +(videoDur - cursor).toFixed(3) });
  }

  // 计算每段在剪辑后成片中的起始时间（考虑 XFADE 重叠）
  let outPos = 0;
  const keepMap = keeps.map((k, i) => {
    const outStart = i === 0 ? 0 : outPos - XFADE;
    const outEnd = outStart + k.dur;
    outPos = outEnd;
    return { index: i, ...k, outStart: +outStart.toFixed(3), outEnd: +outEnd.toFixed(3) };
  });
  const totalOutDur = +outPos.toFixed(3);
  const totalCutDur = +(cuts.reduce((s, c) => s + (c.end - c.start), 0)).toFixed(3);

  const rawToOut = (rv) => {
    for (const k of keepMap) {
      if (rv >= k.start && rv <= k.end) return +(k.outStart + (rv - k.start)).toFixed(3);
    }
    return null;
  };

  console.log(`Raw video duration: ${videoDur.toFixed(2)}s`);
  console.log(`Keep segments (${keeps.length}), XFADE=${XFADE}s:`);
  for (const k of keepMap) {
    console.log(`  keep[${k.index}] raw ${k.start.toFixed(2)}s→${k.end.toFixed(2)}s (${k.dur.toFixed(2)}s) => out ${k.outStart.toFixed(2)}s→${k.outEnd.toFixed(2)}s`);
  }
  console.log(`Removed: ${totalCutDur.toFixed(2)}s (+${((keeps.length - 1) * XFADE).toFixed(2)}s xfade overlap) => expected output ${totalOutDur.toFixed(2)}s (1.00× speed)`);

  // 1) 生成纯视频剪辑轨（1.00× 速度 + 0.16s xfade）
  const vFilters = [];
  for (let i = 0; i < keeps.length; i++) {
    const k = keeps[i];
    vFilters.push(
      `[0:v]trim=start=${k.start.toFixed(4)}:end=${k.end.toFixed(4)},setpts=PTS-STARTPTS,fps=30,scale=1080:1920:in_range=pc:out_range=tv:flags=lanczos,format=yuv420p,setsar=1[v${i}]`
    );
  }
  let prevV = 'v0';
  let cumDur = keeps[0].dur;
  for (let i = 1; i < keeps.length; i++) {
    const nextV = i === keeps.length - 1 ? 'outv' : `vx${i}`;
    const offset = Math.max(0, cumDur - XFADE);
    vFilters.push(`[${prevV}][v${i}]xfade=transition=fade:duration=${XFADE.toFixed(3)}:offset=${offset.toFixed(4)}[${nextV}]`);
    cumDur = offset + keeps[i].dur;
    prevV = nextV;
  }

  // 2) 生成无缝循环 BGM（先裁首尾填充并交叉淡化循环 2 遍，总长 ~90.1s，再按成片时长静音头 + 淡入 + 淡出）
  const tmpDir = RAW_DIR;
  const bgmLoopWav = join(tmpDir, 'bgm-seamless-loop.wav');
  const bgmBodyDur = BGM_TRIM_END - BGM_TRIM_START;
  const bgmFilter = [
    `[0:a]atrim=start=${BGM_TRIM_START.toFixed(4)}:end=${BGM_TRIM_END.toFixed(4)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[b1]`,
    `[0:a]atrim=start=${BGM_TRIM_START.toFixed(4)}:end=${BGM_TRIM_END.toFixed(4)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[b2]`,
    `[b1][b2]acrossfade=d=${BGM_LOOP_XFADE.toFixed(3)}:c1=qsin:c2=qsin[bloop]`,
  ].join(';');
  ff(['-i', BGM_PATH, '-filter_complex', bgmFilter, '-map', '[bloop]', '-c:a', 'pcm_s16le', bgmLoopWav], 'build-bgm-loop');

  const bgmSeamTime = +(bgmBodyDur - BGM_LOOP_XFADE).toFixed(3);
  const bgmFinalWav = join(tmpDir, 'bgm-final.wav');
  const bgmPlayDur = Math.max(1, totalOutDur - BGM_SILENCE_HEAD);
  const fadeOutStart = Math.max(0, totalOutDur - BGM_FADE_OUT);
  const bgmEnvFilter = [
    `[0:a]atrim=start=0:end=${bgmPlayDur.toFixed(4)},asetpts=PTS-STARTPTS`,
    `volume=${BGM_GAIN.toFixed(3)}`,
    `afade=t=in:st=0:d=${BGM_FADE_IN.toFixed(3)}:curve=qsin`,
    `adelay=${Math.round(BGM_SILENCE_HEAD * 1000)}:all=1`,
    `apad=whole_dur=${totalOutDur.toFixed(4)}`,
    `atrim=start=0:end=${totalOutDur.toFixed(4)}`,
    `afade=t=out:st=${fadeOutStart.toFixed(4)}:d=${BGM_FADE_OUT.toFixed(3)}:curve=qsin`,
    `aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[bgmout]`,
  ].join(',');
  ff(['-i', bgmLoopWav, '-filter_complex', bgmEnvFilter, '-map', '[bgmout]', '-c:a', 'pcm_s16le', bgmFinalWav], 'build-bgm-env');

  // 3) 生成与视频严格对齐的 SFX 轨（若存在）
  let masterAudioWav = bgmFinalWav;
  if (hasSfx) {
    const sfxPaddedWav = join(tmpDir, 'sfx-aligned.wav');
    const padMs = Math.max(0, Math.round(sfxOffset * 1000));
    ff(
      [
        '-i', rawSfx,
        '-af', `aresample=44100,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,adelay=${padMs}:all=1,apad=whole_dur=${(videoDur + 1).toFixed(4)},atrim=start=0:end=${videoDur.toFixed(4)}`,
        '-c:a', 'pcm_s16le',
        sfxPaddedWav,
      ],
      'align-sfx'
    );

    const sfxEditedWav = join(tmpDir, 'sfx-edited.wav');
    const sFilters = [];
    for (let i = 0; i < keeps.length; i++) {
      const k = keeps[i];
      sFilters.push(`[0:a]atrim=start=${k.start.toFixed(4)}:end=${k.end.toFixed(4)},asetpts=PTS-STARTPTS[s${i}]`);
    }
    let prevS = 's0';
    for (let i = 1; i < keeps.length; i++) {
      const nextS = i === keeps.length - 1 ? 'outsfx' : `sx${i}`;
      sFilters.push(`[${prevS}][s${i}]acrossfade=d=${XFADE.toFixed(3)}:c1=tri:c2=tri[${nextS}]`);
      prevS = nextS;
    }
    ff(['-i', sfxPaddedWav, '-filter_complex', sFilters.join(';'), '-map', '[outsfx]', '-c:a', 'pcm_s16le', sfxEditedWav], 'edit-sfx');

    // 混音 BGM + SFX + 限幅（峰值 ≤ -1.5 dB）
    masterAudioWav = join(tmpDir, 'master-audio.wav');
    const mixFilter = [
      `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[bgm]`,
      `[1:a]volume=${SFX_GAIN.toFixed(3)},afade=t=out:st=${fadeOutStart.toFixed(4)}:d=${BGM_FADE_OUT.toFixed(3)}:curve=qsin,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[sfx]`,
      `[bgm][sfx]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.84:level=disabled:attack=5:release=50[mixed]`,
    ].join(';');
    ff(['-i', bgmFinalWav, '-i', sfxEditedWav, '-filter_complex', mixFilter, '-map', '[mixed]', '-c:a', 'pcm_s16le', masterAudioWav], 'mix-audio');
  }

  // 4) 合成高清版 playthrough-bgm.mp4 (1080×1920, ≤ 45 MB)
  await mkdir(PLAYTEST_DIR, { recursive: true });
  const fullOut = join(PLAYTEST_DIR, 'playthrough-bgm.mp4');
  const crfFull = String(process.env.CRF_FULL || 24);
  ff(
    [
      '-i', rawVideo,
      '-i', masterAudioWav,
      '-filter_complex', vFilters.join(';'),
      '-map', '[outv]',
      '-map', '1:a',
      '-c:v', 'libx264',
      '-crf', crfFull,
      '-maxrate', '4200k',
      '-bufsize', '8400k',
      '-preset', 'medium',
      '-pix_fmt', 'yuv420p',
      '-color_range', 'tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-ar', '44100',
      '-ac', '2',
      '-shortest',
      '-movflags', '+faststart',
      fullOut,
    ],
    'encode-full'
  );

  // 5) 合成便携版 playthrough-bgm-small.mp4 (720×1280, ≤ 15 MB)
  const smallOut = join(PLAYTEST_DIR, 'playthrough-bgm-small.mp4');
  const crfSmall = String(process.env.CRF_SMALL || 28);
  ff(
    [
      '-i', fullOut,
      '-vf', 'scale=720:1280:in_range=tv:out_range=tv:flags=lanczos,format=yuv420p',
      '-c:v', 'libx264',
      '-crf', crfSmall,
      '-maxrate', '1300k',
      '-bufsize', '2600k',
      '-preset', 'medium',
      '-pix_fmt', 'yuv420p',
      '-color_range', 'tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-ar', '44100',
      '-ac', '2',
      '-movflags', '+faststart',
      smallOut,
    ],
    'encode-small'
  );

  const fullInfo = probeInfo(fullOut);
  const smallInfo = probeInfo(smallOut);
  const fullVol = probeVolume(fullOut);
  const smallVol = probeVolume(smallOut);
  const bgmVol = probeVolume(bgmFinalWav);
  const fullFast = await checkFaststart(fullOut);
  const smallFast = await checkFaststart(smallOut);
  const fullBytes = (await stat(fullOut)).size;
  const smallBytes = (await stat(smallOut)).size;

  console.log('\n=== OUTPUT VERIFICATION ===');
  console.log('Full:', { bytes: fullBytes, MB: +(fullBytes / 1024 / 1024).toFixed(2), ...fullInfo, ...fullVol, ...fullFast });
  console.log('Small:', { bytes: smallBytes, MB: +(smallBytes / 1024 / 1024).toFixed(2), ...smallInfo, ...smallVol, ...smallFast });
  console.log('BGM-only envelope:', bgmVol, `seam at out~${(BGM_SILENCE_HEAD + bgmSeamTime).toFixed(2)}s`);

  // 6) 从最终成片抽取关键帧截图 + contact sheet
  const findV = (type, pred = () => true) => ev.events.find((e) => e.type === type && pred(e))?.vSec ?? null;
  const tDelayOut = rawToOut(findV('dragon_delay_start') + 1.0);
  const tCeremonyOut = rawToOut(findV('victory_ceremony_start') + 2.4);
  const tStage3Out = rawToOut(findV('stage_up', (e) => e.stage === 3) + 1.5);
  const tStage5Out = rawToOut(findV('stage_up', (e) => e.stage === 5) + 3.0);
  const tSettleOut = +(fullInfo.duration - 0.8).toFixed(2);

  const extractAt = (t, filename) => {
    const out = join(PLAYTEST_DIR, filename);
    ff(['-ss', Math.max(0, t).toFixed(2), '-i', fullOut, '-frames:v', '1', '-update', '1', out], `shot-${filename}`);
    return { filename, timeSec: +t.toFixed(2) };
  };

  const shots = [
    extractAt(0.25, 'rt-1-cover.png'),
    extractAt(tStage3Out ?? 9, 'rt-2-early.png'),
    extractAt(tStage5Out ?? 33, 'rt-3-mid.png'),
    extractAt(tDelayOut ?? 64, 'rt-4-dragon-delay.png'),
    extractAt(tCeremonyOut ?? 69, 'rt-5-ceremony.png'),
    extractAt(tSettleOut, 'rt-6-settlement.png'),
  ];

  // contact sheet：每 3 秒 1 帧，5×5 共 25 帧（覆盖整条 74.8s 成片）
  const sheetOut = join(PLAYTEST_DIR, 'rt-contact-sheet.png');
  ff(
    [
      '-i', fullOut,
      '-vf',
      "fps=1/3,scale=270:480:flags=lanczos,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='%{eif\\:floor(t)\\:d}s':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.65,tile=5x5:margin=4:padding=4:color=0x0b1320",
      '-frames:v', '1',
      '-update', '1',
      sheetOut,
    ],
    'contact-sheet'
  );

  // 保存完整剪辑对照表与关键事件映射
  const stageMap = ev.events
    .filter((e) => e.type === 'stage_up')
    .map((e) => ({ stage: e.stage, name: e.name, eaten: e.eaten, rawVSec: e.vSec, outSec: rawToOut(e.vSec) }));

  const report = {
    recordedAt: ev.recordedAt,
    url: ev.url,
    speed: '1.00x (real-time, no speedup)',
    rawVideoDuration: +videoDur.toFixed(3),
    editedDuration: fullInfo.duration,
    totalCutSeconds: totalCutDur,
    xfadeSeconds: XFADE,
    xfadeCount: keeps.length - 1,
    hasSfx,
    sfxSource: hasSfx ? ev.sfx : null,
    audioMixing: {
      bgmSource: 'public/audio/bgm.mp3',
      bgmTrimStart: BGM_TRIM_START,
      bgmTrimEnd: BGM_TRIM_END,
      bgmLoopXfade: BGM_LOOP_XFADE,
      bgmLoopSeamOutSec: +(BGM_SILENCE_HEAD + bgmSeamTime).toFixed(3),
      bgmSilenceHead: BGM_SILENCE_HEAD,
      bgmFadeIn: BGM_FADE_IN,
      bgmFadeOut: BGM_FADE_OUT,
      bgmGain: BGM_GAIN,
      sfxGain: hasSfx ? SFX_GAIN : 0,
      limiter: 'alimiter=limit=0.84:level=disabled:attack=5:release=50',
      bgmOnlyVolume: bgmVol,
    },
    cuts,
    keeps: keepMap,
    milestones: {
      coverStartOutSec: 0,
      startClickOutSec: rawToOut(findV('start_click')),
      dragonDelayOutSec: rawToOut(findV('dragon_delay_start')),
      ceremonyStartOutSec: rawToOut(findV('victory_ceremony_start')),
      settlementStartOutSec: rawToOut(findV('victory_phase', (e) => e.phase === 'result')),
      stageUps: stageMap,
    },
    outputs: {
      full: { path: 'docs/playtest/playthrough-bgm.mp4', bytes: fullBytes, MB: +(fullBytes / 1024 / 1024).toFixed(2), ...fullInfo, ...fullVol, ...fullFast },
      small: { path: 'docs/playtest/playthrough-bgm-small.mp4', bytes: smallBytes, MB: +(smallBytes / 1024 / 1024).toFixed(2), ...smallInfo, ...smallVol, ...smallFast },
      shots,
      contactSheet: 'docs/playtest/rt-contact-sheet.png',
    },
  };

  const segOut = join(PLAYTEST_DIR, 'rt-segments-2026-12-19.json');
  await writeFile(segOut, JSON.stringify(report, null, 2));
  console.log('\nSaved segment report to', segOut);
  console.log('Milestones in edited video:', JSON.stringify(report.milestones, null, 2));
}

await main();
