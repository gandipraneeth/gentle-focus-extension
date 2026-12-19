#!/usr/bin/env node
/**
 * Gentle Focus — store packaging.
 *
 * Runs the test suite, validates the manifest and icons, then builds
 * store/gentle-focus-<version>.zip from a strict allowlist of runtime
 * files. Fails loudly on any problem so a stale or malformed package
 * can never be produced by accident. No dependencies: the zip is
 * written with node:zlib only, with a fixed timestamp so identical
 * inputs produce identical bytes.
 *
 * Usage: node scripts/package.mjs
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIN_VERSION = '1.0.0'; // last submitted version; updates must exceed it

// Runtime files only. Tests, store assets, screenshots, docs, and the
// README banner never ship in the package.
const ALLOWLIST = [
  'manifest.json',
  'background.js',
  'content.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'privacy.html',
  'lib/time.js',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
];

function fail(message) {
  console.error('package: ' + message);
  process.exit(1);
}

function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function pngSize(buffer) {
  const signature = '89504e470d0a1a0a';
  if (buffer.length < 24 || buffer.subarray(0, 8).toString('hex') !== signature) {
    return null;
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

// --- CRC32 (zip) -----------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// --- Minimal deterministic zip writer (deflate) ----------------------------
function buildZip(entries) {
  // Fixed DOS timestamp (2026-01-01 00:00:00) for reproducible bytes.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, compressed);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4); // version made by
    header.writeUInt16LE(20, 6); // version needed
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(8, 10);
    header.writeUInt16LE(dosTime, 12);
    header.writeUInt16LE(dosDate, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(compressed.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(nameBuf.length, 28);
    header.writeUInt32LE(offset, 42);
    central.push(header, nameBuf);

    offset += local.length + nameBuf.length + compressed.length;
  }

  const centralSize = central.reduce((sum, buf) => sum + buf.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...chunks, ...central, end]);
}

/** Read one entry back out of a zip buffer (for manifest verification). */
function readZipEntry(zip, wanted) {
  let pos = 0;
  while (pos + 30 <= zip.length && zip.readUInt32LE(pos) === 0x04034b50) {
    const method = zip.readUInt16LE(pos + 8);
    const compressedSize = zip.readUInt32LE(pos + 18);
    const nameLength = zip.readUInt16LE(pos + 26);
    const extraLength = zip.readUInt16LE(pos + 28);
    const name = zip.subarray(pos + 30, pos + 30 + nameLength).toString('utf8');
    const dataStart = pos + 30 + nameLength + extraLength;
    const compressed = zip.subarray(dataStart, dataStart + compressedSize);
    if (name === wanted) {
      return method === 8 ? zlib.inflateRawSync(compressed) : Buffer.from(compressed);
    }
    pos = dataStart + compressedSize;
  }
  return null;
}

// --- 1. Tests ---------------------------------------------------------------
console.log('package: running tests…');
const tests = spawnSync(process.execPath, ['--test'], { cwd: ROOT, stdio: 'inherit' });
if (tests.status !== 0) fail('test suite failed; not packaging.');

// --- 2. Manifest validation --------------------------------------------------
const manifestPath = path.join(ROOT, 'manifest.json');
const manifestBytes = fs.readFileSync(manifestPath);
let manifest;
try {
  manifest = JSON.parse(manifestBytes.toString('utf8'));
} catch (e) {
  fail('manifest.json is not valid JSON: ' + e.message);
}
if (manifest.manifest_version !== 3) fail('manifest_version must be 3.');
if (!manifest.version || compareVersions(manifest.version, MIN_VERSION) <= 0) {
  fail(`manifest version ${manifest.version} must be greater than last submitted ${MIN_VERSION}.`);
}
if (!manifest.background || !manifest.background.service_worker) {
  fail('background.service_worker is missing (Chromium MV3 requires it).');
}
if (!Array.isArray(manifest.background.scripts) || !manifest.background.scripts.length) {
  fail('background.scripts is missing (Firefox dual-key setup requires it).');
}

const referenced = new Set([
  manifest.background.service_worker,
  ...manifest.background.scripts,
  manifest.action && manifest.action.default_popup
]);
for (const script of manifest.content_scripts || []) {
  for (const file of script.js || []) referenced.add(file);
}
for (const file of referenced) {
  if (file && !fs.existsSync(path.join(ROOT, file))) {
    fail('manifest references missing file: ' + file);
  }
}

for (const size of [16, 48, 128]) {
  const iconPath = manifest.icons && manifest.icons[String(size)];
  if (!iconPath) fail(`manifest icons missing ${size}px entry.`);
  const full = path.join(ROOT, iconPath);
  if (!fs.existsSync(full)) fail('icon file missing: ' + iconPath);
  const dims = pngSize(fs.readFileSync(full));
  if (!dims || dims.width !== size || dims.height !== size) {
    fail(`${iconPath} must be a ${size}x${size} PNG (got ${dims ? dims.width + 'x' + dims.height : 'not a PNG'}).`);
  }
}

// --- 3. Build the zip from the allowlist ------------------------------------
const entries = ALLOWLIST.map((name) => {
  const full = path.join(ROOT, name);
  if (!fs.existsSync(full)) fail('allowlisted file missing: ' + name);
  return { name, data: fs.readFileSync(full) };
});

// Public copy must credit Praneeth Gandi only; guard against stray
// third-party tooling mentions sneaking into shipped text files.
for (const { name, data } of entries) {
  if (/\.(js|html|css|json)$/.test(name) && /\b(Muse|ChatGPT|OpenAI)\b/i.test(data.toString('utf8'))) {
    fail(name + ' contains a forbidden third-party mention.');
  }
}

const zip = buildZip(entries);
const outPath = path.join(ROOT, 'store', `gentle-focus-${manifest.version}.zip`);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, zip);

// --- 4. Verify the packaged manifest is byte-identical ----------------------
const packagedManifest = readZipEntry(zip, 'manifest.json');
if (!packagedManifest || !packagedManifest.equals(manifestBytes)) {
  fail('packaged manifest.json differs from the repository manifest.json.');
}

const sha256 = createHash('sha256').update(zip).digest('hex');
console.log('package: wrote ' + path.relative(ROOT, outPath));
console.log('package: version ' + manifest.version + ', ' + entries.length + ' files:');
for (const { name, data } of entries) {
  console.log('  ' + name + ' (' + data.length + ' bytes)');
}
console.log('package: SHA-256 ' + sha256);
console.log('package: packaged manifest verified byte-identical to manifest.json.');
