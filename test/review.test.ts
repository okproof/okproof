import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReview } from '../src/index.js';
import type { Review } from '../src/review.js';
import { ledgersFromResults } from '../src/trust.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const run = (cwd: string, args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) });
function git(cwd: string, ...args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}

async function pr() {
  const root = await mkdtemp(join(tmpdir(), 'okproof-review-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  await mkdir(join(root, '.okproof'));
  await mkdir(join(root, 'tests'));
  await writeFile(join(root, '.okproof', '7.md'), '## #7 Playlist\n- [ ] {#play} play starts the selected track\n- [ ] {#skip} skip advances to the next track\n');
  await writeFile(join(root, 'tests', 'old.test.js'), "test('old [okproof:7.skip]', () => { expect(skipTrack()).toBe(1); });\n");
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  git(root, 'checkout', '-q', '-b', 'pr');
  await writeFile(join(root, '.okproof', '7.md'), '## #7 Playlist\n- [ ] {#play} play starts the selected track from its beginning\n- [ ] {#skip} skip advances to the next track\n');
  await writeFile(join(root, 'tests', 'playlist.test.js'), "test('play [okproof:7.play]', () => { expect(play()).toBe(true); });\n");
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'change');
  await writeFile(join(root, 'junit.xml'), '<testsuite><testcase classname="playlist" name="play [okproof:7.play]" file="tests/playlist.test.js"/><testcase classname="old" name="old [okproof:7.skip]" file="tests/old.test.js"/></testsuite>');
  return root;
}

test('okproof review: one row per criterion with change, result and claiming test', async () => {
  const root = await pr();
  const r = run(root, ['review', '--results', 'junit.xml', '--base', 'main', '--json']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const doc = JSON.parse(r.stdout);
  assert.equal(doc.rows.length, 2);
  const playRow = doc.rows.find((x: any) => x.id === '7.play');
  assert.match(playRow.change, /REWORDED/);
  assert.equal(playRow.was, 'play starts the selected track');
  assert.equal(playRow.tests[0].file, 'tests/playlist.test.js');
  assert.equal(playRow.tests[0].changed, true);
  const skipRow = doc.rows.find((x: any) => x.id === '7.skip');
  assert.equal(skipRow.change, undefined);
  assert.equal(skipRow.tests[0].changed, false);
});

test('okproof review: markdown has the table, the old text of a reworded criterion and the changed marker', async () => {
  const root = await pr();
  const out = run(root, ['review', '--results', 'junit.xml', '--base', 'main']).stdout;
  assert.match(out, /### okproof · reviewer table/);
  assert.match(out, /\| Criterion \| Change \| Result \| Level \| Claiming tests \| Flags \|/);
  assert.match(out, /_was:_ play starts the selected track/);
  assert.match(out, /changed in this PR/);
  assert.match(out, /unchanged/);
});

test('okproof review without --base says the columns are blank; without --results it is a usage error', async () => {
  const root = await pr();
  assert.match(run(root, ['review', '--results', 'junit.xml']).stdout, /No base given/);
  assert.equal(run(root, ['review']).status, 2);
});

test('okproof review shows the warning that Playwright-style JUnit hides retries', async () => {
  const root = await pr();
  await writeFile(join(root, 'pw.xml'), '<testsuite name="a"><testcase classname="playlist" name="play [okproof:7.play]" file="tests/playlist.test.js"><system-out>[[ATTACHMENT|trace.zip]]</system-out></testcase></testsuite>');
  const out = run(root, ['review', '--results', 'pw.xml', '--base', 'main']).stdout;
  assert.match(out, /Playwright's JUnit output/);
  const j = JSON.parse(run(root, ['review', '--results', 'pw.xml', '--base', 'main', '--json']).stdout);
  assert.equal(j.warnings.length, 1);
});

test('okproof review judges levels with the gate policy: --min-level E4 does not show a weak result as met', async () => {
  const root = await pr();
  const lenient = JSON.parse(run(root, ['review', '--results', 'junit.xml', '--base', 'main', '--json']).stdout);
  const strict = JSON.parse(run(root, ['review', '--results', 'junit.xml', '--base', 'main', '--min-level', 'E4', '--json']).stdout);
  const pick = (d: any) => d.rows.find((x: any) => x.id === '7.play');
  assert.equal(pick(lenient).required, 2);
  assert.equal(pick(strict).required, 4);
  assert.notEqual(pick(strict).verdict, 'met', 'gate --min-level E4 would not call this met either');
});

function results(tests: { title: string; filePath?: string }[]): string {
  return JSON.stringify({ results: { tests: tests.map(({ title, filePath }) => ({ name: title, filePath, status: 'passed' })) } });
}

test('review normalizes absolute test files under the checkout for change comparisons [okproof:215.1]', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'absolute.json'), results([{ title: 'play [okproof:7.play]', filePath: join(root, 'tests', 'playlist.test.js') }]));
  const r = run(root, ['review', '--results', 'absolute.json', '--base', 'main', '--json']);
  assert.equal(r.status, 0, r.stderr);
  const review: Review = JSON.parse(r.stdout);
  const claim = review.rows.find((row) => row.id === '7.play')!.tests[0]!;
  assert.equal(claim.file, 'tests/playlist.test.js');
  assert.equal(claim.changed, true);
});

test('review leaves external and unknown changed-file indicators unavailable [okproof:215.2]', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  const external = join(root, '..', 'another-checkout', 'tests', 'playlist.test.js');
  await writeFile(join(root, 'unknown.json'), results([
    { title: 'play [okproof:7.play]', filePath: external },
    { title: 'old [okproof:7.skip]', filePath: 'tests/not-in-this-checkout.test.js' },
  ]));
  const args = ['review', '--results', 'unknown.json', '--base', 'main'];
  const r = run(root, [...args, '--json']);
  assert.equal(r.status, 0, r.stderr);
  const review: Review = JSON.parse(r.stdout);
  for (const row of review.rows) {
    assert.equal(row.tests.length, 1);
    assert.equal(row.tests[0]!.changed, undefined);
    assert.equal(row.tests[0]!.line, undefined);
  }
  assert.match(run(root, args).stdout, /test file change unavailable/);
});

test('review matches file and source test identity, independent of runner order [okproof:215.3] [okproof:215.4]', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'tests', 'playlist.test.js'), [
    'test("play alpha [okproof:7.play]", () => { expect(play()).toBe(true); });',
    'test("play beta [okproof:7.play]", () => { expect(play()).toBe(true); });',
    'test("play duplicate [okproof:7.play]", () => { expect(play()).toBe(true); });',
    'test("play duplicate [okproof:7.play]", () => { expect(play()).toBe(true); });',
  ].join('\n') + '\n');
  await writeFile(join(root, 'tests', 'z-play.test.js'), '\n\n\n\ntest("play zeta [okproof:7.play]", () => { expect(play()).toBe(true); });\n');
  git(root, 'add', 'tests');
  git(root, 'commit', '-qm', 'more claims');
  await writeFile(join(root, 'reordered.json'), results([
    { title: 'play zeta [okproof:7.play]', filePath: 'tests/z-play.test.js' },
    { title: 'play beta [okproof:7.play]', filePath: join(root, 'tests', 'playlist.test.js') },
    { title: 'play alpha [okproof:7.play]', filePath: 'tests/playlist.test.js' },
    { title: 'play duplicate [okproof:7.play]', filePath: 'tests/playlist.test.js' },
  ]));
  const r = run(root, ['review', '--results', 'reordered.json', '--base', 'main', '--json']);
  assert.equal(r.status, 0, r.stderr);
  const review: Review = JSON.parse(r.stdout);
  assert.deepEqual(review.rows.find((row) => row.id === '7.play')!.tests.map(({ file, line, changed }) => ({ file, line, changed })), [
    { file: 'tests/z-play.test.js', line: 5, changed: true },
    { file: 'tests/playlist.test.js', line: 2, changed: true },
    { file: 'tests/playlist.test.js', line: 1, changed: true },
    { file: 'tests/playlist.test.js', line: undefined, changed: true },
  ]);
});

test('review API resolves relative proof folders and result globs against its working directory [okproof:216.1] [okproof:216.3] [okproof:216.4]', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  const before = process.cwd();
  assert.notEqual(before, root);
  const options = { cwd: root, base: 'main' };
  const relative = await buildReview({ ...options, dirs: ['.okproof'], results: ['junit.*'] });
  const absolute = await buildReview({ ...options, dirs: [join(root, '.okproof')], results: [join(root, 'junit.xml')] });
  assert.equal(process.cwd(), before);
  assert.deepEqual(relative, absolute);
  assert.deepEqual(relative.rows.map((r) => r.id), ['7.play', '7.skip']);
});

test('review API resolves Git and test source paths from a nested working directory [okproof:216.2]', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, 'nested');
  await mkdir(join(cwd, 'tests'), { recursive: true });
  await writeFile(join(cwd, 'tests', 'item.test.js'), 'test("item [okproof:7.play]", () => { expect(play()).toBe(true); });\n');
  git(root, 'add', 'nested');
  git(root, 'commit', '-qm', 'nested claim');
  await writeFile(join(cwd, 'run.json'), results([{ title: 'item [okproof:7.play]', filePath: 'tests/item.test.js' }]));
  const review = await buildReview({ cwd, dirs: ['../.okproof'], results: ['run.*'], base: 'main', lint: { tests: 'tests/*.test.js' } });
  const absolute = await buildReview({
    cwd,
    dirs: [join(root, '.okproof')],
    results: [join(cwd, 'run.*')],
    base: 'main',
    lint: { tests: join(cwd, 'tests', '*.test.js') },
  });
  assert.deepEqual(review, absolute);
  const claim = review.rows.find((row) => row.id === '7.play')!.tests[0]!;
  assert.equal(claim.file, 'nested/tests/item.test.js');
  assert.equal(claim.line, 1);
  assert.equal(claim.changed, true);
});

test('relative ledger proof dir and results use one configured working directory', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = process.cwd();
  assert.notEqual(root, cwd);
  const ledgers = await ledgersFromResults('.okproof', 'junit.xml', { cwd: root, lint: {} });
  assert.equal(process.cwd(), cwd);
  assert.deepEqual(ledgers.map((ledger) => ledger.issue), ['7']);
  assert.deepEqual(ledgers[0]!.entries.map((e) => e.id), ['7.play', '7.skip']);
});

test('review identifies an absolute runner path through a checkout alias above a nested cwd', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  const aliases = await mkdtemp(join(tmpdir(), 'okproof-review-alias-'));
  t.after(() => rm(aliases, { recursive: true, force: true }));
  const alias = join(aliases, 'checkout');
  await symlink(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const cwd = join(alias, 'nested');
  await mkdir(cwd);
  const title = 'play [okproof:' + '7.play]';
  await writeFile(join(cwd, 'alias.json'), results([{ title, filePath: join(alias, 'tests', 'playlist.test.js') }]));
  const review = await buildReview({ cwd, dirs: ['../.okproof'], results: ['alias.json'], base: 'main', lint: { tests: '../tests/*.test.js' } });
  const claim = review.rows.find((row) => row.id === '7.play')!.tests[0]!;
  assert.equal(claim.file, 'tests/playlist.test.js');
  assert.equal(claim.line, 1);
  assert.equal(claim.changed, true);
});

test('review uses the same checkout identity for caller and native path spellings', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  const physicalRoot = await realpath(root);
  const title = 'play [okproof:' + '7.play]';
  for (const spelling of new Set([root, physicalRoot])) {
    await writeFile(join(root, 'spellings.json'), results([{ title, filePath: join(spelling, 'tests', 'playlist.test.js') }]));
    const review = await buildReview({ cwd: root, dirs: ['.okproof'], results: ['spellings.json'], base: 'main' });
    const claim = review.rows.find((row) => row.id === '7.play')!.tests[0]!;
    assert.deepEqual({ file: claim.file, line: claim.line, changed: claim.changed }, {
      file: 'tests/playlist.test.js', line: 1, changed: true,
    });
  }
});

// The runner can retain a symlink spelling while the CLI's cwd is physical.
test('review matches an existing absolute runner alias from a physical checkout cwd', async (t) => {
  const root = await pr();
  t.after(() => rm(root, { recursive: true, force: true }));
  const aliases = await mkdtemp(join(tmpdir(), 'okproof-review-physical-'));
  t.after(() => rm(aliases, { recursive: true, force: true }));
  const alias = join(aliases, 'checkout');
  await symlink(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const nativePath = join(alias, 'tests', 'playlist.test.js');
  for (const filePath of new Set([nativePath, nativePath.replaceAll('\\', '/')])) {
    await writeFile(join(root, 'alias.json'), results([{ title: 'play [okproof:7.play]', filePath }]));
    const review = await buildReview({ cwd: await realpath(root), dirs: ['.okproof'], results: ['alias.json'], base: 'main', lint: { tests: 'tests/*.test.js' } });
    const claim = review.rows.find(row => row.id === '7.play')!.tests[0]!;
    assert.equal(claim.file, 'tests/playlist.test.js');
    assert.equal(claim.line, 1);
    assert.equal(claim.changed, true);
  }
});
