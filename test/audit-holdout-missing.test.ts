// A proof folder without holdout.lock.json must not crash the gate (holdout is opt-in).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { holdoutProblemsFor } from '../src/holdout.js';

test('a missing lock file means no holdout, unless a holdout file is named', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-audit-hold-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.deepEqual(await holdoutProblemsFor(dir, [], {}), []);
  assert.equal((await holdoutProblemsFor(dir, [], { OKPROOF_HOLDOUT_FILE: 'x' })).length, 1);
});
