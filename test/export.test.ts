import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { csvCell, toCsv, toStats, toXray } from '../src/export.js';
import type { ReportRun } from '../src/report.js';

const ledger = (issue: string, verdicts: string[]) => ({
  issue,
  title: `Issue ${issue}`,
  proven: verdicts.every((v) => v === 'met'),
  run: { commit: 'a'.repeat(40), at: '2026-12-22T00:00:00Z' },
  entries: verdicts.map((verdict, i) => ({ id: `${issue}.${i + 1}`, text: `criterion ${i + 1}`, verdict, level: 2, required: 2, tests: verdict === 'untested' ? [] : [{ title: `=HYPERLINK("x") [okproof:${issue}.${i + 1}]`, status: 'passed', evidence: 'passed in 0.1s' }] })),
});
const runs = [
  { label: 'claude/ledger-1.json', ledger: ledger('1', ['met', 'met']) },
  { label: 'copilot/ledger-1.json', ledger: ledger('1', ['met', 'untested']) },
] as unknown as ReportRun[];

test('csv: one row per criterion and test, formula cells neutralised, quotes doubled', () => {
  assert.equal(csvCell('=1+1'), `"'=1+1"`);
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  const csv = toCsv(runs).split('\r\n');
  assert.match(csv[0]!, /^run,issue,issue_title,criterion/);
  assert.equal(csv.length, 1 + 4 + 1);
  assert.ok(csv.slice(1, -1).every((r) => !r.includes(',"=')), 'no cell starts with =');
});

test('xray: one test per criterion, status from the verdict, requirement key from the template', () => {
  const x = toXray(runs.slice(1), 'PROJ-{issue}') as { tests: Array<{ status: string; testInfo: { requirementKeys?: string[] } }> };
  assert.deepEqual(x.tests.map((t) => t.status), ['PASSED', 'TODO']);
  assert.deepEqual(x.tests[0]!.testInfo.requirementKeys, ['PROJ-1']);
});

test('stats: proof rate per folder', () => {
  const s = toStats(runs, (r) => r.label.split('/')[0]!);
  assert.deepEqual(s.map((g) => [g.group, g.rate, g.proven]), [['claude', 100, 1], ['copilot', 50, 0]]);
  assert.equal(s[1]!.byVerdict.untested, 1);
});

test('csv: a formula behind leading whitespace or a line break is neutralised too', () => {
  for (const v of [' =1+1', '\n=1+1', '|cmd', '%x']) assert.ok(csvCell(v).startsWith(`"'`), JSON.stringify(v));
  assert.equal(csvCell('plain'), '"plain"');
});

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const runExport = (...args: string[]) => spawnSync(process.execPath, [cli, 'export', ...args], { encoding: 'utf8' });

test('metadata preview explains included and excluded fields without exporting [okproof:130.1]', () => {
  const preview = runExport('--format', 'metadata', '--preview');
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(preview.stderr, '');
  assert.match(preview.stdout, /Included:.*runId.*verdict.*level/i);
  assert.match(preview.stdout, /Excluded:.*criterion text.*test names.*paths.*unknown/i);
  const doc = runExport('--help');
  assert.equal(doc.status, 0, doc.stderr);
  assert.match(doc.stdout, /--format metadata --preview/);
  const withInputs = runExport('--format', 'metadata', '--preview', 'not-a-ledger.json');
  assert.equal(withInputs.status, 2);
  assert.equal(withInputs.stdout, '');
  assert.doesNotMatch(withInputs.stderr, /not-a-ledger\.json/);
  const otherFormat = runExport('--format', 'csv', '--preview');
  assert.equal(otherFormat.status, 2);
  assert.equal(otherFormat.stdout, '');
});

test('metadata export contains only counts, levels and vetted run IDs [okproof:130.2]', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'okproof-metadata-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const one = join(dir, 'ledger-input-path-canary.json');
  const two = join(dir, 'ledger-legacy.json');
  const three = join(dir, 'ledger-unidentified.json');
  const four = join(dir, 'ledger-invalid.json');
  const file = join(dir, 'summary.json');
  const sensitive = {
    issue: 'issue-key-canary',
    title: 'issue-title-canary',
    proven: false,
    proof_sha256: 'proof-sha-canary',
    results_sha256: 'results-sha-canary',
    results: [{ path: '/private/results-path-canary.xml', sha256: 'digest-canary' }],
    incomplete: ['diagnostic-secret-canary'],
    build: { origin: 'https://build-origin-canary.example' },
    hidden: { accessToken: 'other-secret-canary' },
    run: { id: '12345.2', run_id: '12345', commit: 'a'.repeat(40), at: '2026-12-22T00:00:00Z', ref: 'refs/heads/branch-canary' },
    entries: [
      { id: 'criterion-id-canary', text: 'criterion-text-canary', verdict: 'met', level: 4, required: 2,
        tests: [{ title: 'test-name-canary', status: 'passed', file: '/private/test-path-canary.ts', evidence: '/private/evidence-path-canary.zip', hidden: 'nested-secret-canary' }] },
      { id: 'criteria-other-canary', text: 'second-criterion-canary', verdict: 'insufficient', level: 0, required: 3,
        reason: 'reason-canary', gaps: ['gap-canary'], tests: [] },
      { id: 'legacy-id-canary', text: 'legacy-criterion-canary', verdict: 'untested', tests: [] },
    ],
  };
  writeFileSync(one, JSON.stringify(sensitive));
  writeFileSync(two, JSON.stringify({ ...sensitive, run: { run_id: '9007199254740993' } }));
  writeFileSync(three, JSON.stringify({ ...sensitive, run: { id: '/private/run-id-canary', run_id: '12\nrun-id-canary' } }));
  writeFileSync(four, JSON.stringify({ ...sensitive, proven: true }));
  const actual = runExport('--format', 'metadata', one, two, three);
  assert.equal(actual.status, 0, actual.stderr);
  assert.equal(actual.stderr, '');
  assert.doesNotMatch(actual.stdout, /canary|2026-12-22|a{40}/);
  const counts = {
    proven: false,
    criteria: 3,
    byVerdict: { met: 1, failed: 0, unproven: 0, untested: 1, insufficient: 1, flaky: 0, partial: 0, 'wrong-build': 0 },
    byLevel: { E0: 1, E1: 0, E2: 0, E3: 0, E4: 1, unrecorded: 1 },
    byRequiredLevel: { E0: 0, E1: 0, E2: 1, E3: 1, E4: 0, unrecorded: 1 },
  };
  assert.deepEqual(JSON.parse(actual.stdout), {
    schema: 'okproof/metadata',
    schemaVersion: 1,
    ledgers: [{ runId: '12345.2', ...counts }, { runId: '9007199254740993', ...counts }, counts],
  });
  const written = runExport('--format', 'metadata', '--out', file, one, two, three);
  assert.equal(written.status, 0, written.stderr);
  assert.equal(written.stdout, '');
  assert.equal(readFileSync(file, 'utf8'), actual.stdout);
  const refused = runExport('--format', 'metadata', '--out', file, one, four);
  assert.equal(refused.status, 2);
  assert.equal(refused.stdout, '');
  assert.doesNotMatch(refused.stderr, /canary|ledger-invalid/);
  assert.equal(readFileSync(file, 'utf8'), actual.stdout, 'invalid input does not replace a prior export');

  for (const args of [[one, '--out'], ['--out', '', one], ['--requirement-key', 'PRIVATE-{issue}', one]]) {
    const invalid = runExport('--format', 'metadata', ...args);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, '');
  }
});

test('export remains explicit and full output formats retain their data [okproof:130.3]', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'okproof-full-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'ledger-1.json');
  writeFileSync(path, JSON.stringify({ ...ledger('1', ['met']), entries: [
    { id: '1.1', text: 'private criterion text', verdict: 'met', tests: [{ title: 'private test name', status: 'passed', file: 'private/test.ts' }] },
  ] }));
  assert.equal(runExport(path).status, 2);
  const csv = runExport('--format', 'csv', path);
  assert.equal(csv.status, 0, csv.stderr);
  assert.match(csv.stdout, /private criterion text.*private test name.*private\/test\.ts/);
  const xray = runExport('--format', 'xray', path);
  assert.equal(xray.status, 0, xray.stderr);
  assert.match(xray.stdout, /private criterion text/);
  assert.match(xray.stdout, /private test name/);
  const stats = runExport('--format', 'stats', path);
  assert.equal(stats.status, 0, stats.stderr);
  assert.deepEqual(JSON.parse(stats.stdout), {
    schema: 'okproof/stats', schemaVersion: 1,
    groups: [{ group: dir.split(/[/\\]/).at(-1), ledgers: 1, criteria: 1, met: 1, rate: 100, proven: 1, byVerdict: { met: 1 } }],
  });
});

test('metadata export finishes writing large piped JSON', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'okproof-metadata-large-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const count = 600;
  const data = JSON.stringify(ledger('1', ['met']));
  for (let i = 0; i < count; i++) writeFileSync(join(dir, `ledger-${i}.json`), data);
  const result = runExport('--format', 'metadata', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).ledgers.length, count);
});

test('metadata cannot be silently replaced by another explicit format', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'okproof-metadata-conflict-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, 'ledger-1.json');
  writeFileSync(input, JSON.stringify(ledger('1', ['met'])));
  const result = runExport('--format', 'metadata', '--format', 'csv', input);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
});


test('export rejects result-evaluation flags without applying them or writing a file', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'okproof-export-opts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, 'ledger-1.json');
  const out = join(dir, 'prior-export');
  writeFileSync(input, JSON.stringify(ledger('1', ['met'])));
  writeFileSync(out, 'existing export');
  for (const [format, flag, ...value] of [
    ['csv', '--min-level', 'E4'],
    ['xray', '--expect-commit', 'a'.repeat(40)],
    ['stats', '--baseline', '1'],
    ['metadata', '--lint'],
    ['metadata', '--tests', 'tests'],
    ['metadata', '--max-claims', '0'],
  ]) {
    const result = runExport('--format', format!, input, '--out', out, flag!, ...value);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), `Unknown option ${flag} for okproof export.`);
    assert.equal(readFileSync(out, 'utf8'), 'existing export');
  }
});
