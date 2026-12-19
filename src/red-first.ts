// Red-first proof (docs/red-first.md): a criterion's test must FAIL on the base commit and PASS on HEAD. A test that is
// green on both sides proves nothing about the change. `okproof red-first` runs both sides with the same worktree
// machinery as `okproof diff` and writes .okproof/redfirst-<issue>.json; the gate reads it when the policy asks for it
// (--require-red-first, or OKPROOF_REQUIRE_RED_FIRST=1) and a ledger entry carries `redFirst: true`.
//
// Stricter than `okproof diff`, which also accepts a test that is absent on the base: here the test must have been
// observed failing. A test that did not run, was skipped, or only passed on a retry on the base is not red.
import { safeWriteFile } from './safe-write.js';
import { join } from 'node:path';
import type { TestOutcome } from './ledger.js';
import type { ProofFile } from './proof.js';
import { criteriaHash } from './verify/ledger.js';
import { producedStamp } from './evidence.js';
import { runBothSides, sideRecord, type DiffOptions } from './differential.js';
import { isPre, type SideRecord } from './techniques.js';

/**
 * red-first      at least one claiming test failed on the base, and every claiming test passes on HEAD
 * green-on-base  the claiming tests pass on the base too: they do not depend on this change
 * not-observed   no claiming test was seen failing on the base (absent, skipped, flaky or timed out there)
 * failing        the claiming tests do not pass on HEAD
 * untested       no test claims it on HEAD
 * pre            marked `pre` in the proof file: already true before this change, so red-first does not apply
 */
export type RedFirstStatus = 'red-first' | 'green-on-base' | 'not-observed' | 'failing' | 'untested' | 'pre';

export interface RedFirstCriterion {
  id: string;
  status: RedFirstStatus;
  reason?: string;
  base: SideRecord;
  head: SideRecord;
}

export interface RedFirstFile {
  version: 1;
  issue: string;
  baseRef: string;
  /** The merge-base commit the base side was run at. */
  base: string;
  head: string;
  criteriaHash: string;
  criteria: RedFirstCriterion[];
}

/** Pure: the red-first status of every criterion from the two sides' test outcomes. */
export function classifyRedFirst(proof: ProofFile, base: TestOutcome[] | undefined, head: TestOutcome[]): RedFirstCriterion[] {
  return proof.criteria.map((c) => {
    const b = sideRecord(base, c.id);
    const h = sideRecord(head, c.id);
    let status: RedFirstStatus;
    let reason: string | undefined;
    if (isPre(c)) {
      status = 'pre';
      reason = 'marked pre: already true before this change';
    } else if (h.state === 'missing') status = 'untested';
    else if (h.state !== 'pass') status = 'failing';
    else if (b.tests.some((t) => t.status === 'failed')) {
      status = 'red-first';
      reason = 'a claiming test failed on the base commit and the tests pass on HEAD';
    } else if (b.state === 'pass') {
      status = 'green-on-base';
      reason = 'the tests pass on the base commit too, so they do not prove this change';
    } else {
      status = 'not-observed';
      reason = b.state === 'missing' ? 'no claiming test ran on the base commit, so no failure was observed' : 'the claiming tests on the base commit were skipped, flaky or timed out, not failed';
    }
    return { id: c.id, status, ...(reason ? { reason } : {}), base: b, head: h };
  });
}

export interface RedFirstResult {
  /** True when every criterion is red-first or pre. */
  ok: boolean;
  files: string[];
  lines: string[];
  written: RedFirstFile[];
}

const accepted = (c: RedFirstCriterion): boolean => c.status === 'red-first' || c.status === 'pre';

/** `okproof red-first`: runs the tests on the base and on HEAD and writes redfirst-<issue>.json per proof file. */
export async function runRedFirst(opts: DiffOptions): Promise<RedFirstResult> {
  const log = opts.log ?? (() => undefined);
  const lines: string[] = [];
  const say = (l: string): void => {
    lines.push(l);
    log(l);
  };
  const { dirAbs, proofs, rev, base, head } = await runBothSides(opts, say, 'red-first');
  const written: RedFirstFile[] = [];
  const files: string[] = [];
  let ok = true;
  for (const proof of proofs) {
    const criteria = classifyRedFirst(proof, base.outcomes, head.outcomes!);
    const file: RedFirstFile = { version: 1, issue: proof.issue, baseRef: rev.baseRef, base: rev.baseSha, head: rev.headSha, criteriaHash: criteriaHash(proof), criteria };
    const path = join(dirAbs, `redfirst-${proof.issue}.json`);
    await safeWriteFile(path, JSON.stringify({ ...file, produced: producedStamp() }, null, 2) + '\n');
    written.push(file);
    files.push(path);
    say(`#${proof.issue} ${proof.title}`);
    for (const c of criteria) {
      say(`  ${c.id}  ${c.status}${c.reason ? `  - ${c.reason}` : ''}`);
      if (!accepted(c)) ok = false;
    }
  }
  return { ok, files, lines, written };
}
