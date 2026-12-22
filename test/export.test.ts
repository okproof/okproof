import { test } from 'node:test';
import assert from 'node:assert/strict';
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
