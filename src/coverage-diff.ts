// okproof coverage-diff: which lines a pull request changed that no test ran. The gate proves each criterion with a
// passing test, but a change can also do more than the issue asked, in code no tagged test touches. This reads an LCOV
// report (every major coverage tool writes one: c8/istanbul, Jest, Vitest, coverage.py `coverage lcov`, Go via gcov2lcov)
// from the test run, takes the lines the pull request added or changed in source files, and lists the ones the run did
// not execute. Run it on the coverage of the criterion-tagged tests to ask "is every changed line exercised by a test that
// proves something?". No model, no network.
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { resolveCriteriaBase } from './criteria-diff.js';
import { errorMessage } from './errors.js';
import { toPosix } from './git-util.js';
import { parseDiff } from './tamper.js';
import { changedFiles, git, isSourceFile } from './worktree.js';

const MAX_LCOV_BYTES = 200 * 1024 * 1024;

/** Per file (repository-relative, forward slashes): line number to hit count, for executable lines only. */
export type LineCoverage = Map<string, Map<number, number>>;

/** Parses LCOV text. `root` turns absolute SF: paths into repository-relative ones. */
export function parseLcov(text: string, root: string): LineCoverage {
  const out: LineCoverage = new Map();
  let lines: Map<number, number> | undefined;
  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith('SF:')) {
      const sf = raw.slice(3).trim();
      const rel = toPosix(isAbsolute(sf) ? relative(root, sf) : sf).replace(/^\.\//, '');
      lines = out.get(rel) ?? new Map();
      out.set(rel, lines);
    } else if (raw.startsWith('DA:') && lines) {
      const [ln, hits] = raw.slice(3).split(',');
      const n = Number(ln);
      const h = Number(hits);
      if (Number.isSafeInteger(n) && n > 0 && Number.isFinite(h)) lines.set(n, Math.max(lines.get(n) ?? 0, h));
    } else if (raw === 'end_of_record') lines = undefined;
  }
  return out;
}

export interface UncoveredFile {
  file: string;
  /** Changed executable lines the run did not execute. */
  lines: number[];
  /** Changed executable lines in this file. */
  changed: number;
  /** The report has no entry for the file: none of it was loaded by the tests. */
  notLoaded: boolean;
}

export interface CoverageDiff {
  files: UncoveredFile[];
  /** Changed executable lines across all files, and how many of them ran. */
  changed: number;
  covered: number;
}

/**
 * Compares changed lines with coverage. A changed line the report does not list is not executable (a comment, a blank
 * line, a type) and is ignored; a changed source file the report does not list at all was never loaded, and every changed
 * line of it counts as uncovered.
 */
export function compareCoverage(changed: Map<string, number[]>, coverage: LineCoverage): CoverageDiff {
  const files: UncoveredFile[] = [];
  let total = 0;
  let covered = 0;
  for (const [file, lines] of [...changed].sort(([a], [b]) => a.localeCompare(b))) {
    const cov = coverage.get(file);
    if (!cov) {
      if (lines.length === 0) continue;
      total += lines.length;
      files.push({ file, lines, changed: lines.length, notLoaded: true });
      continue;
    }
    const executable = lines.filter((l) => cov.has(l));
    const missed = executable.filter((l) => (cov.get(l) ?? 0) === 0);
    total += executable.length;
    covered += executable.length - missed.length;
    if (missed.length > 0) files.push({ file, lines: missed, changed: executable.length, notLoaded: false });
  }
  return { files, changed: total, covered };
}

/** Lines added or changed between `baseSha` and HEAD in source files (not tests, docs or lock files). */
export function changedSourceLines(root: string, baseSha: string): Map<string, number[]> {
  const paths = changedFiles(root, baseSha, 'HEAD').filter((c) => c.status !== 'D' && isSourceFile(c.path)).map((c) => c.path);
  const out = new Map<string, number[]>();
  if (paths.length === 0) return out;
  const text = git(['-c', 'core.quotepath=off', 'diff', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--text', '--no-renames', baseSha, 'HEAD', '--', ...paths], root);
  for (const d of parseDiff(text)) {
    if (d.binary || !isSourceFile(d.path)) continue;
    out.set(d.path, d.addedLines.map((l) => l.line));
  }
  return out;
}

/** Collapses sorted line numbers into ranges: 3,4,5,9 -> "3-5, 9". */
export function ranges(lines: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let j = i;
    while (j + 1 < lines.length && lines[j + 1] === lines[j]! + 1) j++;
    parts.push(j > i ? `${lines[i]}-${lines[j]}` : `${lines[i]}`);
    i = j;
  }
  return parts.join(', ');
}

/** `okproof coverage-diff --base <ref> --lcov <file> [--min <percent>] [--report-only] [--json]` */
export async function runCoverageDiff(args: string[], root: string = process.cwd()): Promise<number> {
  let base: string | undefined;
  let lcov: string | undefined;
  let min = 100;
  let reportOnly = false;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--base') base = args[++i];
    else if (a === '--lcov') lcov = args[++i];
    else if (a === '--min') min = Number(args[++i]);
    else if (a === '--report-only') reportOnly = true;
    else if (a === '--json') json = true;
    else {
      console.error(`Unknown option ${a} for okproof coverage-diff.`);
      return 2;
    }
  }
  if (!base || !lcov || !Number.isFinite(min) || min < 0 || min > 100) {
    console.error('Usage: okproof coverage-diff --base <ref> --lcov <lcov.info> [--min <percent, default 100>] [--report-only] [--json]');
    return 2;
  }
  let result: CoverageDiff;
  try {
    const text = await readFile(lcov, 'utf8');
    if (text.length > MAX_LCOV_BYTES) throw new Error(`${lcov} is larger than ${MAX_LCOV_BYTES / (1024 * 1024)} MB.`);
    result = compareCoverage(changedSourceLines(root, resolveCriteriaBase(root, base)), parseLcov(text, resolve(root)));
  } catch (e) {
    console.error(`okproof coverage-diff: ${errorMessage(e)}`);
    return 2;
  }
  const pct = result.changed === 0 ? 100 : (100 * result.covered) / result.changed;
  const ok = pct >= min;
  if (json) {
    console.log(JSON.stringify({ schema: 'okproof/coverage-diff', schemaVersion: 1, ok, percent: Math.floor(pct * 10) / 10, min, changed: result.changed, covered: result.covered, files: result.files }, null, 2));
  } else {
    console.log(`okproof coverage-diff: ${result.covered} of ${result.changed} changed executable lines ran (${pct.toFixed(1)}%, minimum ${min}%).`);
    for (const f of result.files) console.log(`  ${f.file}: ${f.notLoaded ? 'never loaded by the tests' : `not run: ${ranges(f.lines)}`}`);
    if (!ok) console.log('Changed code that no test ran is not proven by any criterion. Add a tagged test that exercises it, or remove the change.');
  }
  return ok || reportOnly ? 0 : 1;
}
