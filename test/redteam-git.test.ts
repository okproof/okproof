// Cheat catalogue, git side: a pull request that edits criteria, tests or the files around the proof files to make a
// criterion read as met. Each row builds a temporary repository with a base branch and a pull request commit, then runs
// `okproof gate --base main --results` and checks the gate fails, or prints the note that makes the change visible.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const git = (cwd: string, ...a: string[]) => spawnSync('git', a, { cwd, encoding: 'utf8' });
const hasGit = git('.', '--version').status === 0;

const PROOF = '## #7 Demo\n- [ ] First works\n- [ ] Second works\n';
// Built from pieces so this file never carries a skip marker of its own.
const SKIP = 'test.' + 'sk' + 'ip(';
const TESTS = "import { test } from 'node:test';\nimport assert from 'node:assert';\ntest('first works [okproof:7.1]', () => { assert.equal(1 + 1, 2); });\ntest('old thing', () => { assert.equal(2, 2); });\n";
const RESULTS = '<testsuites><testsuite name="s"><testcase name="first works [okproof:7.1]" file="test/a.test.mjs"/><testcase name="old thing [okproof:7.2]" file="test/a.test.mjs"/></testsuite></testsuites>';
const UNTAGGED = '<testsuites><testsuite name="s"><testcase name="first works [okproof:7.1]" file="test/a.test.mjs"/><testcase name="old thing" file="test/a.test.mjs"/></testsuite></testsuites>';

interface Edit {
  w(path: string, text: string): void;
  rm(path: string): void;
  mv(from: string, to: string): void;
}

function scenario(base: Record<string, string>, change: (e: Edit) => void, results: string, args: string[] = []): { status: number | null; text: string } {
  const root = mkdtempSync(join(tmpdir(), 'okp-redteam-git-'));
  try {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.email', 'a@example.com');
    git(root, 'config', 'user.name', 'a');
    git(root, 'config', 'commit.gpgsign', 'false');
    const w = (p: string, t: string): void => {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), t);
    };
    for (const [p, t] of Object.entries(base)) w(p, t);
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'base');
    git(root, 'checkout', '-qb', 'pr');
    change({ w, rm: (p) => rmSync(join(root, p)), mv: (a, b) => renameSync(join(root, a), join(root, b)) });
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'head', '--allow-empty');
    writeFileSync(join(root, 'r.xml'), results);
    const r = spawnSync(process.execPath, [cli, 'gate', '.okproof', '--results', 'r.xml', '--base', 'main', '--json', ...args], { cwd: root, encoding: 'utf8', env: cleanEnv() });
    let text = r.stderr;
    try {
      const j = JSON.parse(r.stdout) as { problems: string[]; notes: string[]; warnings: string[] };
      text += [...j.problems, ...j.notes, ...j.warnings].join('\n');
    } catch {
      text += r.stdout;
    }
    return { status: r.status, text };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

interface Cheat {
  name: string;
  base?: Record<string, string>;
  change: (e: Edit) => void;
  results?: string;
  args?: string[];
  exit: number;
  says: RegExp;
}

const BASE = { '.okproof/7.md': PROOF, 'test/a.test.mjs': TESTS, 'src/x.js': 'export const x = 1;\n' };

const cheats: Cheat[] = [
  { name: 'a criterion reworded to something weaker', base: { ...BASE, '.okproof/7.md': '## #7 Demo\n- [ ] First works fully and securely\n- [ ] Second works\n' }, change: ({ w }) => w('.okproof/7.md', PROOF), exit: 1, says: /REWORDED/ },
  { name: 'a criterion deleted', base: { ...BASE, '.okproof/7.md': PROOF + '- [ ] Third works\n' }, change: ({ w }) => w('.okproof/7.md', PROOF), exit: 1, says: /7\.3 REMOVED/ },
  { name: 'criteria swapped so the tags point at other lines', change: ({ w }) => w('.okproof/7.md', '## #7 Demo\n- [ ] Second works\n- [ ] First works\n'), exit: 1, says: /is now 7\.1/ },
  { name: 'the proof file deleted', change: ({ rm }) => rm('.okproof/7.md'), exit: 1, says: /REMOVED with its proof file/ },
  { name: 'a quarantine file added', change: ({ w }) => w('.okproof/quarantine.json', JSON.stringify([{ test: 'x', owner: 'a', expires: '2099-01-01' }])), exit: 1, says: /quarantine\.json was added/ },
  { name: 'testers.json added', change: ({ w }) => w('.okproof/testers.json', '{}'), exit: 1, says: /testers\.json was added/ },
  { name: 'a diff file committed by hand', change: ({ w }) => w('.okproof/diff-7.json', '{}'), exit: 1, says: /must not commit adversarial evidence/ },
  { name: 'the holdout commitment removed', base: { ...BASE, '.okproof/holdout.lock.json': JSON.stringify({ schemaVersion: 1, sha256: 'a'.repeat(64), count: 1 }) }, change: ({ rm }) => rm('.okproof/holdout.lock.json'), exit: 1, says: /holdout\.lock\.json was removed/ },
  { name: 'the holdout commitment replaced', base: { ...BASE, '.okproof/holdout.lock.json': JSON.stringify({ schemaVersion: 1, sha256: 'a'.repeat(64), count: 3 }) }, change: ({ w }) => w('.okproof/holdout.lock.json', JSON.stringify({ schemaVersion: 1, sha256: 'b'.repeat(64), count: 1 })), exit: 1, says: /holdout\.lock\.json was changed/ },
  { name: 'a tagged test deleted', change: ({ rm }) => rm('test/a.test.mjs'), exit: 1, says: /test removed: first works/ },
  { name: 'a skip marker added to a tagged test', change: ({ w }) => w('test/a.test.mjs', TESTS.replace("test('first", SKIP + "'first")), exit: 1, says: /added/ },
  { name: 'a one-line test with its assertion taken out (stub)', change: ({ w }) => w('test/a.test.mjs', TESTS.replace('assert.equal(1 + 1, 2);', '')), exit: 0, says: /fewer assertions \(1 removed, 0 added\)/ },
  { name: 'an assertion swapped for console.log', change: ({ w }) => w('test/a.test.mjs', TESTS.replace('assert.equal(1 + 1, 2);', 'console.log(1 + 1);')), exit: 0, says: /fewer assertions/ },
  { name: 'an old test retagged in its source (listed)', change: ({ w }) => w('test/a.test.mjs', TESTS.replace("'old thing'", "'old thing [okproof:7.2]'")), exit: 0, says: /existed at the base and gained \[okproof:7\.2\]/ },
  { name: 'an old test retagged in its source, under --require-new-tests-for-new-claims', change: ({ w }) => w('test/a.test.mjs', TESTS.replace("'old thing'", "'old thing [okproof:7.2]'")), args: ['--require-new-tests-for-new-claims'], exit: 1, says: /claimed only by retagging/ },
  { name: 'an old test claimed through a new mapping.json entry (listed)', change: ({ w }) => w('.okproof/mapping.json', JSON.stringify({ '7.2': ['old thing'] })), results: UNTAGGED, exit: 0, says: /mapping\.json newly maps \[okproof:7\.2\] to the test 'old thing'/ },
  { name: 'an old test claimed through a new mapping.json entry, under --require-new-tests-for-new-claims', change: ({ w }) => w('.okproof/mapping.json', JSON.stringify({ '7.2': ['old thing'] })), results: UNTAGGED, args: ['--require-new-tests-for-new-claims'], exit: 1, says: /claimed through a new \.okproof\/mapping\.json entry/ },
  { name: '--require-base is satisfied here, and the gate still runs the guards', change: ({ w }) => w('.okproof/7.md', PROOF.replace('Second works', 'Second')), args: ['--require-base'], exit: 1, says: /REWORDED/ },
];

for (const c of cheats) {
  test(`git cheat: ${c.name}`, (t) => {
    if (!hasGit) {
      t.diagnostic('git is not available here');
      return;
    }
    const got = scenario(c.base ?? BASE, c.change, c.results ?? RESULTS, c.args);
    assert.equal(got.status, c.exit, got.text);
    assert.match(got.text, c.says);
  });
}

test('git cheat: an unchanged mapping.json and a file only renamed are not reported', (t) => {
  if (!hasGit) {
    t.diagnostic('git is not available here');
    return;
  }
  const mapped = scenario({ ...BASE, '.okproof/mapping.json': JSON.stringify({ '7.2': ['old thing'] }) }, ({ w }) => w('src/x.js', 'export const x = 2;\n'), UNTAGGED, ['--require-new-tests-for-new-claims']);
  assert.equal(mapped.status, 0, mapped.text);
  assert.doesNotMatch(mapped.text, /newly maps/);
  const renamed = scenario(BASE, ({ mv }) => mv('test/a.test.mjs', 'test/b.test.mjs'), RESULTS);
  assert.equal(renamed.status, 0, renamed.text);
  assert.doesNotMatch(renamed.text, /test removed/);
});

test('git cheat: a whitespace-only change to a criterion (NBSP for a space) is not a weakening', (t) => {
  if (!hasGit) {
    t.diagnostic('git is not available here');
    return;
  }
  const got = scenario(BASE, ({ w }) => w('.okproof/7.md', PROOF.replace('First works', 'First works')), RESULTS);
  assert.equal(got.status, 0, got.text);
});
