// migrate-ids must not write through a symbolic link planted in the proof folder or among the tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrateStableIds } from '../src/stable-ids.js';

test('migrate-ids refuses a proof file that is a symbolic link and leaves its target unchanged', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'okp-audit-mig-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const outside = join(root, 'outside.md');
  const original = '## #7 T\n- [ ] Plain criterion\n';
  await writeFile(outside, original);
  await mkdir(join(root, '.okproof'));
  try {
    await symlink(outside, join(root, '.okproof', '7.md'), 'file');
  } catch {
    t.diagnostic('symbolic links are not available here');
    return;
    return;
  }
  await assert.rejects(migrateStableIds({ dir: join(root, '.okproof'), root, tests: root }), /symbolic link/);
  assert.equal(await readFile(outside, 'utf8'), original);
});
