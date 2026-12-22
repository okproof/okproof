import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedIssues } from '../src/gate-run.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));

function git(cwd: string, ...args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}
async function put(root: string, rel: string, body: string) {
  await mkdir(dirname(join(root, rel)), { recursive: true });
  await writeFile(join(root, rel), body);
}

async function repo(change: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'okproof-changed-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  await put(root, '.okproof/1.md', '## #1 One\n- [ ] {#a} one works\n');
  await put(root, '.okproof/2.md', '## #2 Two\n- [ ] {#b} two works\n');
  await put(root, 'src/x.js', 'export const x = 1;\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  git(root, 'checkout', '-q', '-b', 'pr');
  await change(root);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'change');
  return root;
}

test('changedIssues: changed proof files, tags in changed tests, and linked issues', async () => {
  const root = await repo(async (r) => {
    await put(r, 'tests/two.test.js', "test('two works [okproof:2.b]', () => { expect(1).toBe(1); });\n");
  });
  const base = spawnSync('git', ['rev-parse', 'main'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  assert.deepEqual(changedIssues(root, base, [join(root, '.okproof')], []), ['2']);
  assert.deepEqual(changedIssues(root, base, [join(root, '.okproof')], ['7']), ['2', '7']);
});

test('gate --changed-only judges the touched issue only, and judges everything when nothing is touched', async () => {
  const results = '<testsuite><testcase name="two works [okproof:2.b]" assertions="1"/></testsuite>';
  const touched = await repo(async (r) => {
    await put(r, 'tests/two.test.js', "test('two works [okproof:2.b]', () => { expect(1).toBe(1); });\n");
  });
  await writeFile(join(touched, 'junit.xml'), results);
  const run = (cwd: string, ...a: string[]) => spawnSync(process.execPath, [cli, 'gate', '--base', 'main', '--results', 'junit.xml', ...a], { cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) });
  assert.equal(run(touched).status, 1, 'the full gate still needs #1');
  const only = run(touched, '--changed-only');
  assert.equal(only.status, 0, only.stdout + only.stderr);
  assert.match(only.stderr, /judging #2/);

  const untouched = await repo(async (r) => {
    await put(r, 'src/x.js', 'export const x = 2;\n');
  });
  await writeFile(join(untouched, 'junit.xml'), results);
  const all = run(untouched, '--changed-only');
  assert.equal(all.status, 1);
  assert.match(all.stderr, /every issue is judged/);
  assert.equal(spawnSync(process.execPath, [cli, 'gate', '--changed-only', '--results', 'junit.xml'], { cwd: untouched, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) }).status, 2);
});

test('changedIssues: deleting or untagging the only test of an issue still touches that issue', async () => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-changed-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  await put(root, '.okproof/1.md', '## #1 One\n- [ ] {#a} one works\n');
  await put(root, '.okproof/2.md', '## #2 Two\n- [ ] {#b} two works\n');
  await put(root, 'tests/one.test.js', "test('one works [okproof:1.a]', () => { expect(1).toBe(1); });\n");
  await put(root, 'tests/two.test.js', "test('two works [okproof:2.b]', () => { expect(1).toBe(1); });\n");
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  const base = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  git(root, 'rm', '-q', 'tests/one.test.js');
  await put(root, 'tests/two.test.js', "test('two works', () => {});\n");
  git(root, 'commit', '-qam', 'drop the tests');
  assert.deepEqual(changedIssues(root, base, [join(root, '.okproof')], []), ['1', '2']);
});
