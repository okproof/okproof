import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gitBlobs } from '../src/git-util.js';

function git(cwd: string, ...args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}

test('gitBlobs reads many blobs in one call: text, non-ASCII paths, empty files, missing and oversize ones', async () => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-blobs-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  await writeFile(join(root, 'a.md'), '## #1 A\n- [ ] one\n');
  await writeFile(join(root, 'café.md'), 'café\n');
  await writeFile(join(root, 'empty.md'), '');
  await writeFile(join(root, 'big.md'), 'x'.repeat(100));
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  const got = gitBlobs(root, ['HEAD:a.md', 'HEAD:café.md', 'HEAD:empty.md', 'HEAD:missing.md', 'HEAD:big.md'], 50);
  assert.equal(got.get('HEAD:a.md'), '## #1 A\n- [ ] one\n');
  assert.equal(got.get('HEAD:café.md'), 'café\n');
  assert.equal(got.get('HEAD:empty.md'), '');
  assert.equal(got.get('HEAD:missing.md'), undefined);
  assert.equal(got.get('HEAD:big.md'), undefined);
  assert.equal(got.size, 5);
});
