#!/usr/bin/env node
/**
 * Writes the small SVG files under src/assets/images into one JSON file, keyed by the path the app
 * requests, so the app loads them with one request instead of one each. Large illustrations stay
 * separate files. Run before every build and dev server start; the output is not committed, and without
 * it the app fetches each icon on its own.
 */
const fs = require('node:fs');
const path = require('node:path');

const IMAGES = path.join(__dirname, '..', 'src', 'assets', 'images');
const OUTPUT = path.join(IMAGES, 'svg.bundle.json');
const MAX_BYTES = 8 * 1024;

function collect(dir, bundle) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collect(full, bundle);
    } else if (entry.name.endsWith('.svg') && fs.statSync(full).size <= MAX_BYTES) {
      const relative = path.relative(IMAGES, full).split(path.sep).join('/');
      bundle[`/assets/images/${relative}`] = fs.readFileSync(full, 'utf8');
    }
  }
  return bundle;
}

function build() {
  if (!fs.existsSync(IMAGES)) return;
  const bundle = collect(IMAGES, {});
  const json = JSON.stringify(Object.fromEntries(Object.entries(bundle).sort()));
  if (fs.existsSync(OUTPUT) && fs.readFileSync(OUTPUT, 'utf8') === json) return;
  fs.writeFileSync(OUTPUT, json);
}

module.exports = { build, OUTPUT, MAX_BYTES };
if (require.main === module) build();
