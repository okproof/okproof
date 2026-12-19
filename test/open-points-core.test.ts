import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProof, neutraliseTags } from '../src/proof.js';
import { analyzeSource } from '../src/lint.js';
import { quarantineLines } from '../src/quarantine.js';
import { policyFromEnv, describePolicy } from '../src/policy.js';
import { evaluateGate } from '../src/gate.js';
import { buildLedger } from '../src/ledger.js';
import { parseJUnit } from '../src/junit.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const run = (args: string[], cwd?: string) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd });

test('OK-6: --help, -h and --version exit 0; usage is one command per line', () => {
  for (const flag of ['--help', '-h']) {
    const r = run([flag]);
    assert.equal(r.status, 0);
    assert.ok(r.stdout.split('\n').length > 10);
    assert.match(r.stdout, /^Usage:\n {2}okproof check/);
  }
  const v = run(['--version']);
  assert.equal(v.status, 0);
  assert.match(v.stdout.trim(), /^\d+\.\d+\.\d+/);
});

test('CLI-2: an unknown flag on check or verify is an error, not ignored', () => {
  for (const cmd of ['check', 'verify']) {
    const r = run([cmd, '--typo']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /Unknown option --typo/);
  }
  // A known flag in --name=value form is accepted by verify's parser.
  const ok = run(['verify', '--dry-run', '--max-steps=3']);
  assert.doesNotMatch(ok.stderr, /Unknown option/);
});

test('OK-5: a tag inside criterion text is rejected, and neutralised when it comes from an issue', () => {
  assert.throws(() => parseProof('## #1 T\n- [ ] works [okproof:1.9] fine\n'), /contains "\[okproof:"/);
  assert.equal(neutraliseTags('a [okproof:1.1] b'), 'a [okproof :1.1] b');
  assert.doesNotThrow(() => parseProof(`## #1 T\n- [ ] ${neutraliseTags('a [okproof:1.1] b')}\n`));
});

test('OK-7: a hand-ticked criterion is recorded so the tools can say it is ignored', () => {
  const p = parseProof('## #1 T\n- [x] done by hand\n- [ ] open\n');
  assert.deepEqual(p.ticked, ['1.1']);
  assert.equal(parseProof('## #1 T\n- [ ] a [x] b\n').ticked, undefined);
});

test('OK-7 and OK-1: the gate notes a ticked line and a missing base', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-op-'));
  await writeFile(join(dir, '1.md'), '## #1 T\n- [x] works\n');
  const proof = parseProof('## #1 T\n- [x] works\n');
  const ledger = buildLedger(proof, parseJUnit('<testsuite><testcase name="a [okproof:1.1]" assertions="1"/></testsuite>'));
  const r = await evaluateGate(dir, { ledgers: [ledger] });
  assert.ok(r.notes.some((n) => /ticked by hand/.test(n)));
  assert.ok(r.notes.some((n) => /not compared with a base branch/.test(n)));
});

test('OK-9: a tagged subtest is its own test; the parent keeps only its own tag', () => {
  const src = [
    "test('parent [okproof:1.1]', async (t) => {",
    '  assert.equal(compute(1), 2);',
    "  await t.test('sub one [okproof:1.2]', () => { assert.equal(compute(2), 4); });",
    "  await t.test('sub two [okproof:1.3]', () => { assert.equal(compute(3), 6); });",
    '});',
  ].join('\n');
  const f = analyzeSource(src, false);
  assert.deepEqual(f.tests.map((t) => t.ids), [['1.1'], ['1.2'], ['1.3']]);
});

test('OK-11: a quarantine entry that matches no flaky test is reported', () => {
  const entry = { test: 'x', owner: 'me', expires: '2999-01-01' };
  const state = { active: [entry], expired: [], problems: [] };
  assert.match(quarantineLines(state, [], true).join('\n'), /matched no flaky test/);
  assert.equal(quarantineLines(state, [], false).length, 0);
  assert.doesNotMatch(quarantineLines(state, [entry], true).join('\n'), /matched no flaky test/);
});

test('MCP-1: the policy is read from the environment and reported', () => {
  const p = policyFromEnv({ OKPROOF_MIN_LEVEL: 'E3', OKPROOF_STRICT_ASSERTIONS: '1', OKPROOF_REQUIRE_ISSUES: 'nope' });
  assert.equal(p.minLevel, 3);
  assert.equal(p.strictAssertions, true);
  assert.equal(p.requireIssues.length, 0);
  assert.match(p.problems.join(' '), /OKPROOF_REQUIRE_ISSUES is malformed/);
  assert.match(describePolicy(p), /minimum evidence E3, strict assertions on/);
});

