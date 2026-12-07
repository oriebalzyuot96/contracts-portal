// Pages serves the app under /<repo>/, but the copied editors request files at absolute /assets/
// paths. Rewrites those paths in the built files and adds the SPA fallback page.
// Usage: node scripts/rebase-assets.mjs <dist browser folder> <base path, e.g. /contracts-portal/>
import fs from 'node:fs';
import path from 'node:path';

const [dir, base] = process.argv.slice(2);
const prefix = base.replace(/\/$/, '');
let changed = 0;
for (const name of fs.readdirSync(dir)) {
  if (!/\.(js|css|html)$/.test(name)) continue;
  const file = path.join(dir, name);
  const text = fs.readFileSync(file, 'utf8');
  const next = text.replace(/(["'`(])\/assets\//g, `$1${prefix}/assets/`);
  if (next !== text) {
    fs.writeFileSync(file, next);
    changed++;
  }
}
fs.copyFileSync(path.join(dir, 'index.html'), path.join(dir, '404.html'));
console.log(`rebased ${changed} files under ${prefix}`);
