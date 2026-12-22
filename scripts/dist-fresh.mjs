// Fails when dist/ is older than src/, so `npm run check` and `npm run smoke` never run a stale build without saying so.
// Usage: node scripts/dist-fresh.mjs
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function newest(dir) {
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }
  return t;
}

const built = join('dist', 'src', 'cli.js');
if (!existsSync(built)) {
  console.error('dist/ is missing. Run `npm run build` first.');
  process.exit(1);
}
if (newest('src') > statSync(built).mtimeMs) {
  console.error('dist/ is older than src/. Run `npm run build` first.');
  process.exit(1);
}
