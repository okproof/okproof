import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareCoverage, parseLcov, ranges } from '../src/coverage-diff.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));

test('parseLcov: relative and absolute SF paths, highest hit count per line', () => {
  const root = join(tmpdir(), 'repo');
  const cov = parseLcov(`SF:src/a.ts\nDA:1,0\nDA:2,3\nDA:2,0\nend_of_record\nSF:${join(root, 'src', 'b.ts')}\nDA:5,1\nend_of_record\n`, root);
  assert.deepEqual([...cov.get('src/a.ts')!], [[1, 0], [2, 3]]);
  assert.deepEqual([...cov.get('src/b.ts')!], [[5, 1]]);
});

test('compareCoverage: non-executable changed lines are ignored; a file never loaded counts in full', () => {
  const cov = new Map([['src/a.ts', new Map([[1, 0], [2, 4], [3, 0]])]]);
  const r = compareCoverage(new Map([['src/a.ts', [1, 2, 3, 10]], ['src/new.ts', [1, 2]]]), cov);
  assert.equal(r.changed, 5);
  assert.equal(r.covered, 1);
  assert.deepEqual(r.files, [
    { file: 'src/a.ts', lines: [1, 3], changed: 3, notLoaded: false },
    { file: 'src/new.ts', lines: [1, 2], changed: 2, notLoaded: true },
  ]);
  assert.equal(ranges([1, 2, 3, 7, 9, 10]), '1-3, 7, 9-10');
});

function git(cwd: string, ...args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}

test('okproof coverage-diff: fails when a changed line did not run, passes with --min below the share that ran', async () => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-cov-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src', 'playlist.js'), 'export const play = () => true;\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  git(root, 'checkout', '-q', '-b', 'pr');
  await writeFile(join(root, 'src', 'playlist.js'), 'export const play = () => true;\nexport const skip = () => true;\nexport const extra = () => false;\n');
  await writeFile(join(root, 'README.md'), 'docs are not source\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'change');
  await writeFile(join(root, 'lcov.info'), 'SF:src/playlist.js\nDA:1,1\nDA:2,1\nDA:3,0\nend_of_record\n');
  const run = (...a: string[]) => spawnSync(process.execPath, [cli, 'coverage-diff', '--base', 'main', '--lcov', 'lcov.info', ...a], { cwd: root, encoding: 'utf8' });
  const fail = run();
  assert.equal(fail.status, 1, fail.stdout + fail.stderr);
  assert.match(fail.stdout, /1 of 2 changed executable lines ran/);
  assert.match(fail.stdout, /src\/playlist\.js: not run: 3/);
  assert.equal(run('--min', '50').status, 0);
  const j = JSON.parse(run('--json', '--report-only').stdout);
  assert.equal(j.ok, false);
  assert.equal(j.percent, 50);
});
