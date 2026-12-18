#!/usr/bin/env node
/**
 * One-way byte-for-byte sync of shared game modules from the web version (`src/`)
 * into the Douyin interactive content directory (`douyin/shared/`), with SHA-256 manifest.
 *
 * Usage:
 *   node scripts/sync-shared-dy.mjs          # copy & write sha256 manifest
 *   node scripts/sync-shared-dy.mjs --check  # verify byte-for-byte identity
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FILES = [
  ['src/config/stages.js', 'douyin/shared/config/stages.js'],
  ['src/game/simulation.js', 'douyin/shared/game/simulation.js'],
  ['src/game/oceanBg.js', 'douyin/shared/game/oceanBg.js'],
  ['src/game/renderer.js', 'douyin/shared/game/renderer.js'],
  ['src/game/input.js', 'douyin/shared/game/input.js'],
];

const MANIFEST_PATH = path.join(ROOT, 'douyin/shared/sha256.json');
const checkOnly = process.argv.includes('--check');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

const manifest = {
  generatedBy: 'scripts/sync-shared-dy.mjs',
  files: {},
};

let mismatches = 0;

for (const [srcRel, dstRel] of FILES) {
  const srcAbs = path.join(ROOT, srcRel);
  const dstAbs = path.join(ROOT, dstRel);
  const srcBuf = fs.readFileSync(srcAbs);
  const srcHash = sha256(srcBuf);

  if (checkOnly) {
    if (!fs.existsSync(dstAbs)) {
      console.error(`MISSING: ${dstRel}`);
      mismatches++;
      continue;
    }
    const dstBuf = fs.readFileSync(dstAbs);
    const dstHash = sha256(dstBuf);
    if (srcHash !== dstHash) {
      console.error(`MISMATCH: ${srcRel} (${srcHash}) !== ${dstRel} (${dstHash})`);
      mismatches++;
    } else {
      console.log(`OK ${dstRel} (${srcHash.slice(0, 12)})`);
    }
  } else {
    fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
    fs.copyFileSync(srcAbs, dstAbs);
    manifest.files[dstRel] = {
      source: srcRel,
      bytes: srcBuf.length,
      sha256: srcHash,
    };
    console.log(`SYNC ${srcRel} -> ${dstRel} (${srcBuf.length}B, ${srcHash.slice(0, 12)})`);
  }
}

if (checkOnly) {
  if (mismatches > 0) {
    process.exit(1);
  }
  console.log('All shared modules match byte-for-byte.');
} else {
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${path.relative(ROOT, MANIFEST_PATH)}`);
}
