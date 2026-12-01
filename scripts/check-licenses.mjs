// Two gates in one, from the owner's rule that everything in this game must be
// open source and free (glasshold's pattern, adopted wholesale):
//
//   1. Every installed dependency carries a recognised free/open-source license.
//   2. The game ships ZERO asset files (design doc §9) — every visual is Canvas
//      drawing, every sound synthesized, all 20 songs generated from seed data.
//
//   node scripts/check-licenses.mjs
//
// Run from games/tunetap/. Checks dist/ too when it exists.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const FREE = [
  /^MIT\b/i,
  /^ISC\b/i,
  /^BSD-\d/i,
  /^Apache-2\.0/i,
  /^MPL-2\.0/i,
  /^CC0-1\.0/i,
  /^Unlicense$/i,
  /^0BSD$/i,
  /^Zlib$/i,
  /^Python-2\.0/i,
  /^BlueOak-1\.0\.0/i,
];

const ASSET_EXTENSIONS = new Set([
  '.glb', '.gltf', '.fbx', '.obj', '.dae', '.blend', '.stl', '.ply', '.3ds',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.tga', '.ktx', '.ktx2',
  '.basis', '.dds', '.hdr', '.exr', '.tif', '.tiff',
  '.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac', '.opus', '.mid', '.midi',
  '.ttf', '.otf', '.woff', '.woff2', '.eot',
  '.mp4', '.webm', '.mov',
]);

const FLAGGED_EXTENSIONS = new Set(['.svg']);

const failures = [];
const warnings = [];

function walk(dir, onFile) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      walk(full, onFile);
    } else if (entry.isFile()) {
      onFile(full);
    }
  }
}

function licenseOf(pkg) {
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license && typeof pkg.license === 'object' && pkg.license.type) return pkg.license.type;
  if (Array.isArray(pkg.licenses) && pkg.licenses.length) {
    return pkg.licenses.map((l) => (typeof l === 'string' ? l : l.type)).join(' OR ');
  }
  return null;
}

const tally = new Map();
let checked = 0;

if (!existsSync('node_modules')) {
  failures.push('node_modules/ missing — run `npm install` before the license check');
} else {
  const roots = [];
  for (const name of readdirSync('node_modules')) {
    if (name.startsWith('.')) continue;
    if (name.startsWith('@')) {
      for (const scoped of readdirSync(join('node_modules', name))) {
        roots.push(join(name, scoped));
      }
    } else {
      roots.push(name);
    }
  }

  for (const rel of roots) {
    const manifest = join('node_modules', rel, 'package.json');
    if (!existsSync(manifest)) continue;
    let pkg;
    try {
      pkg = JSON.parse(readFileSync(manifest, 'utf8'));
    } catch {
      failures.push(`${rel}: package.json is unreadable, license cannot be verified`);
      continue;
    }
    checked++;
    const license = licenseOf(pkg);
    tally.set(license ?? 'UNKNOWN', (tally.get(license ?? 'UNKNOWN') ?? 0) + 1);
    if (!license) {
      failures.push(`${rel}: no license field`);
    } else if (!FREE.some((re) => re.test(license))) {
      failures.push(`${rel}: license "${license}" is not a recognised free/open-source license`);
    }
  }
}

for (const dir of ['src', 'public', 'dist']) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
  walk(dir, (file) => {
    const ext = extname(file).toLowerCase();
    if (ASSET_EXTENSIONS.has(ext)) {
      failures.push(`${file}: asset file — this game ships zero asset files (design doc §9)`);
    } else if (FLAGGED_EXTENSIONS.has(ext)) {
      warnings.push(`${file}: asset-shaped file; inline it or justify it in SOURCE.txt`);
    }
  });
}

const summary = [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([l, n]) => `${l} ×${n}`);
console.log(`licenses: ${checked} packages — ${summary.join(', ')}`);
for (const w of warnings) console.warn(`WARNING: ${w}`);

if (failures.length) {
  console.error(`\nFAIL (${failures.length}):`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('OK: every dependency is free/open-source, and no asset files ship');