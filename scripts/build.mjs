#!/usr/bin/env node
/**
 * Zero-dependency build & asset validator for Venrin.
 * - Copies all static PWA files into dist/
 * - Stamps a deterministic build cache hash into dist/sw.js
 * - Validates manifest.json and verifies all precached assets exist with non-zero bytes
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const COPY_ITEMS = [
  '.nojekyll',
  'favicon.ico',
  'index.html',
  'manifest.json',
  'sw.js',
  'css',
  'js',
  'icons',
];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function hashFiles(dir) {
  const hash = crypto.createHash('sha256');
  const walk = (current) => {
    for (const entry of fs.readdirSync(current).sort()) {
      const full = path.join(current, entry);
      if (path.basename(full) === 'sw.js') continue;
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        walk(full);
      } else {
        hash.update(path.relative(dir, full));
        hash.update(fs.readFileSync(full));
      }
    }
  };
  walk(dir);
  return hash.digest('hex').slice(0, 10);
}

function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  for (const item of COPY_ITEMS) {
    const src = path.join(ROOT, item);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required source asset: ${item}`);
    }
    copyRecursive(src, path.join(DIST, item));
  }

  // Stamp cache version in dist/sw.js based on content hash
  const buildHash = hashFiles(DIST);
  const swPath = path.join(DIST, 'sw.js');
  const swSource = fs.readFileSync(swPath, 'utf8');
  const stampedSw = swSource.replace(
    /const CACHE_VERSION = '[^']+';/,
    `const CACHE_VERSION = 'venrin-${buildHash}';`
  );
  fs.writeFileSync(swPath, stampedSw, 'utf8');
  fs.writeFileSync(path.join(ROOT, 'sw.js'), stampedSw, 'utf8');

  // Validate manifest.json
  const manifestPath = path.join(DIST, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const icon of manifest.icons || []) {
    const iconFile = path.join(DIST, icon.src.replace(/^\.\//, '').replace(/\?.*$/, ''));
    if (!fs.existsSync(iconFile) || fs.statSync(iconFile).size === 0) {
      throw new Error(`Manifest icon missing or empty: ${icon.src}`);
    }
  }

  // Validate all APP_SHELL_ASSETS declared in sw.js
  const assetsMatch = stampedSw.match(/const APP_SHELL_ASSETS = \[([\s\S]*?)\];/);
  if (!assetsMatch) {
    throw new Error('Could not find APP_SHELL_ASSETS in sw.js');
  }
  const declaredAssets = Array.from(assetsMatch[1].matchAll(/'([^']+)'/g)).map((m) => m[1]);
  for (const asset of declaredAssets) {
    if (asset === './') continue;
    const target = path.join(DIST, asset.replace(/^\.\//, '').replace(/\?.*$/, ''));
    if (!fs.existsSync(target) || fs.statSync(target).size === 0) {
      throw new Error(`Service Worker precache asset missing or empty: ${asset}`);
    }
  }

  console.log(`Build succeeded -> dist/ (cache hash: venrin-${buildHash}, ${declaredAssets.length} precached entries verified)`);
}

main();
