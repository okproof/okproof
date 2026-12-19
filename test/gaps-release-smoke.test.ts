import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('release.yml smoke-tests the stamped build after stamping and before attesting or publishing', () => {
  const text = readFileSync('.github/workflows/release.yml', 'utf8');
  const stamp = text.indexOf('node scripts/stamp-release.mjs');
  const smoke = text.indexOf('node scripts/pack-smoke.mjs');
  const attest = text.indexOf('actions/attest-build-provenance');
  const publish = text.indexOf('npm publish');
  assert.ok(stamp > 0 && smoke > stamp && attest > smoke && publish > smoke, 'order: stamp, smoke, attest, publish');
  assert.match(text.slice(smoke - 200, smoke), /RELEASE_SHA: \$\{\{ github\.sha \}\}/);
});

test('pack-smoke checks the stamped commit when RELEASE_SHA is set', () => {
  const text = readFileSync('scripts/pack-smoke.mjs', 'utf8');
  assert.match(text, /process\.env\.RELEASE_SHA/);
  assert.match(text, /init', '--workflow', '--yes'/);
});
