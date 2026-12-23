import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('agent demo: skipped and assertionless tests do not prove the criteria', () => {
  const r = spawnSync(process.execPath, ['examples/agent-demo/run.mjs'], { encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /7\.sends-email is UNPROVEN \(no assertions\)/);
  assert.match(r.stdout, /7\.expires is blocked: a tagged test was skipped/);
  assert.match(r.stdout, /7\.rejects-unknown is UNPROVEN \(no assertions\)/);
});
