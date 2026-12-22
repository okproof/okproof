import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

test('docs/README.md links every page in docs/, and every link resolves', () => {
  const index = readFileSync('docs/README.md', 'utf8');
  const links = [...index.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]!);
  for (const l of links) assert.ok(existsSync(join('docs', l)), `docs/README.md links ${l}, which does not exist`);
  const pages = readdirSync('docs').filter((f) => f.endsWith('.md') && f !== 'README.md');
  const missing = pages.filter((p) => !links.includes(p));
  assert.deepEqual(missing, [], 'add these pages to docs/README.md');
});
