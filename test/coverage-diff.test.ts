import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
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

async function branchFixture(t: TestContext, extra = false) {
  const root = await mkdtemp(join(tmpdir(), 'okproof-branch-cov-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src', 'shape.js'), 'const previous = enabled => enabled ? 1 : 0;\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  git(root, 'checkout', '-q', '-b', 'pr');
  await writeFile(join(root, 'src', 'shape.js'), 'const previous = enabled => enabled ? 1 : 0;\nexport const shape = enabled => enabled ? 2 : 0;\n');
  if (extra) await writeFile(join(root, 'src', 'new.js'), 'export const size = 3;\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'change');
  return {
    root,
    async run(trace: string, ...args: string[]) {
      await writeFile(join(root, 'lcov.info'), trace);
      return spawnSync(process.execPath, [cli, 'coverage-diff', '--base', 'main', '--lcov', 'lcov.info', ...args], { cwd: root, encoding: 'utf8' });
    },
  };
}

const expectExit = (r: { status: number | null; stdout: string; stderr: string }, code: number) =>
  assert.equal(r.status, code, r.stdout + r.stderr);

test('branch totals are separate from executed lines; one changed outcome fails and both pass [okproof:123.1] [okproof:123.2]', async (t) => {
  const { run, root } = await branchFixture(t);
  const trace = 'SF:src/shape.js\nDA:1,0\nDA:2,1\nBRDA:1,0,0,0\nBRDA:1,0,1,-\nBRDA:2,0,on,1\nBRDA:2,0,off,-\nBRF:4\nBRH:1\nend_of_record\n';
  const line = await run(trace, '--json');
  expectExit(line, 0);
  assert.deepEqual(JSON.parse(line.stdout), {
    schema: 'okproof/coverage-diff', schemaVersion: 1, ok: true, percent: 100, min: 100, changed: 1, covered: 1, files: [],
  });
  const one = await run(trace, '--min-branches', '100', '--json');
  expectExit(one, 1);
  assert.deepEqual(JSON.parse(one.stdout), {
    schema: 'okproof/coverage-diff', schemaVersion: 1, ok: false, percent: 100, min: 100, changed: 1, covered: 1, files: [],
    branches: {
      status: 'available', changed: 2, covered: 1, percent: 50, min: 100, ok: false, unavailable: [],
      files: [{ file: 'src/shape.js', outcomes: [{ line: 2, block: '0', branch: 'off' }] }],
    },
  });
  const report = await run(trace, '--branches');
  expectExit(report, 0);
  assert.match(report.stdout, /1 of 1 changed executable lines/);
  assert.match(report.stdout, /1 of 2 reported changed branch outcomes/);
  const advisory = await run(trace, '--json', '--min-branches', '100', '--report-only');
  expectExit(advisory, 0);
  assert.equal(JSON.parse(advisory.stdout).branches.ok, false);
  const both = await run(trace + `SF:${join(root, 'src', 'shape.js')}\nDA:2,1\nBRDA:2,0,on,0\nBRDA:2,0,off,2\nBRF:2\nBRH:1\nend_of_record\n`, '--min-branches', '100', '--json');
  expectExit(both, 0);
  assert.deepEqual(JSON.parse(both.stdout).branches, {
    status: 'available', changed: 2, covered: 2, percent: 100, min: 100, ok: true, unavailable: [], files: [],
  });
});

test('a branch threshold explicitly fails with missing branch data, even at zero percent [okproof:123.3]', async (t) => {
  const { run } = await branchFixture(t);
  const trace = 'SF:src/shape.js\nDA:2,1\nend_of_record\n';
  const report = await run(trace, '--branches');
  expectExit(report, 0);
  assert.match(report.stdout, /branch data unavailable/i);
  const missing = await run(trace, '--min-branches', '0', '--json');
  expectExit(missing, 1);
  assert.deepEqual(JSON.parse(missing.stdout).branches, {
    status: 'unavailable', changed: 0, covered: 0, percent: null, min: 0, ok: false,
    unavailable: [{ file: 'src/shape.js', reason: 'missing' }], files: [],
  });
  expectExit(await run(trace, '--min-branches', ''), 2);
});

test('partial or invalid branch evidence never satisfies a threshold', async (t) => {
  const { run } = await branchFixture(t, true);
  const trace = 'SF:src/shape.js\nDA:2,1\nBRDA:2,0,0,1\nBRF:1\nBRH:1\nend_of_record\n';
  const tail = 'SF:src/new.js\nDA:1,1\n';
  for (const [data, reason] of [
    ['', 'missing'],
    ['BRH:0\n', 'invalid'],
    ['BRDA:1,0,0,garbage\n', 'invalid'],
    ['BRDA:1,0,0,1\nBRF:2\n', 'invalid'],
    ['BRDA:1,0,0,1\nBRH:0\n', 'invalid'],
    ['BRDA:1,0,0,1\nBRF:0\n', 'invalid'],
  ]) {
    const result = await run(trace + tail + data + 'end_of_record\n', '--min-branches', '100', '--json');
    expectExit(result, 1);
    const branches = JSON.parse(result.stdout).branches;
    assert.equal(branches.status, 'partial');
    assert.equal(branches.percent, 100);
    assert.equal(branches.ok, false);
    assert.deepEqual(branches.unavailable, [{ file: 'src/new.js', reason }]);
  }
});

test('a branch-free report or no changed source lines is not 100% branch coverage', async (t) => {
  const { run, root } = await branchFixture(t);
  for (const trace of [
    'SF:src/shape.js\nDA:2,1\nBRF:0\nBRH:0\nend_of_record\n',
    'SF:src/shape.js\nDA:2,1\nBRDA:1,0,0,1\nBRF:1\nBRH:1\nend_of_record\n',
  ]) {
    const result = await run(trace, '--min-branches', '100', '--json');
    expectExit(result, 0);
    assert.deepEqual(JSON.parse(result.stdout).branches, {
      status: 'not-applicable', changed: 0, covered: 0, percent: null, min: 100, ok: true, unavailable: [], files: [],
    });
  }
  git(root, 'checkout', '-q', 'main');
  const noChange = await run('', '--min-branches', '100', '--json');
  expectExit(noChange, 0);
  assert.equal(JSON.parse(noChange.stdout).branches.status, 'not-applicable');
  assert.equal(JSON.parse(noChange.stdout).branches.percent, null);
});

test('LCOV flagged and located blocks retain their outcome counts', async (t) => {
  const { run } = await branchFixture(t);
  const trace = 'SF:src/shape.js\nDA:2,1\nBRDA:2,f0^3,on,1\nBRDA:2,e0^3,off,0\nBRDA:2,U1^3,never,-\nBRF:2\nBRH:1\nend_of_record\n';
  const result = await run(trace, '--min-branches', '50', '--json');
  expectExit(result, 0);
  assert.deepEqual(JSON.parse(result.stdout).branches, {
    status: 'available', changed: 2, covered: 1, percent: 50, min: 50, ok: true, unavailable: [],
    files: [{ file: 'src/shape.js', outcomes: [{ line: 2, block: '0^3', branch: 'off' }] }],
  });
});

test('conflicting LCOV layouts cannot turn distinct untaken outcomes into a pass', async (t) => {
  const { run } = await branchFixture(t);
  const first = 'SF:src/shape.js\nDA:2,1\nBRDA:2,0,0,1\nBRDA:2,0,1,0\nBRF:2\nBRH:1\nend_of_record\n';
  const second = 'SF:src/shape.js\nDA:2,1\nBRDA:2,0,0,0\nBRDA:2,0,1,1\nBRDA:2,0,2,1\nBRDA:2,0,3,1\nBRF:4\nBRH:3\nend_of_record\n';
  const typed = 'SF:src/shape.js\nDA:2,1\nBRDA:2,e0,0,0\nBRDA:2,0,1,1\nBRF:2\nBRH:1\nend_of_record\n';
  for (const mismatched of [second, typed]) {
    const result = await run(first + mismatched, '--min-branches', '100', '--json');
    expectExit(result, 1);
    assert.deepEqual(JSON.parse(result.stdout).branches, {
      status: 'unavailable', changed: 0, covered: 0, percent: null, min: 100, ok: false,
      unavailable: [{ file: 'src/shape.js', reason: 'incompatible' }], files: [],
    });
  }
});
test('a complete repeated LCOV record cannot replace missing branch data', async (t) => {
  const { run } = await branchFixture(t);
  const lineOnly = 'SF:src/shape.js\nDA:2,1\nend_of_record\n';
  for (const recorded of [
    'SF:src/shape.js\nDA:2,1\nBRF:0\nBRH:0\nend_of_record\n',
    'SF:src/shape.js\nDA:2,1\nBRDA:2,0,0,1\nBRF:1\nBRH:1\nend_of_record\n',
  ]) {
    for (const trace of [lineOnly + recorded, recorded + lineOnly]) {
      const result = await run(trace, '--min-branches', '100', '--json');
      expectExit(result, 1);
      const { percent, branches } = JSON.parse(result.stdout);
      assert.equal(percent, 100);
      assert.equal(branches.status, 'unavailable');
      assert.equal(branches.ok, false);
      assert.deepEqual(branches.unavailable, [{ file: 'src/shape.js', reason: 'missing' }]);
    }
  }
});

test('an unfinished repeated LCOV record makes branch coverage unavailable', async (t) => {
  const { run } = await branchFixture(t);
  const unfinished = 'SF:src/shape.js\nDA:2,1\n';
  const recorded = 'SF:src/shape.js\nDA:2,1\nBRDA:2,0,0,1\nBRF:1\nBRH:1\nend_of_record\n';
  for (const trace of [recorded + unfinished, unfinished + recorded]) {
    const result = await run(trace, '--min-branches', '100', '--json');
    expectExit(result, 1);
    const { percent, branches } = JSON.parse(result.stdout);
    assert.equal(percent, 100);
    assert.equal(branches.status, 'unavailable');
    assert.equal(branches.ok, false);
    assert.deepEqual(branches.unavailable, [{ file: 'src/shape.js', reason: 'invalid' }]);
  }
});

test('LCOV coalesces a verified absolute checkout alias with the relative source', async (t) => {
  const { root, run } = await branchFixture(t);
  const aliases = await mkdtemp(join(tmpdir(), 'okproof-coverage-alias-'));
  t.after(() => rm(aliases, { recursive: true, force: true }));
  const alias = join(aliases, 'checkout');
  await symlink(await realpath(root), alias, process.platform === 'win32' ? 'junction' : 'dir');
  const trace = 'SF:src/shape.js\nDA:2,1\nBRDA:2,0,on,1\nBRDA:2,0,off,0\nBRF:2\nBRH:1\nend_of_record\n'
    + `SF:${join(alias, 'src', 'shape.js')}\nDA:2,1\nBRDA:2,0,on,0\nBRDA:2,0,off,1\nBRF:2\nBRH:1\nend_of_record\n`;
  const result = await run(trace, '--min-branches', '100', '--json');
  expectExit(result, 0);
  assert.equal(JSON.parse(result.stdout).branches.covered, 2);
  const other = join(aliases, 'other');
  await mkdir(join(other, 'src'), { recursive: true });
  await writeFile(join(other, 'src', 'shape.js'), 'const shape = true;');
  for (const external of [join(other, 'src', 'shape.js'), join(aliases, 'missing', 'src', 'shape.js')]) {
    const unmerged = await run(trace.replace(join(alias, 'src', 'shape.js'), external), '--min-branches', '100', '--json');
    expectExit(unmerged, 1);
    assert.equal(JSON.parse(unmerged.stdout).branches.covered, 1);
  }
});
