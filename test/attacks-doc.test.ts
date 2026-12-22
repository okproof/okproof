import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

test('every test file docs/attacks-blocked.md names exists', () => {
  const doc = readFileSync('docs/attacks-blocked.md', 'utf8');
  const named = [...doc.matchAll(/`(test\/[\w./-]+\.test\.ts)`/g)].map((m) => m[1]!);
  assert.ok(named.length > 10);
  for (const f of new Set(named)) assert.ok(existsSync(f), `${f} is named in docs/attacks-blocked.md but does not exist`);
});
