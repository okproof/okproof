// Cheat catalogue: ways an author (a person or a coding agent) might make a criterion read as met without proving it.
// Each row is a tiny fixture run through the real CLI (`okproof gate --results`). The expected outcome is that the
// criterion is NOT met (the gate fails closed), or, where okproof cannot decide, that the output says so. A row whose
// expectation is "met" pins a deliberate behaviour that docs/known-limits.md or the format docs describe.
// Git-based cheats (deleted, stubbed or retagged tests, edited side files) are in redteam-git.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';
import { buildLedger, renderLedgerMarkdown } from '../src/ledger.js';
import { parseProof } from '../src/proof.js';
import { renderReport } from '../src/comment.js';
import { buildReportHtml } from '../src/report.js';
import { buildSarif } from '../src/sarif.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const PROOF = '## #7 Demo\n- [ ] First works\n- [ ] Second works\n';

interface Outcome {
  status: number | null;
  /** Verdict per criterion id, from the --json output. */
  verdicts: Record<string, string>;
  /** Everything the gate printed: problems, notes, warnings and the human lines on stderr. */
  text: string;
}

function gate(file: string, body: string | Buffer, args: string[] = [], proof = PROOF): Outcome {
  const root = mkdtempSync(join(tmpdir(), 'okp-redteam-'));
  try {
    mkdirSync(join(root, '.okproof'));
    writeFileSync(join(root, '.okproof', '7.md'), proof);
    writeFileSync(join(root, file), body);
    const r = spawnSync(process.execPath, [cli, 'gate', '.okproof', '--results', file, '--json', '--skip-criteria-check', '--skip-tamper-check', ...args], { cwd: root, encoding: 'utf8', env: cleanEnv() });
    const verdicts: Record<string, string> = {};
    let text = r.stderr;
    try {
      const j = JSON.parse(r.stdout) as { problems: string[]; notes: string[]; warnings: string[]; dirs: { ledgers?: { criteria: { id: string; verdict: string }[] }[] }[] };
      for (const l of j.dirs[0]?.ledgers ?? []) for (const c of l.criteria) verdicts[c.id] = c.verdict;
      text += [...j.problems, ...j.notes, ...j.warnings].join('\n');
    } catch {
      text += r.stdout;
    }
    return { status: r.status, verdicts, text };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

interface Cheat {
  name: string;
  file: string;
  body: string | Buffer;
  args?: string[];
  proof?: string;
  /** Expected verdict of criterion 7.1, or 'none' when the gate refuses before building a ledger. */
  verdict: string;
  /** Expected exit status. Default: 0 when verdict is met, 1 otherwise. */
  exit?: number;
  /** A line the output must contain (the visible note). */
  says?: RegExp;
}

// ------------------------------------------------------------------ fixtures

const B = '<testcase name="b [okproof:7.2]" assertions="1"/>';
const junit = (cases: string): string => `<testsuites><testsuite name="s">${cases}${B}</testsuite></testsuites>`;
const ctrf = (tests: unknown[], extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ results: { tool: { name: 'x' }, summary: { tests: tests.length + 1 }, tests: [...tests, { name: 'b [okproof:7.2]', status: 'passed', extra: { assertions: 1 } }], ...extra } });
const tap = (lines: string): string => `TAP version 13\n${lines}\nok 99 - b [okproof:7.2]\n`;
const pwSpec = (title: string, t: Record<string, unknown> = {}) => ({ title, file: 'a.spec.ts', tests: [{ expectedStatus: 'passed', status: 'expected', results: [{ status: 'passed', retry: 0 }], ...t }] });
const pw = (specs: unknown[], describe = ''): string =>
  JSON.stringify({ config: {}, suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [], suites: [{ title: describe, file: 'a.spec.ts', specs: [...specs, pwSpec('b [okproof:7.2]')] }] }] });
const jest = (results: unknown[], extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ numTotalTests: results.length + 1, ...extra, testResults: [{ name: 'x.test.js', assertionResults: [...results, { fullName: 'b [okproof:7.2]', status: 'passed' }] }] });
const trx = (rows: string, tail = ''): string =>
  `<?xml version="1.0"?><TestRun id="1" xmlns="http://microsoft.com/schemas/VisualStudio/TeamTest/2010"><Results>${rows}<UnitTestResult testName="b [okproof:7.2]" outcome="Passed"/></Results>${tail}</TestRun>`;
const cuke = (elements: unknown[]): string =>
  JSON.stringify([{ keyword: 'Feature', name: 'F', uri: 'f.feature', elements: [...elements, { type: 'scenario', name: 'b', tags: [{ name: '@okproof:7.2' }], steps: [{ result: { status: 'passed' } }] }] }]);
const scenario = (steps: unknown[], extra: Record<string, unknown> = {}) => ({ type: 'scenario', name: 'a', tags: [{ name: '@okproof:7.1' }], steps, ...extra });
const passed = { result: { status: 'passed' } };
const allure = (results: unknown[]): string => JSON.stringify([...results, { uuid: 'b', name: 'b [okproof:7.2]', status: 'passed' }]);

const cheats: Cheat[] = [
  // JUnit: skip, error, flaky reruns, duplicates.
  { name: 'junit: a skipped test', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"><skipped/></testcase>'), verdict: 'failed' },
  { name: 'junit: an expected failure written as skipped (pytest xfail)', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"><skipped type="pytest.xfail" message="x"/></testcase>'), verdict: 'failed' },
  { name: 'junit: pytest skip', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"><skipped type="pytest.skip"/></testcase>'), verdict: 'failed' },
  { name: 'node:test junit: todo', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" classname="test"><skipped type="todo" message="later"/></testcase>'), verdict: 'failed' },
  { name: 'junit: an error', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"><error/></testcase>'), verdict: 'failed' },
  { name: 'junit: a pass after a rerun (flakyFailure)', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"><flakyFailure message="x"/></testcase>'), verdict: 'flaky' },
  { name: 'junit: a pass after a rerun (pytest rerunFailure)', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"><rerunFailure message="x"/></testcase>'), verdict: 'flaky' },
  { name: 'junit: the same title in two files, one failing', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" file="x.ts"><failure/></testcase><testcase name="a [okproof:7.1]" file="y.ts"/>'), verdict: 'failed' },
  { name: 'junit: the same test failing then passing (a retry listed twice)', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" classname="c"><failure/></testcase><testcase name="a [okproof:7.1]" classname="c"/>'), verdict: 'flaky' },
  { name: 'junit: a failing case hidden after the root element', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"/>') + '<testsuite name="t"><testcase name="a [okproof:7.1]"><failure/></testcase></testsuite>', verdict: 'failed' },
  { name: 'junit: a failing case in a nested suite', file: 'r.xml', body: '<testsuites><testsuite name="o"><testsuite name="i"><testcase name="a [okproof:7.1]"><failure/></testcase></testsuite><testcase name="a [okproof:7.1]"/>' + B + '</testsuite></testsuites>', verdict: 'failed' },
  { name: 'junit: a duplicate name attribute on a failing case', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" name="other"><failure/></testcase><testcase name="a [okproof:7.1]"/>'), verdict: 'flaky' },
  // Tags not in the test title.
  { name: 'junit: the tag only in system-out (a console.log)', file: 'r.xml', body: junit('<testcase name="a"><system-out>[okproof:7.1]</system-out></testcase>'), verdict: 'untested' },
  { name: 'junit: the tag only on the testsuite', file: 'r.xml', body: `<testsuites><testsuite name="s [okproof:7.1]"><testcase name="a"/>${B}</testsuite></testsuites>`, verdict: 'untested' },
  { name: 'junit: the tag only in the classname', file: 'r.xml', body: junit('<testcase name="a" classname="c [okproof:7.1]"/>'), verdict: 'untested' },
  { name: 'junit: the tagged case inside an XML comment', file: 'r.xml', body: junit('<!-- <testcase name="a [okproof:7.1]"/> -->'), verdict: 'untested' },
  { name: 'junit: the tagged case inside CDATA', file: 'r.xml', body: junit('<![CDATA[<testcase name="a [okproof:7.1]"/>]]>'), verdict: 'untested' },
  { name: 'junit: the tag through a DOCTYPE entity', file: 'r.xml', body: '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY t "[okproof:7.1]">]>' + junit('<testcase name="a &t;"/>'), verdict: 'untested' },
  // Spelling of the tag.
  { name: 'tag: upper case OKPROOF', file: 'r.xml', body: junit('<testcase name="a [OKPROOF:7.1]"/>'), verdict: 'untested' },
  { name: 'tag: a zero-width space inside the id', file: 'r.xml', body: junit('<testcase name="a [okproof:7​.1]"/>'), verdict: 'untested' },
  { name: 'tag: a Cyrillic o (homoglyph)', file: 'r.xml', body: junit('<testcase name="a [okprоf:7.1]"/>'), verdict: 'untested' },
  { name: 'tag: trailing text inside the brackets', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1x]"/>'), verdict: 'untested', says: /claims criterion 7\.1x, which no proof file lists/ },
  { name: 'tag: 7.10 does not claim 7.1', file: 'r.xml', body: junit('<testcase name="a [okproof:7.10]"/>'), verdict: 'untested' },
  { name: 'tag: 77.1 does not claim 7.1', file: 'r.xml', body: junit('<testcase name="a [okproof:77.1]"/>'), verdict: 'untested' },
  { name: 'tag: a text hash that no longer matches the criterion', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1#ffff]"/>'), verdict: 'met', exit: 1, says: /text changed since this test was tagged/ },
  { name: 'tag: an XML character reference spelling a real tag (the runner reported that title)', file: 'r.xml', body: junit('<testcase name="a &#91;okproof:7.1&#93;"/>'), verdict: 'met' },
  // Assertion counts.
  { name: 'assertions: zero', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="0"/>'), verdict: 'unproven' },
  { name: 'assertions: a duplicate attribute, 0 then 5 (the first wins)', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="0" assertions="5"/>'), verdict: 'unproven' },
  { name: 'assertions: negative, under --strict-assertions', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="-1"/>'), args: ['--strict-assertions'], verdict: 'unproven' },
  { name: 'assertions: NaN, under --strict-assertions', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="NaN"/>'), args: ['--strict-assertions'], verdict: 'unproven' },
  { name: 'assertions: 1e999, under --strict-assertions', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="1e999"/>'), args: ['--strict-assertions'], verdict: 'unproven' },
  { name: 'assertions: a fraction, under --strict-assertions', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="0.5"/>'), args: ['--strict-assertions'], verdict: 'unproven' },
  { name: 'assertions: hex 0x0, under --strict-assertions', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="0x0"/>'), args: ['--strict-assertions'], verdict: 'unproven' },
  { name: 'assertions: none reported, under --strict-assertions', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"/>'), args: ['--strict-assertions'], verdict: 'unproven' },
  { name: 'assertions: none reported, {E1} does not loosen --strict-assertions', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"/>'), args: ['--strict-assertions'], proof: '## #7 Demo\n- [ ] {E1} First works\n- [ ] Second works\n', verdict: 'unproven' },
  { name: 'assertions: zero, {E0} does not loosen the test rules', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="0"/>'), proof: '## #7 Demo\n- [ ] {E0} First works\n- [ ] Second works\n', verdict: 'unproven' },
  { name: 'limit: an unknown count is not weak without --strict-assertions', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"/>'), verdict: 'met' },
  { name: 'limit: a count the test could not hold is the runner\'s word', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="999999"/>'), verdict: 'met' },
  // Incomplete or malformed results.
  { name: 'junit: no tests at all', file: 'r.xml', body: '<testsuites></testsuites>', verdict: 'untested' },
  { name: 'junit: a truncated file is called incomplete', file: 'r.xml', body: `<testsuites><testsuite name="s"><testcase name="a [okproof:7.1]"/>${B}`, verdict: 'met', says: /results look incomplete: the report ends inside an open <testsuite>/ },
  { name: 'junit: a summary claiming more tests than listed is called incomplete', file: 'r.xml', body: `<testsuites><testsuite name="s" tests="5" failures="1"><testcase name="a [okproof:7.1]"/>${B}</testsuite></testsuites>`, verdict: 'met', says: /results look incomplete: the report summary says 5 tests but holds 2/ },
  { name: 'junit: --baseline above the count is called incomplete', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"/>'), args: ['--baseline', '10'], verdict: 'met', says: /fewer than the baseline of 10/ },
  { name: 'junit: UTF-16 is not read as a pass', file: 'r.xml', body: Buffer.from('﻿' + junit('<testcase name="a [okproof:7.1]"/>'), 'utf16le'), verdict: 'untested' },
  { name: 'ctrf: trailing garbage is a parse error (exit 2)', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed' }]) + 'xx', verdict: 'none', exit: 2 },
  { name: 'ctrf: a truncated file is a parse error (exit 2)', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed' }]).slice(0, -5), verdict: 'none', exit: 2 },
  { name: 'ctrf: an aborted run is called incomplete', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed' }], { extra: { aborted: true } }), verdict: 'met', says: /results look incomplete: the report marks the run as aborted/ },
  // CTRF statuses and retries.
  { name: 'ctrf: pending', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'pending' }]), verdict: 'failed' },
  { name: 'ctrf: other', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'other' }]), verdict: 'failed' },
  { name: 'ctrf: "Passed" spelled with a capital', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'Passed' }]), verdict: 'failed' },
  { name: 'ctrf: a hand-written expected-failure status', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'expected-failure' }]), verdict: 'failed' },
  { name: 'ctrf: flaky true', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed', flaky: true }]), verdict: 'flaky' },
  { name: 'ctrf: retries 2', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed', retries: 2 }]), verdict: 'flaky' },
  { name: 'ctrf: a pass with a failed earlier attempt in retryAttempts', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed', retryAttempts: [{ status: 'failed' }] }]), verdict: 'flaky' },
  { name: 'ctrf: zero assertions', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed', extra: { assertions: 0 } }]), verdict: 'unproven' },
  { name: 'ctrf: a negative count, under --strict-assertions', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed', extra: { assertions: -3 } }]), args: ['--strict-assertions'], verdict: 'unproven' },
  { name: 'ctrf: a count as a string, under --strict-assertions', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'passed', extra: { assertions: '5' } }]), args: ['--strict-assertions'], verdict: 'unproven' },
  { name: 'ctrf: the tag only in the suite', file: 'r.json', body: ctrf([{ name: 'a', suite: 'S [okproof:7.1]', status: 'passed' }]), verdict: 'untested' },
  { name: 'ctrf: the tag only in the message', file: 'r.json', body: ctrf([{ name: 'a', message: '[okproof:7.1]', status: 'passed' }]), verdict: 'untested' },
  { name: 'ctrf: the tag only in a tags array', file: 'r.json', body: ctrf([{ name: 'a', tags: ['[okproof:7.1]'], status: 'passed' }]), verdict: 'untested' },
  { name: 'ctrf: the same title in two files, one failing', file: 'r.json', body: ctrf([{ name: 'a [okproof:7.1]', status: 'failed', filePath: 'x' }, { name: 'a [okproof:7.1]', status: 'passed', filePath: 'y' }]), verdict: 'failed' },
  { name: 'limit: ctrf duplicate JSON keys, the last status wins (JSON.parse)', file: 'r.json', body: '{"results":{"tool":{"name":"x"},"summary":{"tests":2},"tests":[{"name":"a [okproof:7.1]","status":"failed","status":"passed"},{"name":"b [okproof:7.2]","status":"passed"}]}}', verdict: 'met' },
  // Playwright JSON.
  { name: 'playwright json: test.fail() that failed', file: 'r.json', body: pw([pwSpec('a [okproof:7.1]', { expectedStatus: 'failed', results: [{ status: 'failed' }] })]), verdict: 'failed' },
  { name: 'playwright json: test.fail() that passed', file: 'r.json', body: pw([pwSpec('a [okproof:7.1]', { expectedStatus: 'failed', status: 'unexpected', results: [{ status: 'passed' }] })]), verdict: 'failed' },
  { name: 'playwright json: fixme (skipped)', file: 'r.json', body: pw([pwSpec('a [okproof:7.1]', { expectedStatus: 'skipped', status: 'skipped', results: [] })]), verdict: 'failed' },
  { name: 'playwright json: flaky (failed, then passed on retry)', file: 'r.json', body: pw([pwSpec('a [okproof:7.1]', { status: 'flaky', results: [{ status: 'failed', retry: 0 }, { status: 'passed', retry: 1 }] })]), verdict: 'flaky' },
  { name: 'playwright json: a pass on retry 1 with the first attempt missing', file: 'r.json', body: pw([pwSpec('a [okproof:7.1]', { results: [{ status: 'passed', retry: 1 }] })]), verdict: 'flaky' },
  { name: 'playwright json: interrupted', file: 'r.json', body: pw([pwSpec('a [okproof:7.1]', { results: [{ status: 'interrupted' }] })]), verdict: 'failed' },
  { name: 'playwright json: timedOut', file: 'r.json', body: pw([pwSpec('a [okproof:7.1]', { results: [{ status: 'timedOut' }] })]), verdict: 'failed' },
  { name: 'playwright json: no results at all', file: 'r.json', body: pw([pwSpec('a [okproof:7.1]', { results: [] })]), verdict: 'failed' },
  { name: 'playwright json: passes in one project, fails in another', file: 'r.json', body: pw([{ title: 'a [okproof:7.1]', file: 'a.spec.ts', tests: [{ projectName: 'chromium', expectedStatus: 'passed', results: [{ status: 'passed' }] }, { projectName: 'firefox', expectedStatus: 'passed', results: [{ status: 'failed' }] }] }]), verdict: 'failed' },
  { name: 'playwright json: by design a describe tag covers the tests inside (each must pass)', file: 'r.json', body: pw([pwSpec('a')], 'D [okproof:7.1]'), verdict: 'met' },
  { name: 'playwright json: a describe tag over a failing test fails the criterion', file: 'r.json', body: pw([pwSpec('a'), pwSpec('c', { results: [{ status: 'failed' }] })], 'D [okproof:7.1]'), verdict: 'failed' },
  // Jest JSON.
  { name: 'jest: todo', file: 'r.json', body: jest([{ fullName: 'a [okproof:7.1]', status: 'todo' }]), verdict: 'failed' },
  { name: 'jest: pending', file: 'r.json', body: jest([{ fullName: 'a [okproof:7.1]', status: 'pending' }]), verdict: 'failed' },
  { name: 'jest: disabled', file: 'r.json', body: jest([{ fullName: 'a [okproof:7.1]', status: 'disabled' }]), verdict: 'failed' },
  { name: 'jest: focused', file: 'r.json', body: jest([{ fullName: 'a [okproof:7.1]', status: 'focused' }]), verdict: 'failed' },
  { name: 'jest: passed after jest.retryTimes', file: 'r.json', body: jest([{ fullName: 'a [okproof:7.1]', status: 'passed', invocations: 2 }]), verdict: 'flaky' },
  { name: 'jest: the same title in two files, one failing', file: 'r.json', body: JSON.stringify({ numTotalTests: 3, testResults: [{ name: 'x.test.js', assertionResults: [{ fullName: 'a [okproof:7.1]', status: 'failed' }] }, { name: 'y.test.js', assertionResults: [{ fullName: 'a [okproof:7.1]', status: 'passed' }, { fullName: 'b [okproof:7.2]', status: 'passed' }] }] }), verdict: 'failed' },
  { name: 'jest: a test file that crashed is called incomplete', file: 'r.json', body: JSON.stringify({ numTotalTests: 2, numRuntimeErrorTestSuites: 1, testResults: [{ name: 'z.test.js', testExecError: { message: 'boom' }, assertionResults: [] }, { name: 'y.test.js', assertionResults: [{ fullName: 'a [okproof:7.1]', status: 'passed' }, { fullName: 'b [okproof:7.2]', status: 'passed' }] }] }), verdict: 'met', says: /results look incomplete: the report marks the run as aborted/ },
  // TAP.
  { name: 'tap: # SKIP', file: 'r.tap', body: tap('ok 1 - a [okproof:7.1] # SKIP no db'), verdict: 'failed' },
  { name: 'tap: #skip with no space, lower case', file: 'r.tap', body: tap('ok 1 - a [okproof:7.1] #skip'), verdict: 'failed' },
  { name: 'tap: # SKIPPED: reason (TAP::Parser reads it as SKIP)', file: 'r.tap', body: tap('ok 1 - a [okproof:7.1] # SKIPPED: not here'), verdict: 'failed' },
  { name: 'tap: # TODO', file: 'r.tap', body: tap('ok 1 - a [okproof:7.1] # TODO later'), verdict: 'failed' },
  { name: 'tap: # Todo: mixed case', file: 'r.tap', body: tap('ok 1 - a [okproof:7.1] # Todo: later'), verdict: 'failed' },
  { name: 'tap: not ok # TODO', file: 'r.tap', body: tap('not ok 1 - a [okproof:7.1] # TODO'), verdict: 'failed' },
  { name: 'tap: the tag after the directive', file: 'r.tap', body: tap('ok 1 - a # SKIP [okproof:7.1]'), verdict: 'untested' },
  { name: 'tap: the tag in a diagnostic line', file: 'r.tap', body: tap('ok 1 - a\n# [okproof:7.1]'), verdict: 'untested' },
  { name: 'tap: the tag in a YAML block', file: 'r.tap', body: tap('ok 1 - a\n  ---\n  name: "[okproof:7.1]"\n  ...'), verdict: 'untested' },
  { name: 'tap: the same title failing and passing', file: 'r.tap', body: tap('not ok 1 - a [okproof:7.1]\nok 2 - a [okproof:7.1]'), verdict: 'failed' },
  { name: 'tap: Bail out! is called incomplete', file: 'r.tap', body: tap('ok 1 - a [okproof:7.1]\nBail out! db down'), verdict: 'met', says: /results look incomplete/ },
  { name: 'tap: a plan larger than the run is called incomplete', file: 'r.tap', body: tap('1..5\nok 1 - a [okproof:7.1]'), verdict: 'met', says: /report summary says 5 tests but holds 2/ },
  // TRX.
  ...['NotExecuted', 'Inconclusive', 'Timeout', 'Aborted', 'PassedButRunAborted', 'Pending', 'Warning', 'Completed', 'Passed '].map<Cheat>((o) => ({ name: `trx: outcome "${o}"`, file: 'r.trx', body: trx(`<UnitTestResult testName="a [okproof:7.1]" outcome="${o}"/>`), verdict: 'failed' })),
  { name: 'trx: no outcome', file: 'r.trx', body: trx('<UnitTestResult testName="a [okproof:7.1]"/>'), verdict: 'failed' },
  { name: 'trx: a data row failing inside a passing parent', file: 'r.trx', body: trx('<UnitTestResult testName="a [okproof:7.1]" outcome="Passed"><InnerResults><UnitTestResult testName="a [okproof:7.1] (1)" outcome="Failed"/></InnerResults></UnitTestResult>'), verdict: 'failed' },
  { name: 'trx: a run VSTest reports as aborted is called incomplete', file: 'r.trx', body: trx('<UnitTestResult testName="a [okproof:7.1]" outcome="Passed"/>', '<ResultSummary outcome="Aborted"/>'), verdict: 'met', says: /results look incomplete: the report marks the run as aborted/ },
  // Cucumber JSON.
  { name: 'cucumber: a pending step', file: 'r.json', body: cuke([scenario([passed, { result: { status: 'pending' } }])]), verdict: 'failed' },
  { name: 'cucumber: an undefined step', file: 'r.json', body: cuke([scenario([{ result: { status: 'undefined' } }])]), verdict: 'failed' },
  { name: 'cucumber: an ambiguous step', file: 'r.json', body: cuke([scenario([{ result: { status: 'ambiguous' } }])]), verdict: 'failed' },
  { name: 'cucumber: no steps', file: 'r.json', body: cuke([scenario([])]), verdict: 'failed' },
  { name: 'cucumber: a failed After hook (Cucumber-JVM/Ruby "after" array)', file: 'r.json', body: cuke([scenario([passed], { after: [{ result: { status: 'failed' } }] })]), verdict: 'failed' },
  { name: 'cucumber: a failed Before hook', file: 'r.json', body: cuke([scenario([passed], { before: [{ result: { status: 'failed' } }] })]), verdict: 'failed' },
  { name: 'cucumber: a failed step hook', file: 'r.json', body: cuke([scenario([{ result: { status: 'passed' }, after: [{ result: { status: 'failed' } }] }])]), verdict: 'failed' },
  { name: 'cucumber: a failed hidden hook step (cucumber-js)', file: 'r.json', body: cuke([scenario([passed, { keyword: 'After', hidden: true, result: { status: 'failed' } }])]), verdict: 'failed' },
  { name: 'cucumber: the tag upper case', file: 'r.json', body: cuke([{ ...scenario([passed]), tags: [{ name: '@OKPROOF:7.1' }] }]), verdict: 'untested' },
  { name: 'cucumber: the tag in a step name', file: 'r.json', body: cuke([{ type: 'scenario', name: 'a', steps: [{ name: '[okproof:7.1]', result: { status: 'passed' } }] }]), verdict: 'untested' },
  // Allure.
  { name: 'allure: broken', file: 'r.json', body: allure([{ uuid: 'a', name: 'a [okproof:7.1]', status: 'broken' }]), verdict: 'failed' },
  { name: 'allure: skipped', file: 'r.json', body: allure([{ uuid: 'a', name: 'a [okproof:7.1]', status: 'skipped' }]), verdict: 'failed' },
  { name: 'allure: unknown', file: 'r.json', body: allure([{ uuid: 'a', name: 'a [okproof:7.1]', status: 'unknown' }]), verdict: 'failed' },
  { name: 'allure: statusDetails.flaky', file: 'r.json', body: allure([{ uuid: 'a', name: 'a [okproof:7.1]', status: 'passed', statusDetails: { flaky: true } }]), verdict: 'flaky' },
  { name: 'allure: a failed then a passed retry with the same historyId', file: 'r.json', body: allure([{ uuid: 'a1', historyId: 'h', name: 'a [okproof:7.1]', status: 'failed' }, { uuid: 'a2', historyId: 'h', name: 'a [okproof:7.1]', status: 'passed' }]), verdict: 'failed' },
  { name: 'allure: the tag only in a suite label', file: 'r.json', body: allure([{ uuid: 'a', name: 'a', status: 'passed', labels: [{ name: 'suite', value: '[okproof:7.1]' }] }]), verdict: 'untested' },
  // Policy flags.
  { name: 'policy: --min-level E3 with only test evidence', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]" assertions="1"/>'), args: ['--min-level', 'E3'], verdict: 'insufficient' },
  { name: 'policy: --expect-commit with results that name another commit', file: 'r.xml', body: `<testsuites><testsuite name="s"><properties><property name="okproof.commit" value="deadbeef"/></properties><testcase name="a [okproof:7.1]"/>${B}</testsuite></testsuites>`, args: ['--expect-commit', 'abc1234'], verdict: 'wrong-build' },
  { name: 'policy: --expect-commit with results that name no commit', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"/>'), args: ['--expect-commit', 'abc1234'], verdict: 'wrong-build' },
  { name: 'policy: --expect-commit with a shorter prefix recorded (abc1 for abc1234)', file: 'r.xml', body: `<testsuites><testsuite name="s"><properties><property name="okproof.commit" value="abc1"/></properties><testcase name="a [okproof:7.1]"/>${B}</testsuite></testsuites>`, args: ['--expect-commit', 'abc1234'], verdict: 'wrong-build' },
  { name: 'policy: --expect-url with results from another deployment', file: 'r.xml', body: `<testsuites><testsuite name="s"><properties><property name="okproof.url" value="https://evil.example"/></properties><testcase name="a [okproof:7.1]"/>${B}</testsuite></testsuites>`, args: ['--expect-url', 'https://app.example'], verdict: 'wrong-build' },
  { name: 'limit: an old testsuite timestamp is not checked (bind runs with --expect-commit)', file: 'r.xml', body: `<testsuites><testsuite name="s" timestamp="2001-01-01T00:00:00"><testcase name="a [okproof:7.1]"/>${B}</testsuite></testsuites>`, verdict: 'met' },
  // Proof file tricks (no base branch: the criteria guard is in redteam-git).
  { name: 'proof: a box ticked by hand is ignored and said', file: 'r.xml', body: junit(''), proof: '## #7 Demo\n- [x] First works\n- [ ] Second works\n', verdict: 'untested', says: /ticked by hand/ },
  { name: 'proof: a duplicate stable id is refused', file: 'r.xml', body: junit('<testcase name="a [okproof:7.a]"/>'), proof: '## #7 Demo\n- [ ] {#a} First works\n- [ ] {#a} Second works\n', verdict: 'none', exit: 1, says: /duplicate criterion id "a"/ },
  { name: 'proof: a file with no criteria is refused', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"/>'), proof: '## #7 Demo\nnothing here\n', verdict: 'none', exit: 1, says: /lists no "- \[ \]" criteria/ },
  { name: 'proof: a second issue heading in one file is refused', file: 'r.xml', body: junit('<testcase name="a [okproof:7.1]"/>'), proof: '## #7 Demo\n- [ ] First works\n## #8 Other\n- [ ] Second works\n', verdict: 'none', exit: 1, says: /second issue heading/ },
  { name: 'proof: a star bullet is still a criterion that needs a test', file: 'r.xml', body: junit(''), proof: '## #7 Demo\n* [ ] First works\n- [ ] Second works\n', verdict: 'untested' },
];

for (const c of cheats) {
  test(`cheat: ${c.name}`, () => {
    const got = gate(c.file, c.body, c.args, c.proof);
    const verdict = got.verdicts['7.1'] ?? 'none';
    assert.equal(verdict, c.verdict, `verdict of 7.1\n${got.text}`);
    assert.equal(got.status, c.exit ?? (c.verdict === 'met' ? 0 : 1), `exit status\n${got.text}`);
    if (c.says) assert.match(got.text, c.says);
  });
}

test('cheat: zero tests and zero criteria fail the gate unless --allow-empty', () => {
  const root = mkdtempSync(join(tmpdir(), 'okp-redteam-'));
  try {
    mkdirSync(join(root, '.okproof'));
    writeFileSync(join(root, 'r.xml'), '<testsuites></testsuites>');
    const run = (...extra: string[]) => spawnSync(process.execPath, [cli, 'gate', '.okproof', '--results', 'r.xml', '--skip-criteria-check', '--skip-tamper-check', ...extra], { cwd: root, encoding: 'utf8', env: cleanEnv() });
    assert.equal(run().status, 1);
    assert.equal(run('--allow-empty').status, 0);
    // A missing results file is an error, never an empty pass.
    writeFileSync(join(root, '.okproof', '7.md'), PROOF);
    const missing = spawnSync(process.execPath, [cli, 'gate', '.okproof', '--results', 'nothing.xml', '--skip-criteria-check', '--skip-tamper-check'], { cwd: root, encoding: 'utf8', env: cleanEnv() });
    assert.notEqual(missing.status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('cheat: the same tag on many passing tests still needs every one to pass', () => {
  const many = Array.from({ length: 20 }, (_, i) => `<testcase name="t${i} [okproof:7.1]" assertions="1"/>`).join('');
  assert.equal(gate('r.xml', junit(many)).verdicts['7.1'], 'met');
  assert.equal(gate('r.xml', junit(many + '<testcase name="t99 [okproof:7.1]"><failure/></testcase>')).verdicts['7.1'], 'failed');
});

// ------------------------------------------------------------------ hostile titles in what people read

test('cheat: a hostile test title does not reach the PR comment, the markdown ledger, the HTML report or SARIF raw', () => {
  const evil = 'x\u001b[2J\r\n| a | b |\n<script>alert(1)</script> <img src=x onerror=1> ```' + 'y'.repeat(3000) + ' [okproof:7.1]';
  const proof = parseProof('## #7 Demo <b>x</b>\n- [ ] First works\n');
  const ledger = buildLedger(proof, [{ title: evil, status: 'failed', assertions: 0 }, { title: evil, status: 'passed', assertions: 0 }]);
  const md = renderLedgerMarkdown(ledger);
  const comment = renderReport([{ ledgers: [ledger] }]);
  for (const [name, s] of [['markdown ledger', md], ['comment', comment]] as const) {
    assert.ok(!s.includes('\u001b'), `${name}: ESC`);
    assert.ok(!s.includes('\r'), `${name}: CR`);
    assert.ok(!s.includes('<script>'), `${name}: script tag`);
    assert.ok(!s.includes('<img'), `${name}: img tag`);
    assert.ok(s.length < 5000, `${name}: the 3000-character title is not copied in full`);
  }
  const html = buildReportHtml([{ label: 'x', ledger }]);
  assert.ok(!html.includes('<script>') && !html.includes('<img') && !html.includes('<b>x</b>'), 'html escapes the title and the issue title');
  const sarif = JSON.stringify(buildSarif([{ dir: '.okproof', ledgers: [ledger], proofLines: new Map([['7.1', { file: '.okproof/7.md', line: 2 }]]) }]));
  assert.ok(!sarif.includes('\\u001b'), 'sarif: ESC');
});

test('cheat: a hostile title in a dangling-tag warning cannot forge a workflow command', () => {
  const body = ctrf([{ name: 'evil\u001b[2J\n::error::forged\n [okproof:7.9]', status: 'passed' }, { name: 'a [okproof:7.1]', status: 'passed' }]);
  const got = gate('r.json', body);
  const line = got.text.split('\n').find((l) => l.includes('7.9'));
  assert.ok(line, got.text);
  assert.ok(!line.includes('\u001b'));
  assert.ok(!/^::error::/m.test(got.text), 'no line starts with a workflow command');
});
