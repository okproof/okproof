// Holdout criteria: acceptance criteria the coding agent never sees. The repository carries only a commitment
// (`<proof dir>/holdout.lock.json`: the sha256 and the count of the holdout criteria file). The criteria file itself
// lives outside the repository (a CI secret written to a file, a second protected repository checked out by the gate job)
// and is read only at gate time, from the path in OKPROOF_HOLDOUT_FILE. Hidden tests tag their results
// `[okproof:<issue>.<id>]` like any test; the gate builds a ledger from the holdout file and the job's test outcomes.
// A failure is reported by position and a short hash, never by the criterion's text.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { parseProof } from './proof.js';
import { MAX_PROOF_BYTES, readFileCapped, readJsonFileSafe } from './proof.js';
import { buildLedger, type TestOutcome } from './ledger.js';

export const HOLDOUT_LOCK = 'holdout.lock.json';
export const HOLDOUT_ENV = 'OKPROOF_HOLDOUT_FILE';

export interface HoldoutLock {
  schemaVersion: 1;
  /** sha256 (hex) of the holdout criteria file, byte for byte. */
  sha256: string;
  /** Number of criteria the file held when it was committed. */
  count: number;
}

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The commitment for a holdout criteria file (a proof file: `## #<issue> title` and `- [ ]` lines). */
export function commitHoldout(text: string): HoldoutLock {
  let proof;
  try {
    proof = parseProof(text);
  } catch (e) {
    throw new Error(/lists no/.test((e as Error).message) ? 'The holdout file has no criteria.' : `The holdout file is not a valid proof file: ${(e as Error).message}`);
  }
  if (proof.criteria.length === 0) throw new Error('The holdout file has no criteria.');
  return { schemaVersion: 1, sha256: sha(text), count: proof.criteria.length };
}

export function renderHoldoutLock(lock: HoldoutLock): string {
  return JSON.stringify(lock, null, 2) + '\n';
}

export function parseHoldoutLock(text: string): HoldoutLock {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error(`${HOLDOUT_LOCK} is not valid JSON.`);
  }
  const o = v as Partial<HoldoutLock> | null;
  if (!o || o.schemaVersion !== 1 || typeof o.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(o.sha256) || !Number.isInteger(o.count) || (o.count as number) < 1) {
    throw new Error(`${HOLDOUT_LOCK} is malformed.`);
  }
  return { schemaVersion: 1, sha256: o.sha256, count: o.count as number };
}

/**
 * Problems with the holdout criteria, as lines safe to print: they name a position and a short hash of the text,
 * never the text. Empty when the lock matches the file and every holdout criterion is met by the outcomes.
 */
export function holdoutProblems(lock: HoldoutLock, holdoutText: string | undefined, outcomes: TestOutcome[] | undefined): string[] {
  if (holdoutText === undefined) return [`holdout criteria are committed (${lock.count}) but the holdout file was not provided (set ${HOLDOUT_ENV} in the gate job).`];
  if (sha(holdoutText) !== lock.sha256) return ['the holdout criteria file does not match the commitment in ' + HOLDOUT_LOCK + ' (hash differs).'];
  if (outcomes === undefined) return ['holdout criteria need test results: run the gate with --results.'];
  const proof = parseProof(holdoutText);
  const ledger = buildLedger(proof, outcomes);
  const out: string[] = [];
  ledger.entries.forEach((e, i) => {
    if (e.verdict !== 'met') out.push(`holdout criterion ${i + 1} (${sha(e.text).slice(0, 8)}) is ${e.verdict}.`);
  });
  return out;
}

/** The gate hook: reads the lock beside the proof files and the holdout file named by the environment. No lock and no file: no holdout. */
export async function holdoutProblemsFor(dir: string, outcomes: TestOutcome[] | undefined, env: NodeJS.ProcessEnv = process.env): Promise<string[]> {
  // A missing lock is the normal case (no holdout), not an error.
  const lockRead = await readJsonFileSafe(join(dir, HOLDOUT_LOCK)).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return { skipped: 'is missing' };
    throw e;
  });
  const path = env[HOLDOUT_ENV];
  if ('skipped' in lockRead) {
    // A holdout file without a commitment is refused: anyone could swap it.
    return path ? [`${HOLDOUT_ENV} is set but ${HOLDOUT_LOCK} is missing from ${dir}; commit the lock first.`] : [];
  }
  let lock: HoldoutLock;
  try {
    lock = parseHoldoutLock(lockRead.text);
  } catch (e) {
    return [(e as Error).message];
  }
  let text: string | undefined;
  if (path) {
    const r = await readFileCapped(path, MAX_PROOF_BYTES).catch(() => ({ skipped: 'unreadable' }));
    text = 'text' in r ? r.text : undefined;
  }
  return holdoutProblems(lock, text, outcomes);
}
