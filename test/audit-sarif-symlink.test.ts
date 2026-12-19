// gate --sarif must not write through a symbolic link committed at the output path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));

test('gate --sarif refuses an output path that is a symbolic link', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-audit-sarif-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, '.okproof'));
  await writeFile(join(dir, '.okproof', '1.md'), '## #1 T\n- [ ] A thing works\n');
  await writeFile(join(dir, 'r.xml'), '<testsuite><testcase name="works [1.1]"/></testsuite>');
  const outside = join(dir, 'outside.txt');
  await writeFile(outside, 'keep');
  try {
    await symlink(outside, join(dir, 'out.sarif'), 'file');
  } catch {
    t.diagnostic('symbolic links are not available here');
    return;
    return;
  }
  const r = spawnSync(process.execPath, [cli, 'gate', '--results', 'r.xml', '--sarif', 'out.sarif', '.okproof'], { cwd: dir, encoding: 'utf8' });
  assert.match(r.stderr, /symbolic link/);
  assert.equal(await readFile(outside, 'utf8'), 'keep');
});
