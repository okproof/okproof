import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOLDOUT_ENV, HOLDOUT_LOCK, commitHoldout, holdoutProblems, holdoutProblemsFor, parseHoldoutLock, renderHoldoutLock } from '../src/holdout.js';
import type { TestOutcome } from '../src/ledger.js';

const HOLD = '## #9 Hidden\n- [ ] Secret rule alpha holds\n- [ ] Secret rule beta holds\n';
const pass = (n: number): TestOutcome => ({ title: `t${n} [okproof:9.${n}]`, status: 'passed', assertions: 2 });

test('commitHoldout records the hash and the count', () => {
  const lock = commitHoldout(HOLD);
  assert.equal(lock.count, 2);
  assert.match(lock.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(parseHoldoutLock(renderHoldoutLock(lock)), lock);
  assert.throws(() => commitHoldout('## #9 Empty\n'), /no ".*" criteria|no criteria/);
  assert.throws(() => parseHoldoutLock('{"schemaVersion":1}'), /malformed/);
});

test('a matching file with passing outcomes has no problems', () => {
  assert.deepEqual(holdoutProblems(commitHoldout(HOLD), HOLD, [pass(1), pass(2)]), []);
});

test('a failing holdout criterion is named by position and hash, never by text', () => {
  const out = holdoutProblems(commitHoldout(HOLD), HOLD, [pass(1), { title: 'x [okproof:9.2]', status: 'failed' }]);
  assert.equal(out.length, 1);
  assert.match(out[0]!, /holdout criterion 2 \([0-9a-f]{8}\) is failed/);
  assert.ok(!out.join('\n').includes('beta'));
  const untested = holdoutProblems(commitHoldout(HOLD), HOLD, [pass(1)]);
  assert.match(untested[0]!, /is untested/);
});

test('an edited holdout file, or a missing one, fails closed', () => {
  const lock = commitHoldout(HOLD);
  assert.match(holdoutProblems(lock, HOLD.replace('beta', 'gamma'), [pass(1), pass(2)])[0]!, /does not match the commitment/);
  assert.match(holdoutProblems(lock, undefined, [pass(1), pass(2)])[0]!, /was not provided/);
  assert.match(holdoutProblems(lock, HOLD, undefined)[0]!, /need test results/);
});

test('holdoutProblemsFor: no lock and no file is a no-op; a file without a lock is refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-holdout-'));
  assert.deepEqual(await holdoutProblemsFor(dir, [], {}), []);
  const file = join(dir, 'hidden.md');
  await writeFile(file, HOLD);
  assert.match((await holdoutProblemsFor(dir, [], { [HOLDOUT_ENV]: file }))[0]!, /lock is missing|missing from/);
});

test('holdoutProblemsFor reads the lock and the file named by the environment', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-holdout-'));
  const file = join(dir, 'hidden.md');
  await writeFile(file, HOLD);
  await writeFile(join(dir, HOLDOUT_LOCK), renderHoldoutLock(commitHoldout(HOLD)));
  assert.deepEqual(await holdoutProblemsFor(dir, [pass(1), pass(2)], { [HOLDOUT_ENV]: file }), []);
  assert.match((await holdoutProblemsFor(dir, [pass(1), pass(2)], {}))[0]!, /was not provided/);
  assert.match((await holdoutProblemsFor(dir, [pass(1), pass(2)], { [HOLDOUT_ENV]: join(dir, 'nope.md') }))[0]!, /was not provided/);
});
