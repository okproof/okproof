// Phantom results. A results file is data anyone in the pull request can write: it can claim a passing test that
// does not exist. With --tests-list <file> (or OKPROOF_TESTS_LIST), the gate reads the list of tests the suite really
// has, saved in CI by `npx playwright test --list > tests.txt` (the `--reporter=list` style and a plain file with one
// title per line are read too), and fails on any tagged result whose title is not in it. okproof runs nothing itself.
import { claimedCriteria, readRegularFileCapped } from './proof.js';
import type { TestOutcome } from './ledger.js';

const MAX_LIST_BYTES = 50 * 1024 * 1024;
/** Separators between a test's title path parts: Playwright's "›", okproof's and many runners' ">". */
const SEP = /\s+(?:›|>)\s+/;
const LOCATION = /^[^\s].*:\d+(?::\d+)?$/;
// Recognize complete reporter messages, not a plain title beginning with the same words.
const LIST_TOTAL = /^Total:\s+\d+\s+tests?(?: in \d+ files?)?$/i;
const RUN_HEADER = /^Running \d+ tests?(?: using \d+ workers?(?:, shard \d+ of \d+)?(?:, shuffle seed -?\d+)?)?$/i;

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

export interface TestsList {
  /** Title paths, parts joined with " > ". */
  paths: Set<string>;
  /** Leaf titles (the last part). */
  leaves: Set<string>;
  count: number;
}

/** The title path of one listing line, or undefined for a header, a total or a blank line. */
export function listedTitle(line: string): string | undefined {
  const s = line.trim();
  if (s === '' || /^Listing tests:?$/i.test(s) || LIST_TOTAL.test(s) || RUN_HEADER.test(s)) return undefined;
  const parts = s.split(SEP).map(squash).filter((p) => p !== '');
  // A list reporter row has an ordinal and a source location, optionally after a status mark and project.
  // A plain title can start with the same letters/digits or end with text that looks like a duration.
  const first = parts[0] ?? '';
  const unnumbered = first.replace(/^(?:(?:[✓✔✘×xo·-]|ok|\d+\))\s+)?\d+\s+/u, '');
  const sourceIndex = /^\[[^\]]*\]$/.test(unnumbered) ? 1 : 0;
  const source = sourceIndex === 0 ? unnumbered : (parts[1] ?? '');
  if (unnumbered !== first && parts.length > sourceIndex + 1 && LOCATION.test(source)) {
    parts[0] = unnumbered;
    parts[parts.length - 1] = parts[parts.length - 1]!.replace(/\s+\(\d+(?:\.\d+)?m?s\)$/, '');
  }
  if (parts.length > 1) {
    if (/^\[[^\]]*\]$/.test(parts[0]!)) parts.shift(); // [project]
    if (parts.length > 1 && LOCATION.test(parts[0]!)) parts.shift(); // file.spec.ts:3:5
  }
  return parts.length === 0 ? undefined : parts.join(' > ');
}

export function parseTestsList(text: string): TestsList {
  const paths = new Set<string>();
  const leaves = new Set<string>();
  for (const line of text.split('\n')) {
    const t = listedTitle(line);
    if (t === undefined) continue;
    paths.add(t);
    leaves.add(t.split(' > ').pop()!);
  }
  return { paths, leaves, count: paths.size };
}

export async function readTestsList(file: string): Promise<TestsList> {
  let read;
  try {
    read = await readRegularFileCapped(file, MAX_LIST_BYTES);
  } catch (e) {
    throw new Error(`--tests-list: cannot read ${file}: ${(e as Error).message}`);
  }
  if ('skipped' in read) throw new Error(`--tests-list: ${file} ${read.skipped}; refusing to read it.`);
  const list = parseTestsList(read.text);
  if (list.count === 0) throw new Error(`--tests-list: ${file} lists no tests. Save the output of \`npx playwright test --list\` (or one title per line).`);
  return list;
}

/** True when a results title is a test the list has: the whole title path, or its last part. Tags count as part of the title. */
export function isListed(title: string, list: TestsList): boolean {
  const parts = title.split(SEP).map(squash).filter((p) => p !== '');
  if (parts.length === 0) return false;
  return list.paths.has(parts.join(' > ')) || list.leaves.has(parts[parts.length - 1]!);
}

/** Tagged results whose title is not in the list. */
export function phantomResults(outcomes: TestOutcome[], list: TestsList): TestOutcome[] {
  return outcomes.filter((o) => claimedCriteria(o.title).length > 0 && !isListed(o.title, list));
}

export function phantomProblems(phantoms: TestOutcome[], file: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const o of phantoms) {
    if (seen.has(o.title)) continue;
    seen.add(o.title);
    out.push(`phantom result: '${o.title.replace(/[\r\n]+/g, ' ')}' claims ${claimedCriteria(o.title).join(', ')} but is not in the test list ${file}. A results file can name a test that does not exist; it cannot prove anything.`);
  }
  return out;
}
