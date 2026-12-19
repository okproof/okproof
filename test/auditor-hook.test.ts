import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseAuditAdvice, readAuditAdvice } from '../src/auditor-hook.js';

test('advice of the right shape is kept, the rest is dropped, and it never throws', () => {
  const text = JSON.stringify({ schemaVersion: 1, issue: '7', advice: [{ criterionId: '7.1', stance: 'doubtful', reason: 'x\u0007y' }, { criterionId: '7.2', stance: 'met', reason: 'no' }, 5] });
  assert.deepEqual(parseAuditAdvice(text), [{ criterionId: '7.1', stance: 'doubtful', reason: 'x y' }]);
  assert.deepEqual(parseAuditAdvice('not json'), []);
  assert.deepEqual(parseAuditAdvice('{}'), []);
});

test('readAuditAdvice reads audit-<issue>.json and is empty without it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-audit-'));
  assert.deepEqual(await readAuditAdvice(dir, '7'), []);
  await writeFile(join(dir, 'audit-7.json'), JSON.stringify({ advice: [{ criterionId: '7.1', stance: 'agrees', reason: 'ok' }] }));
  assert.equal((await readAuditAdvice(dir, '7'))[0]!.stance, 'agrees');
  assert.deepEqual(await readAuditAdvice(dir, '../x'), []);
});
