import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJUnit } from '../src/junit.js';

test('L-5: a line break encoded in a test title cannot start a workflow command line', () => {
  const [t] = parseJUnit('<testsuite><testcase name="[okproof:9.1] x&#10;::error::INJECTED" classname="c"/></testsuite>');
  assert.ok(t);
  assert.doesNotMatch(t.title, /[\r\n]/);
});

import { mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeMatrixHtml } from '../src/matrix.js';

test('L-2: --html output through a planted symlink is refused and the target is untouched', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-l2-'));
  const target = join(dir, 'victim.txt');
  await writeFile(target, 'keep');
  try {
    await symlink(target, join(dir, 'm.html'), 'file');
  } catch {
    t.diagnostic('symlinks not permitted here');
    return;
    return;
  }
  await assert.rejects(writeMatrixHtml(join(dir, 'm.html'), { schemaVersion: 1, ok: true, summary: { criteria: 0, met: 0, unmet: 0, byVerdict: {} }, issues: [], warnings: [], notes: [], problems: [] } as never), /symbolic link/);
  assert.equal(await readFile(target, 'utf8'), 'keep');
});
