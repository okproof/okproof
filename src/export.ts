// okproof export: ledger files in formats other tools read.
//
//   csv    the traceability matrix an auditor asks for: requirement, criterion, verdict, evidence level, test, run.
//          One row per criterion and test (a criterion with no test gets one row). Cells that a spreadsheet would run as a
//          formula are prefixed with a quote, so a test title cannot execute in Excel.
//   xray   Xray (Jira) JSON test-execution import: one test per criterion, its status from the verdict, and the issue as
//          the requirement key when --requirement-key gives a template such as "PROJ-{issue}".
//   stats  proof rate per group of ledgers. A group is the folder the ledgers came from, so artifacts kept one folder
//          per agent, model or team (runs/claude/..., runs/copilot/...) give a rate per agent.
//
// The verdicts are the ones in the ledgers; nothing is re-judged. Ledgers are validated as `okproof report` does.
import { dirname } from 'node:path';
import { errorMessage } from './errors.js';
import type { Ledger, LedgerEntry } from './ledger.js';
import { readRuns, type ReportRun } from './report.js';
import { safeWriteFile } from './safe-write.js';

export const EXPORT_FORMATS = ['csv', 'xray', 'stats'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

const runOf = (l: Ledger): { commit: string; at: string } => ({
  commit: l.run?.commit ?? l.run?.sha ?? '',
  at: l.run?.at ?? l.run?.timestamp ?? '',
});

/** A CSV cell: quoted, quotes doubled, and a leading = + - @ | % or whitespace neutralised (CSV formula injection; some spreadsheets trim before evaluating). */
export function csvCell(value: unknown): string {
  let s = value === undefined || value === null ? '' : String(value);
  if (/^[\s=+\-@|%]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const level = (n: number | undefined): string => (n === undefined ? '' : `E${n}`);

export function toCsv(runs: ReportRun[]): string {
  const head = ['run', 'issue', 'issue_title', 'criterion', 'criterion_text', 'verdict', 'level', 'required', 'test', 'test_status', 'test_file', 'evidence', 'commit', 'run_at'];
  const rows: string[] = [head.join(',')];
  for (const { label, ledger } of runs) {
    const { commit, at } = runOf(ledger);
    for (const e of ledger.entries) {
      const base = [label, ledger.issue, ledger.title, e.id, e.text, e.verdict, level(e.level), level(e.required)];
      const tests = e.tests.length > 0 ? e.tests : [undefined];
      for (const t of tests) rows.push([...base, t?.title, t?.status, t?.file, t?.evidence, commit, at].map(csvCell).join(','));
    }
  }
  return rows.join('\r\n') + '\r\n';
}

/** Xray's test statuses: a met criterion passed; anything else failed, except untested, which is TODO. */
function xrayStatus(e: LedgerEntry): string {
  return e.verdict === 'met' ? 'PASSED' : e.verdict === 'untested' ? 'TODO' : 'FAILED';
}

export function toXray(runs: ReportRun[], requirementKey?: string): Record<string, unknown> {
  const tests = runs.flatMap(({ ledger }) =>
    ledger.entries.map((e) => ({
      testInfo: {
        summary: `${e.id} ${e.text}`.slice(0, 255),
        type: 'Generic',
        definition: `okproof:${e.id}`,
        ...(requirementKey ? { requirementKeys: [requirementKey.split('{issue}').join(ledger.issue)] } : {}),
      },
      status: xrayStatus(e),
      comment: `okproof verdict: ${e.verdict}${e.level !== undefined ? `, evidence ${level(e.level)} of ${level(e.required)}` : ''}${e.tests.length ? `; tests: ${e.tests.map((t) => `${t.title} (${t.status})`).join('; ')}` : ''}`.slice(0, 4000),
    })),
  );
  const first = runs[0] ? runOf(runs[0].ledger) : { commit: '', at: '' };
  return { info: { summary: 'okproof acceptance criteria', description: 'Exported by okproof export --format xray', ...(first.commit ? { revision: first.commit } : {}) }, tests };
}

export interface GroupStats {
  group: string;
  ledgers: number;
  criteria: number;
  met: number;
  /** Share of criteria met, 0 to 100, one decimal. */
  rate: number;
  /** Ledgers in which every criterion was met. */
  proven: number;
  byVerdict: Record<string, number>;
}

export function toStats(runs: ReportRun[], groupOf: (r: ReportRun) => string): GroupStats[] {
  const groups = new Map<string, GroupStats>();
  for (const r of runs) {
    const name = groupOf(r);
    const g = groups.get(name) ?? { group: name, ledgers: 0, criteria: 0, met: 0, rate: 0, proven: 0, byVerdict: {} };
    g.ledgers++;
    if (r.ledger.proven) g.proven++;
    for (const e of r.ledger.entries) {
      g.criteria++;
      if (e.verdict === 'met') g.met++;
      g.byVerdict[e.verdict] = (g.byVerdict[e.verdict] ?? 0) + 1;
    }
    groups.set(name, g);
  }
  return [...groups.values()].map((g) => ({ ...g, rate: g.criteria === 0 ? 0 : Math.round((1000 * g.met) / g.criteria) / 10 })).sort((a, b) => a.group.localeCompare(b.group));
}

/** `okproof export --format csv|xray|stats [--out file] [--requirement-key "PROJ-{issue}"] <ledger.json|dir>...` */
export async function runExportCommand(args: string[]): Promise<number> {
  let format: ExportFormat | undefined;
  let out: string | undefined;
  let requirementKey: string | undefined;
  const inputs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--format') {
      const f = args[++i] ?? '';
      if (!(EXPORT_FORMATS as readonly string[]).includes(f)) {
        console.error(`--format must be one of ${EXPORT_FORMATS.join(', ')}.`);
        return 2;
      }
      format = f as ExportFormat;
    } else if (a === '--out') out = args[++i];
    else if (a === '--requirement-key') requirementKey = args[++i];
    else if (a.startsWith('-')) {
      console.error(`Unknown option ${a} for okproof export.`);
      return 2;
    } else inputs.push(a);
  }
  if (!format || inputs.length === 0) {
    console.error('Usage: okproof export --format csv|xray|stats [--out file] [--requirement-key "PROJ-{issue}"] <ledger.json|dir>...');
    return 2;
  }
  let runs: ReportRun[];
  try {
    runs = await readRuns(inputs);
  } catch (e) {
    console.error(`okproof export: ${errorMessage(e)}`);
    return 2;
  }
  if (runs.length === 0) {
    console.error('okproof export: no ledger files found.');
    return 2;
  }
  const text =
    format === 'csv'
      ? toCsv(runs)
      : format === 'xray'
        ? JSON.stringify(toXray(runs, requirementKey), null, 2) + '\n'
        : JSON.stringify({ schema: 'okproof/stats', schemaVersion: 1, groups: toStats(runs, (r) => dirname(r.label)) }, null, 2) + '\n';
  if (out) await safeWriteFile(out, text);
  else process.stdout.write(text);
  return 0;
}
