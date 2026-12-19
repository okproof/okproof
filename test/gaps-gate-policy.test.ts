// Gate policy switches: --require-base and --refuse-committed-ledgers turn warnings into failures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runGate } from '../src/gate-run.js';
import { finalize } from '../src/finalize.js';
import { gatePolicy } from '../src/gate-policy.js';

async function project(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'okp-gp-'));
  const dir = join(root, '.okproof');
  await mkdir(dir);
  await writeFile(join(dir, '142.md'), '## #142 Demo\n- [ ] First thing works\n');
  await finalize([{ title: 'a [okproof:142.1]', status: 'passed', assertions: 1 }], { dir, github: false });
  return dir;
}

async function quiet<T>(f: () => Promise<T>): Promise<{ value: T; err: string }> {
  const lines: string[] = [];
  const saved = { err: console.error, log: console.log };
  console.error = (...a: unknown[]) => void lines.push(a.join(' '));
  console.log = () => undefined;
  try {
    return { value: await f(), err: lines.join('\n') };
  } finally {
    console.error = saved.err;
    console.log = saved.log;
  }
}

test('gatePolicy reads the flags and the environment', () => {
  assert.deepEqual(gatePolicy({}, {}), { requireBase: false, refuseCommittedLedgers: false });
  assert.equal(gatePolicy({}, { OKPROOF_REQUIRE_BASE: '1' }).requireBase, true);
  assert.equal(gatePolicy({ refuseCommittedLedgers: true }, {}).refuseCommittedLedgers, true);
});

test('a committed ledger without --results is flagged untrusted, and refused under the policy flag', async () => {
  const dir = await project();
  try {
    const soft = await quiet(() => runGate([dir], {}));
    assert.equal(soft.value, 0);
    assert.match(soft.err, /UNTRUSTED ledger/);
    const hard = await quiet(() => runGate([dir, '--refuse-committed-ledgers'], {}));
    assert.equal(hard.value, 1);
    assert.match(hard.err, /untrusted .* refuses them/s);
  } finally {
    await rm(join(dir, '..'), { recursive: true, force: true });
  }
});

test('a gate run with criteria but no --base fails under --require-base', async () => {
  const dir = await project();
  try {
    const hard = await quiet(() => runGate([dir, '--require-base'], {}));
    assert.equal(hard.value, 1);
    assert.match(hard.err, /no --base/);
    const skipped = await quiet(() => runGate([dir, '--require-base', '--skip-criteria-check'], {}));
    assert.equal(skipped.value, 0);
  } finally {
    await rm(join(dir, '..'), { recursive: true, force: true });
  }
});
