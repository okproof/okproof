// Guardrails for the module structure. The public API is a promise to users (RELEASING.md, deprecation policy), so a change
// to the root export list must be deliberate. Import cycles make modules hard to load, test and split; no new one may appear.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import * as root from '../src/index.js';

const SNAPSHOT = 'test/fixtures/public-api.txt';

test('the root export list matches test/fixtures/public-api.txt (set OKPROOF_UPDATE_API=1 to accept a deliberate change)', () => {
  const now = Object.keys(root).sort().join('\n') + '\n';
  if (process.env.OKPROOF_UPDATE_API === '1') writeFileSync(SNAPSHOT, now);
  const want = readFileSync(SNAPSHOT, 'utf8').replace(/\r\n/g, '\n');
  const added = now.split('\n').filter((n) => n && !want.split('\n').includes(n));
  const removed = want.split('\n').filter((n) => n && !now.split('\n').includes(n));
  assert.deepEqual({ added, removed }, { added: [], removed: [] }, 'a removed export is a breaking change (changelog: breaking); an added one is public from now on');
});

function sources(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) sources(p, out);
    else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

/** Two-module cycles that existed when this check was added. Remove an entry once it is broken; never add one. */
const KNOWN_CYCLES = new Set(['src/results-meta.ts <-> src/results-stream.ts', 'src/verify/probes.ts <-> src/verify/run.ts']);

test('no new import cycle between two modules', () => {
  const files = sources('src');
  const rel = (p: string) => relative('.', p).split(sep).join('/');
  const edges = new Map<string, Set<string>>();
  for (const f of files) {
    const deps = new Set<string>();
    // Value imports only: `import type` is erased at build time and cannot form a runtime cycle.
    for (const m of readFileSync(f, 'utf8').matchAll(/^import\s+(?!type\b)[^;]*?from\s+'(\.{1,2}\/[^']+)\.js'/gm)) deps.add(rel(resolve(dirname(f), m[1]! + '.ts')));
    edges.set(rel(f), deps);
  }
  const found: string[] = [];
  for (const [a, deps] of edges) for (const b of deps) if (a < b && edges.get(b)?.has(a)) found.push(`${a} <-> ${b}`);
  const fresh = found.filter((c) => !KNOWN_CYCLES.has(c));
  assert.deepEqual(fresh, [], 'a new import cycle: move the shared part into a module both can import');
  const gone = [...KNOWN_CYCLES].filter((c) => !found.includes(c));
  assert.deepEqual(gone, [], 'this cycle is gone: remove it from KNOWN_CYCLES so it cannot come back');
});
