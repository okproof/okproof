import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { retaggedInFile } from '../src/retagged.js';
import { isListed, listedTitle, parseTestsList, phantomResults } from '../src/tests-list.js';
import { wideClaims } from '../src/wide-claims.js';
import { renderReport } from '../src/comment.js';
import { buildReportHtml } from '../src/report.js';
import { buildLedger } from '../src/ledger.js';
import { parseProof } from '../src/proof.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const run = (cwd: string, args: string[], env: Record<string, string> = {}) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1', GITHUB_ACTIONS: '', ...env }) });

// ------------------------------------------------------------------ one test claiming many criteria

const proof4 = parseProof('## #1 Demo\n- [ ] Upload a file\n- [ ] Download a file\n- [ ] Delete a file\n- [ ] Rename a file\n');
const wideLedger = buildLedger(proof4, [
  { title: 'does everything [okproof:1.1] [okproof:1.2] [okproof:1.3]', status: 'passed', assertions: 1 },
  { title: 'rename [okproof:1.4]', status: 'passed', assertions: 1 },
]);

test('a test claiming more than 2 criteria is found, with its count', () => {
  const w = wideClaims([wideLedger]);
  assert.equal(w.length, 1);
  assert.equal(w[0]!.ids.length, 3);
  assert.deepEqual(wideClaims([buildLedger(proof4, [{ title: 'two [okproof:1.1] [okproof:1.2]', status: 'passed', assertions: 1 }])]), []);
});

test('the PR comment and the HTML report always show a wide claim, with no limit set', () => {
  const body = renderReport([{ ledgers: [wideLedger] }]);
  assert.match(body, /Tests claiming more than 2 criteria/);
  assert.match(body, /does everything .*: 3 criteria \(1\.1, 1\.2, 1\.3\)/);
  const html = buildReportHtml([{ label: 'x', ledger: wideLedger }]);
  assert.match(html, /Tests claiming more than 2 criteria/);
  assert.match(html, /3 criteria/);
});

test('a wide claim is a note, not a failure, when no limit is set', async () => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-wide-'));
  await mkdir(join(root, '.okproof'));
  await writeFile(join(root, '.okproof', '1.md'), '## #1 Demo\n- [ ] Upload a file\n- [ ] Download a file\n- [ ] Delete a file\n');
  await writeFile(join(root, 'r.json'), JSON.stringify({ results: { tests: [{ name: 'all [okproof:1.1] [okproof:1.2] [okproof:1.3]', status: 'passed', extra: { assertions: 2 } }] } }));
  const r = run(root, ['gate', '--results', 'r.json']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /claims 3 criteria/);
});

// ------------------------------------------------------------------ tags moved onto older tests

test('retaggedInFile: an old test that only gained a tag is listed and marked only-retagged', () => {
  const base = "test('skip advances to the next track', () => {\n  expect(skip()).toBe(true);\n});\n";
  const head = "test('skip advances to the next track [okproof:7.skip]', () => {\n  expect(skip()).toBe(true);\n});\n";
  const r = retaggedInFile('tests/playlist.test.js', base, head);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0]!.gained, ['7.skip']);
  assert.equal(r[0]!.onlyRetagged, true);
});

test('retaggedInFile: an old test whose body changed too is listed but not only-retagged; a new test is not listed', () => {
  const base = "test('skip advances to the next track', () => {\n  expect(skip()).toBe(true);\n});\n";
  const head = "test('skip advances to the next track [okproof:7.skip]', () => {\n  expect(skip(5)).toBe(5);\n});\ntest('brand new [okproof:7.new]', () => {\n  expect(1).toBe(1);\n});\n";
  const r = retaggedInFile('tests/playlist.test.js', base, head);
  assert.equal(r.length, 1);
  assert.equal(r[0]!.onlyRetagged, false);
});

test('retaggedInFile: a test keeping its tag, or an old tagged test gaining a second id, is judged per id', () => {
  const base = "test('play starts the selected track [okproof:7.play]', () => {\n  expect(play()).toBe(true);\n});\n";
  assert.deepEqual(retaggedInFile('t.test.js', base, base), []);
  const head = "test('play starts the selected track [okproof:7.play] [okproof:7.skip]', () => {\n  expect(play()).toBe(true);\n});\n";
  assert.deepEqual(retaggedInFile('t.test.js', base, head)[0]!.gained, ['7.skip']);
});

test('retaggedInFile: a Python test function that gained a marker is listed', () => {
  const base = 'def test_skip():\n    assert skip() is True\n';
  const head = '@pytest.mark.okproof("7.skip")\ndef test_skip():\n    assert skip() is True\n';
  const r = retaggedInFile('tests/test_playlist.py', base, head);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0]!.gained, ['7.skip']);
});

function git(cwd: string, ...args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}
async function put(root: string, rel: string, body: string) {
  await mkdir(dirname(join(root, rel)), { recursive: true });
  await writeFile(join(root, rel), body);
}
async function retagRepo() {
  const root = await mkdtemp(join(tmpdir(), 'okproof-retag-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  await put(root, '.okproof/7.md', '## #7 Playlist\n- [ ] {#play} play starts the selected track\n');
  await put(root, 'tests/playlist.test.js', "test('play starts the selected track [okproof:7.play]', () => {\n  expect(play()).toBe(true);\n});\ntest('skip advances to the next track', () => {\n  expect(skip()).toBe(true);\n});\n");
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  git(root, 'checkout', '-q', '-b', 'pr');
  await put(root, '.okproof/7.md', '## #7 Playlist\n- [ ] {#play} play starts the selected track\n- [ ] {#skip} skip advances to the next track\n');
  await put(root, 'tests/playlist.test.js', "test('play starts the selected track [okproof:7.play]', () => {\n  expect(play()).toBe(true);\n});\ntest('skip advances to the next track [okproof:7.skip]', () => {\n  expect(skip()).toBe(true);\n});\n");
  await put(root, 'r.json', JSON.stringify({ results: { tests: [{ name: 'play starts the selected track [okproof:7.play]', status: 'passed', extra: { assertions: 1 } }, { name: 'skip advances to the next track [okproof:7.skip]', status: 'passed', extra: { assertions: 1 } }] } }));
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'claim skip');
  return root;
}

test('gate --base lists the retagged test as a note and passes; the policy flag and the variable fail it', async () => {
  const root = await retagRepo();
  const plain = run(root, ['gate', '--results', 'r.json', '--base', 'main']);
  assert.equal(plain.status, 0, plain.stdout + plain.stderr);
  assert.match(plain.stdout, /skip advances to the next track' existed at the base and gained \[okproof:7\.skip\]/);
  const strict = run(root, ['gate', '--results', 'r.json', '--base', 'main', '--require-new-tests-for-new-claims']);
  assert.equal(strict.status, 1, strict.stdout + strict.stderr);
  assert.match(strict.stderr, /claimed only by retagging/);
  assert.equal(run(root, ['gate', '--results', 'r.json', '--base', 'main'], { OKPROOF_REQUIRE_NEW_TESTS_FOR_NEW_CLAIMS: '1' }).status, 1);
});

test('review --base lists the test that gained a tag', async () => {
  const root = await retagRepo();
  const r = run(root, ['review', '--results', 'r.json', '--base', 'main']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Existing tests that gained a criterion tag/);
  assert.match(r.stdout, /`7\.skip`: skip advances to the next track \(tests\/playlist\.test\.js:4, only the tag changed\)/);
  const j = JSON.parse(run(root, ['review', '--results', 'r.json', '--base', 'main', '--json']).stdout);
  assert.deepEqual(j.retagged[0].gained, ['7.skip']);
});

// ------------------------------------------------------------------ phantom results

const LIST = `Listing tests:
  [chromium] › playlist.spec.ts:3:5 › play starts the selected track [okproof:7.play]
  [chromium] › playlist.spec.ts:8:5 › skip controls › skip advances to the next track [okproof:7.skip]
Total: 2 tests in 1 file
`;

test('the --list output, --reporter=list lines and plain titles are all read', () => {
  assert.equal(listedTitle('  [chromium] › playlist.spec.ts:8:5 › skip controls › skip advances to the next track'), 'skip controls > skip advances to the next track');
  assert.equal(listedTitle('  ✓  2 [chromium] › playlist.spec.ts:3:5 › play starts the selected track (1.2s)'), 'play starts the selected track');
  assert.equal(listedTitle('  -  3 playlist.spec.ts:3:5 › play starts the selected track'), 'play starts the selected track');
  assert.equal(listedTitle('  4 playlist.spec.ts:3:5 › play starts the selected track (12ms)'), 'play starts the selected track');
  assert.equal(listedTitle('  [chromium] › playlist.spec.ts:8:5 › time label (1s)'), 'time label (1s)');
  assert.equal(listedTitle('play starts the selected track'), 'play starts the selected track');
  assert.equal(listedTitle('Listing tests:'), undefined);
  for (const summary of [
    'Total: 1 test',
    'Total: 2 tests in 1 file',
    'Total: 0 tests in 0 files',
    'Running 2 tests',
    'Running 1 test using 1 worker',
    'Running 2 tests using 2 workers, shard 1 of 2, shuffle seed 42',
  ]) assert.equal(listedTitle(summary), undefined, summary);
  const list = parseTestsList(LIST);
  assert.equal(list.count, 2);
  assert.ok(isListed('skip controls › skip advances to the next track [okproof:7.skip]', list));
  assert.ok(isListed('skip controls > skip advances to the next track [okproof:7.skip]', list));
  assert.ok(!isListed('made up [okproof:7.play]', list));
  assert.deepEqual(phantomResults([{ title: 'made up [okproof:7.play]', status: 'passed' }, { title: 'untagged helper', status: 'passed' }], list).map((o) => o.title), ['made up [okproof:7.play]']);
});

async function phantomProject() {
  const root = await mkdtemp(join(tmpdir(), 'okproof-phantom-'));
  await mkdir(join(root, '.okproof'));
  await writeFile(join(root, '.okproof', '7.md'), '## #7 Playlist\n- [ ] {#play} play starts the selected track\n');
  await writeFile(join(root, 'tests.txt'), LIST);
  await writeFile(join(root, 'r.json'), JSON.stringify({ results: { tests: [{ name: 'play starts the selected track but invented [okproof:7.play]', status: 'passed', extra: { assertions: 1 } }] } }));
  await writeFile(join(root, 'ok.json'), JSON.stringify({ results: { tests: [{ name: 'play starts the selected track [okproof:7.play]', status: 'passed', extra: { assertions: 1 } }] } }));
  return root;
}

test('gate --tests-list fails a tagged result that is not in the list, and passes a real one', async () => {
  const root = await phantomProject();
  const bad = run(root, ['gate', '--results', 'r.json', '--tests-list', 'tests.txt']);
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stderr, /phantom result: 'play starts the selected track but invented/);
  assert.equal(run(root, ['gate', '--results', 'r.json']).status, 0);
  assert.equal(run(root, ['gate', '--results', 'r.json'], { OKPROOF_TESTS_LIST: 'tests.txt' }).status, 1);
  const good = run(root, ['gate', '--results', 'ok.json', '--tests-list=tests.txt']);
  assert.equal(good.status, 0, good.stdout + good.stderr);
});

test('gate --tests-list refuses a missing or empty list', async () => {
  const root = await phantomProject();
  assert.equal(run(root, ['gate', '--results', 'ok.json', '--tests-list', 'nope.txt']).status, 2);
  await writeFile(join(root, 'empty.txt'), 'Listing tests:\nTotal: 0 tests in 0 files\n');
  assert.equal(run(root, ['gate', '--results', 'ok.json', '--tests-list', 'empty.txt']).status, 2);
});

test('gate --tests-list preserves plain test titles that resemble reporter decoration', async (t) => {
  const root = await phantomProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtureCriterion = '7.play';
  const tag = `[okproof:${fixtureCriterion}]`;
  for (const title of [
    `opens the dashboard ${tag}`,
    `okay to use the dashboard ${tag}`,
    `2 linked dashboards ${tag}`,
    `time label ${tag} (1s)`,
    `Running 2 tests shows a summary ${tag}`,
    `Total: 1 test is displayed ${tag}`,
  ]) {
    await writeFile(join(root, 'tests.txt'), `${title}\n`);
    await writeFile(join(root, 'ok.json'), JSON.stringify({
      results: { tests: [{ name: title, status: 'passed', extra: { assertions: 1 } }] },
    }));
    const result = run(root, ['gate', '--results', 'ok.json', '--tests-list', 'tests.txt']);
    assert.equal(result.status, 0, `${title}: ${result.stdout}${result.stderr}`);
  }
});
