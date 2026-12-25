// okproof coverage-diff: which lines a pull request changed that no test ran. The gate proves each criterion with a
// passing test, but a change can also do more than the issue asked, in code no tagged test touches. This reads an LCOV
// report (every major coverage tool writes one: c8/istanbul, Jest, Vitest, coverage.py `coverage lcov`, Go via gcov2lcov)
// from the test run, takes the lines the pull request added or changed in source files, and lists the ones the run did
// not execute. Run it on the coverage of the criterion-tagged tests to ask "is every changed line exercised by a test that
// proves something?". Opt-in branch reporting counts instrumented outcomes separately. No model, no network.
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { resolveCriteriaBase } from './criteria-diff.js';
import { errorMessage } from './errors.js';
import { existingLocalRealpath, toPosix } from './git-util.js';
import { parseDiff } from './tamper.js';
import { changedFiles, git, isSourceFile } from './worktree.js';

const MAX_LCOV_BYTES = 200 * 1024 * 1024;

/** Per file (repository-relative, forward slashes): line number to hit count, for executable lines only. */
export type LineCoverage = Map<string, Map<number, number>>;

interface BranchOutcome {
  line: number;
  block: string;
  branch: string;
  hit: boolean;
}

type BranchLayouts = Map<string, Map<string, string>>;
type BranchProblem = 'missing' | 'invalid' | 'incompatible';

interface BranchRecord {
  outcomes: Map<string, BranchOutcome>;
  layouts: BranchLayouts;
  found?: number;
  hits?: number;
  invalid: boolean;
}

interface BranchData {
  outcomes: Map<string, BranchOutcome>;
  layouts: BranchLayouts;
  problem?: BranchProblem;
}

/** Parses LCOV text. `root` turns absolute SF: paths into repository-relative ones. */
export function parseLcov(text: string, root: string): LineCoverage {
  return readLcov(text, root).lines;
}

function readLcov(text: string, root: string, branchFiles?: ReadonlyMap<string, number[]>) {
  const lines: LineCoverage = new Map();
  const branches = new Map<string, BranchData>();
  let source: string | undefined;
  let lineHits: Map<number, number> | undefined;
  let record: BranchRecord | undefined;
  const physicalRoot = existingLocalRealpath(root, root);
  const sourceKeys = new Map<string, string>();
  const contained = (p: string) => p !== '' && p !== '..' && !p.startsWith(`..${sep}`) && !isAbsolute(p);
  function sourceKey(sf: string): string {
    if (!isAbsolute(sf)) return toPosix(sf).replace(/^\.\//, '');
    const cached = sourceKeys.get(sf);
    if (cached !== undefined) return cached;
    let name = relative(root, sf);
    if (!contained(name) && physicalRoot !== undefined) {
      const physical = existingLocalRealpath(sf, root);
      if (physical !== undefined) {
        const canonical = relative(physicalRoot, physical);
        if (contained(canonical)) name = canonical;
      }
    }
    const result = toPosix(name).replace(/^\.\//, '');
    sourceKeys.set(sf, result);
    return result;
  }
  const finishRecord = (complete: boolean) => {
    if (source === undefined || record === undefined) return;
    const coverage: BranchData = branches.get(source) ?? { outcomes: new Map(), layouts: new Map() };
    const outcomes = record.outcomes;
    const missing = record.layouts.size === 0 && record.found === undefined && record.hits === undefined;
    if (!complete || record.invalid || (!missing && record.layouts.size === 0 && record.found !== 0) ||
        (record.found !== undefined && record.found !== outcomes.size) ||
        (record.hits !== undefined && record.hits !== [...outcomes.values()].filter((outcome) => outcome.hit).length)) {
      coverage.problem = 'invalid';
    } else if (missing) {
      coverage.problem ??= 'missing';
    } else if (coverage.problem === undefined) {
      if (!mergeLayouts(coverage.layouts, record.layouts)) coverage.problem = 'incompatible';
      else for (const [key, outcome] of outcomes) mergeOutcome(coverage.outcomes, key, outcome);
    }
    branches.set(source, coverage);
    record = undefined;
  };
  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith('SF:')) {
      finishRecord(false);
      const sf = raw.slice(3).trim();
      source = sourceKey(sf);
      lineHits = lines.get(source) ?? new Map();
      lines.set(source, lineHits);
      // An otherwise valid duplicate must not mask a line-only or unfinished source record.
      if ((branchFiles?.get(source)?.length ?? 0) > 0) {
        record = { outcomes: new Map(), layouts: new Map(), invalid: false };
      }
    } else if (raw.startsWith('DA:') && lineHits) {
      const [ln, hits] = raw.slice(3).split(',');
      const n = Number(ln);
      const h = Number(hits);
      if (Number.isSafeInteger(n) && n > 0 && Number.isFinite(h)) lineHits.set(n, Math.max(lineHits.get(n) ?? 0, h));
    } else if (raw === 'end_of_record') {
      finishRecord(true);
      source = undefined;
      lineHits = undefined;
    } else if (record && (raw.startsWith('BRDA:') || raw.startsWith('BRF:') || raw.startsWith('BRH:'))) {
      readBranchRecord(record, raw);
    }
  }
  finishRecord(false);
  return { lines, branches };
}

// A repeated positional block ID is only safe to combine when its outcome IDs and types agree.
function mergeLayouts(known: BranchLayouts, incoming: BranchLayouts): boolean {
  for (const [block, signature] of incoming) {
    const previous = known.get(block);
    if (previous) {
      if (previous.size !== signature.size) return false;
      for (const [branch, flags] of signature) if (previous.get(branch) !== flags) return false;
    } else known.set(block, signature);
  }
  return true;
}

function mergeOutcome(outcomes: Map<string, BranchOutcome>, key: string, outcome: BranchOutcome): void {
  if (!outcomes.get(key)?.hit) outcomes.set(key, outcome);
}

function count(value: string): number | undefined {
  if (!/^[0-9]+$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : undefined;
}

function readBranchRecord(record: BranchRecord, raw: string): void {
  if (!raw.startsWith('BRDA:')) {
    const key = raw.startsWith('BRF:') ? 'found' : 'hits';
    const n = count(raw.slice(4));
    if (n === undefined || (record[key] !== undefined && record[key] !== n)) record.invalid = true;
    else record[key] = n;
    return;
  }
  const fields = raw.slice(5).split(',');
  const line = count(fields.shift() ?? '');
  // LCOV permits optional exception/fallthrough/unreachable flags and a source location on a block.
  const block = /^([ef]?U?)([0-9]+(?:\^[0-9]+)?)$/.exec(fields.shift() ?? '');
  const taken = fields.pop() ?? '';
  const branch = fields.join(',');
  const hits = taken === '-' ? 0 : count(taken);
  if (!line || !block || !branch.trim() || hits === undefined) {
    record.invalid = true;
    return;
  }
  const flags = block[1]!;
  const id = block[2]!;
  const blockKey = `${line}:${id}`;
  const signature = record.layouts.get(blockKey) ?? new Map<string, string>();
  const priorFlags = signature.get(branch);
  if (priorFlags !== undefined && priorFlags !== flags) record.invalid = true;
  signature.set(branch, flags);
  record.layouts.set(blockKey, signature);
  if (flags.endsWith('U')) return; // LCOV BRF/BRH deliberately exclude these outcomes.
  mergeOutcome(record.outcomes, `${blockKey}:${branch}`, { line, block: id, branch, hit: hits > 0 });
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

function compareBranches(changedLines: Map<string, number[]>, data: Map<string, BranchData>, min: number | undefined) {
  const unavailable: Array<{ file: string; reason: BranchProblem }> = [];
  const files: Array<{ file: string; outcomes: Array<Omit<BranchOutcome, 'hit'>> }> = [];
  let changed = 0;
  let covered = 0;
  let availableFiles = 0;
  for (const [file, lines] of [...changedLines].sort(([a], [b]) => a.localeCompare(b))) {
    if (lines.length === 0) continue;
    const coverage = data.get(file);
    if (!coverage || coverage.problem) {
      unavailable.push({ file, reason: coverage?.problem ?? 'missing' });
      continue;
    }
    availableFiles++;
    const lineSet = new Set(lines);
    const outcomes = [];
    for (const branch of coverage.outcomes.values()) {
      if (!lineSet.has(branch.line)) continue;
      changed++;
      if (branch.hit) covered++;
      else outcomes.push({ line: branch.line, block: branch.block, branch: branch.branch });
    }
    if (outcomes.length > 0) {
      outcomes.sort((a, b) => a.line - b.line || a.block.localeCompare(b.block) || a.branch.localeCompare(b.branch));
      files.push({ file, outcomes });
    }
  }
  const status = unavailable.length > 0 ? (availableFiles > 0 ? 'partial' : 'unavailable')
    : changed === 0 ? 'not-applicable' : 'available';
  const ratio = changed > 0 ? (100 * covered) / changed : null;
  const ok = min === undefined ? null
    : status === 'not-applicable' || (status === 'available' && ratio !== null && ratio >= min);
  return { status, changed, covered, percent: ratio === null ? null : Math.floor(ratio * 10) / 10, min: min ?? null, ok, unavailable, files };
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

/** `okproof coverage-diff --base <ref> --lcov <file> [--min <percent>] [--branches] [--min-branches <percent>] [--report-only] [--json]` */
export async function runCoverageDiff(args: string[], root: string = process.cwd()): Promise<number> {
  let base: string | undefined;
  let lcov: string | undefined;
  let min = 100;
  let branchMin: number | undefined;
  let includeBranches = false;
  let reportOnly = false;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--base') base = args[++i];
    else if (a === '--lcov') lcov = args[++i];
    else if (a === '--min') min = Number(args[++i]);
    else if (a === '--branches') includeBranches = true;
    else if (a === '--min-branches') {
      const value = args[++i];
      branchMin = value?.trim() ? Number(value) : NaN;
      includeBranches = true;
    } else if (a === '--report-only') reportOnly = true;
    else if (a === '--json') json = true;
    else {
      console.error(`Unknown option ${a} for okproof coverage-diff.`);
      return 2;
    }
  }
  if (!base || !lcov || !Number.isFinite(min) || min < 0 || min > 100 ||
      (branchMin !== undefined && (!Number.isFinite(branchMin) || branchMin < 0 || branchMin > 100))) {
    console.error('Usage: okproof coverage-diff --base <ref> --lcov <lcov.info> [--min <percent, default 100>] [--branches] [--min-branches <percent>] [--report-only] [--json]');
    return 2;
  }
  let result: CoverageDiff;
  let branches: ReturnType<typeof compareBranches> | undefined;
  try {
    const text = await readFile(lcov, 'utf8');
    if (text.length > MAX_LCOV_BYTES) throw new Error(`${lcov} is larger than ${MAX_LCOV_BYTES / (1024 * 1024)} MB.`);
    const changed = changedSourceLines(root, resolveCriteriaBase(root, base));
    const coverage = readLcov(text, resolve(root), includeBranches ? changed : undefined);
    result = compareCoverage(changed, coverage.lines);
    if (includeBranches) branches = compareBranches(changed, coverage.branches, branchMin);
  } catch (e) {
    console.error(`okproof coverage-diff: ${errorMessage(e)}`);
    return 2;
  }
  const pct = result.changed === 0 ? 100 : (100 * result.covered) / result.changed;
  const linesOk = pct >= min;
  const ok = linesOk && branches?.ok !== false;
  if (json) {
    console.log(JSON.stringify({ schema: 'okproof/coverage-diff', schemaVersion: 1, ok, percent: Math.floor(pct * 10) / 10, min, changed: result.changed, covered: result.covered, files: result.files, ...(branches ? { branches } : {}) }, null, 2));
  } else {
    console.log(`okproof coverage-diff: ${result.covered} of ${result.changed} changed executable lines ran (${pct.toFixed(1)}%, minimum ${min}%).`);
    for (const f of result.files) console.log(`  ${f.file}: ${f.notLoaded ? 'never loaded by the tests' : `not run: ${ranges(f.lines)}`}`);
    if (!linesOk) console.log('Changed code that no test ran is not proven by any criterion. Add a tagged test that exercises it, or remove the change.');
    if (branches) {
      if (branches.percent !== null) {
        console.log(`  ${branches.covered} of ${branches.changed} reported changed branch outcomes ran (${branches.percent.toFixed(1)}%${branches.status === 'partial' ? ', incomplete data' : ''}).`);
      } else if (branches.status === 'not-applicable') console.log('  No reported branch outcomes on changed lines (not applicable).');
      for (const file of branches.files) {
        const lines = [...new Set(file.outcomes.map((outcome) => outcome.line))];
        console.log(`  ${file.file}: branch outcome not taken on lines ${ranges(lines)}`);
      }
      for (const file of branches.unavailable) console.log(`  ${file.file}: branch data unavailable (${file.reason} LCOV branch records).`);
      if (branches.ok === false) console.log(`Changed branch coverage does not meet the ${branchMin}% minimum or has unavailable data.`);
    }
  }
  return ok || reportOnly ? 0 : 1;
}
