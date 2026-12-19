// Red-first proof (WP-13), end to end in throwaway git repos. The "test runner" is a small node script: each case in
// test/cases.json names a file and the text it must contain, and the script writes JUnit XML.
import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyRedFirst } from '../src/red-first.js';
import { readRedFirst, readAdversarial } from '../src/evidence.js';
import { redFirstFindings } from '../src/red-first-gate.js';
import { buildLedger, parseLedgerText } from '../src/ledger.js';
import { policyFromEnv } from '../src/policy.js';
import { parseGateArgs } from '../src/trust.js';
import { gitAvailable } from '../src/worktree.js';
import { parseProof } from '../src/proof.js';
import type { TestOutcome } from '../src/ledger.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const skip = gitAvailable() ? false : 'git is not installed';

const RUNNER = `
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const cases = JSON.parse(readFileSync('test/cases.json', 'utf8'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const rows = cases.map((c) => {
  let ok = false;
  if (c.side) ok = process.env.OKPROOF_SIDE === c.side;
  else if (existsSync(c.file)) ok = readFileSync(c.file, 'utf8').includes(c.expect);
  return '<testcase name="' + esc(c.name) + '">' + (ok ? '' : '<failure message="no"/>') + '</testcase>';
});
writeFileSync('results.xml', '<testsuite>' + rows.join('') + '</testsuite>');
`;

const ENV: NodeJS.ProcessEnv = cleanEnv({ GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' });
for (const k of ['GITHUB_ACTIONS', 'GITHUB_TOKEN', 'GH_TOKEN', 'OKPROOF_REQUIRE_RED_FIRST']) delete ENV[k];

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', env: ENV });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

async function put(root: string, files: Record<string, string>): Promise<void> {
  for (const [p, text] of Object.entries(files)) {
    await mkdir(join(root, p, '..'), { recursive: true });
    await writeFile(join(root, p), text);
  }
}

interface Repo {
  root: string;
  runner: string;
  command: string;
}

async function makeRepo(base: Record<string, string>, head: Record<string, string>): Promise<Repo> {
  const root = await mkdtemp(join(tmpdir(), 'okproof-rf-'));
  const runner = join(root, '..', `okproof-rf-runner-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
  await writeFile(runner, RUNNER);
  git(root, 'init', '-q');
  git(root, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  await put(root, base);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  git(root, 'checkout', '-q', '-b', 'feature');
  await put(root, head);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'head');
  return { root, runner, command: `node "${runner.replace(/\\/g, '/')}"` };
}

const cleanup = async (r: Repo): Promise<void> => {
  await rm(r.root, { recursive: true, force: true });
  await rm(r.runner, { force: true });
};

function okproof(cwd: string, args: string[], env: NodeJS.ProcessEnv = ENV) {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const rfArgs = (r: Repo) => ['red-first', '--base', 'main', '--test', r.command, '--results', 'results.xml', '.okproof'];
const cases = (list: object[]) => JSON.stringify(list);
const runHead = (r: Repo) => assert.equal(spawnSync(process.execPath, [r.runner.replace(/\\/g, '/')], { cwd: r.root, env: { ...ENV, OKPROOF_SIDE: 'head' } }).status, 0);

const FILES = { 'src/feature.txt': 'v1', 'src/other.txt': 'stable', '.gitignore': 'results.xml\n' };
const t = (n: number, status: string): TestOutcome => ({ title: `t [okproof:1.${n}]`, status, assertions: 1 });

test('classifyRedFirst: only an observed failure on the base is red', () => {
  const proof = parseProof('## #1 T\n- [ ] a\n- [ ] b\n- [ ] c\n- [ ] d\n- [ ] e\n- [ ] f\n- [ ] {pre} g\n');
  const base = [t(1, 'failed'), t(2, 'passed'), t(3, 'skipped'), t(4, 'failed'), t(6, 'flaky')];
  const head = [t(1, 'passed'), t(2, 'passed'), t(3, 'passed'), t(4, 'failed'), t(5, 'passed'), t(6, 'passed'), t(7, 'passed')];
  const got = Object.fromEntries(classifyRedFirst(proof, base, head).map((c) => [c.id, c.status]));
  assert.deepEqual(got, { '1.1': 'red-first', '1.2': 'green-on-base', '1.3': 'not-observed', '1.4': 'failing', '1.5': 'not-observed', '1.6': 'not-observed', '1.7': 'pre' });
  assert.equal(classifyRedFirst(proof, undefined, head)[0]!.status, 'not-observed', 'no base results at all: nothing was seen failing');
  assert.equal(classifyRedFirst(proof, base, [])[0]!.status, 'untested');
});

test('okproof red-first writes the record; red, green-on-base and pre criteria are told apart', { skip }, async () => {
  const r = await makeRepo(FILES, {
    'src/feature.txt': 'v2',
    '.okproof/9.md': '## #9 Demo\n- [ ] feature changed\n- [ ] other stable\n- [ ] {pre} already true\n- [ ] side env\n',
    'test/cases.json': cases([
      { name: 'feature [okproof:9.1]', file: 'src/feature.txt', expect: 'v2' },
      { name: 'other [okproof:9.2]', file: 'src/other.txt', expect: 'stable' },
      { name: 'pre [okproof:9.3]', file: 'src/other.txt', expect: 'stable' },
      { name: 'side [okproof:9.4]', side: 'head' },
    ]),
  });
  try {
    const before = git(r.root, 'rev-parse', 'HEAD').trim();
    const res = okproof(r.root, rfArgs(r));
    assert.equal(res.status, 1, res.out);
    const file = JSON.parse(await readFile(join(r.root, '.okproof', 'redfirst-9.json'), 'utf8'));
    const by = Object.fromEntries(file.criteria.map((c: { id: string; status: string }) => [c.id, c.status]));
    assert.deepEqual(by, { '9.1': 'red-first', '9.2': 'green-on-base', '9.3': 'pre', '9.4': 'red-first' });
    assert.equal(file.head, git(r.root, 'rev-parse', 'HEAD').trim());
    assert.equal(file.base, git(r.root, 'rev-parse', 'main').trim());
    assert.match(file.criteriaHash, /^[0-9a-f]{64}$/);
    assert.deepEqual(file.criteria[0].base.tests, [{ title: 'feature [okproof:9.1]', status: 'failed' }]);
    // The repository is untouched apart from the record.
    assert.equal(git(r.root, 'rev-parse', 'HEAD').trim(), before);
    assert.equal(git(r.root, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 1);
    // The gate, with the policy off, ignores the record; with the flag or the environment on, it names criterion 9.2.
    runHead(r);
    const plain = okproof(r.root, ['gate', '--results', 'results.xml', '.okproof']);
    assert.equal(plain.status, 0, plain.out);
    const flagged = okproof(r.root, ['gate', '--results', 'results.xml', '--require-red-first', '.okproof']);
    assert.equal(flagged.status, 1, flagged.out);
    assert.match(flagged.out, /9\.2 is NOT RED-FIRST/);
    assert.doesNotMatch(flagged.out, /9\.1 is NOT RED-FIRST|9\.3 is NOT RED-FIRST|9\.4 is NOT RED-FIRST/);
    const viaEnv = okproof(r.root, ['gate', '--results', 'results.xml', '.okproof'], { ...ENV, OKPROOF_REQUIRE_RED_FIRST: '1' });
    assert.equal(viaEnv.status, 1);
    assert.match(viaEnv.out, /9\.2 is NOT RED-FIRST/);
  } finally {
    await cleanup(r);
  }
});

test('gate --require-red-first passes with a record, fails without one, and fails when the criteria changed', { skip }, async () => {
  const proof = '## #9 Demo\n- [ ] feature changed\n- [ ] {pre} already true\n';
  const r = await makeRepo(FILES, {
    'src/feature.txt': 'v2',
    '.okproof/9.md': proof,
    'test/cases.json': cases([
      { name: 'feature [okproof:9.1]', file: 'src/feature.txt', expect: 'v2' },
      { name: 'pre [okproof:9.2]', file: 'src/other.txt', expect: 'stable' },
    ]),
  });
  try {
    runHead(r);
    const gate = ['gate', '--results', 'results.xml', '--require-red-first', '.okproof'];
    const missing = okproof(r.root, gate);
    assert.equal(missing.status, 1);
    assert.match(missing.out, /redfirst-9\.json is missing/);
    assert.equal(okproof(r.root, rfArgs(r)).status, 0);
    const ok = okproof(r.root, gate);
    assert.equal(ok.status, 0, ok.out);
    // A pull request may not commit the record: criteria-diff lists it with the other adversarial files.
    await writeFile(join(r.root, '.okproof', '9.md'), proof + '- [ ] another\n');
    const stale = okproof(r.root, gate);
    assert.equal(stale.status, 1);
    assert.match(stale.out, /redfirst-9\.json ignored: its criteriaHash does not match/);
  } finally {
    await cleanup(r);
  }
});

test('a record not produced by this CI job supplies nothing, and E4 under the policy needs red-first', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-rf-led-'));
  try {
    const proof = parseProof('## #9 Demo\n- [ ] feature changed\n- [ ] {pre} already true\n');
    await writeFile(join(dir, '9.md'), '## #9 Demo\n- [ ] feature changed\n- [ ] {pre} already true\n');
    const { criteriaHash } = await import('../src/verify/ledger.js');
    const body = (produced: object) => JSON.stringify({ version: 1, issue: '9', criteriaHash: criteriaHash(proof), produced, criteria: [{ id: '9.1', status: 'red-first' }] });
    // Not in CI: a bound record counts.
    await writeFile(join(dir, 'redfirst-9.json'), body({ runId: '', runAttempt: '' }));
    assert.deepEqual([...(await readRedFirst(dir, proof, { ci: false })).proven], ['9.1']);
    // In CI the record must carry this job's run id.
    const other = await readRedFirst(dir, proof, { ci: { runId: '77', runAttempt: '1' } });
    assert.equal(other.proven.size, 0);
    assert.match(other.ignored!, /not produced by this CI job/);
    const mine = await readRedFirst(dir, proof, { ci: { runId: '77', runAttempt: '1' } }).then(async () => {
      await writeFile(join(dir, 'redfirst-9.json'), body({ runId: '77', runAttempt: '1' }));
      return readRedFirst(dir, proof, { ci: { runId: '77', runAttempt: '1' } });
    });
    assert.deepEqual([...mine.proven], ['9.1']);
    assert.match((await redFirstFindings(dir, proof, { ci: { runId: '78', runAttempt: '1' } }))[0]!.message, /not produced by this CI job/);

    const outcomes: TestOutcome[] = [
      { title: 'a [okproof:9.1]', status: 'passed', assertions: 2 },
      { title: 'b [okproof:9.2]', status: 'passed', assertions: 2 },
    ];
    const ci = { resultsBound: true, proofMatchesBase: true };
    const withRecord = await readAdversarial(dir, proof, { ci: { runId: '77', runAttempt: '1' } });
    const on = buildLedger(proof, outcomes, { ci, adversarial: withRecord, requireRedFirst: true, minLevel: 4 });
    assert.equal(on.entries[0]!.level, 4);
    assert.equal(on.entries[0]!.redFirst, true);
    assert.equal(on.entries[1]!.redFirst, undefined);
    assert.equal(on.entries[1]!.level, 2, 'a pre criterion with no record only reaches the level its other evidence gives');
    // Without the record, the policy holds E4 back at E3 and says what is missing.
    const adv = new Map([['9.1', { byChange: true }]]);
    const off = buildLedger(proof, outcomes, { ci, adversarial: adv, requireRedFirst: true, minLevel: 4 });
    assert.equal(off.entries[0]!.level, 3);
    assert.equal(off.entries[0]!.verdict, 'insufficient');
    assert.match(off.entries[0]!.gaps![0]!, /prove it red-first/);
    // Without the policy, E4 is unchanged.
    assert.equal(buildLedger(proof, outcomes, { ci, adversarial: adv, minLevel: 4 }).entries[0]!.level, 4);
    // The new ledger field survives validation, and a non-boolean is refused.
    assert.equal(parseLedgerText(JSON.stringify(on)).ok, true);
    const bad = JSON.parse(JSON.stringify(on));
    bad.entries[0].redFirst = 'yes';
    assert.equal(parseLedgerText(JSON.stringify(bad)).ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the policy and the gate arguments know the red-first flag', () => {
  assert.equal(policyFromEnv({}).requireRedFirst, false);
  assert.equal(policyFromEnv({ OKPROOF_REQUIRE_RED_FIRST: '1' }).requireRedFirst, true);
  assert.equal(parseGateArgs(['--require-red-first']).requireRedFirst, true);
  assert.equal(parseGateArgs([]).requireRedFirst, false);
});
