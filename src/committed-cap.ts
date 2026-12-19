// A ledger read from git is a claim, not a result: anyone who can commit can write one. The gate already caps it
// below E4 (only a ledger rebuilt in this job can be E4). It also caps a committed E3 at E2 unless the adversarial
// evidence behind E3 is valid right now: a verify-, diff- or revert-<n>.json that carries the proof file's
// criteriaHash (and, in GitHub Actions, this job's run stamp). See docs/trust.md.
import { effectiveLevel, type Adversarial, type EvidenceLevel } from './evidence.js';

/** The highest level a committed ledger entry is credited with when its adversarial evidence is not valid now. */
export const COMMITTED_UNVERIFIED_CAP: EvidenceLevel = 2;

export function committedLevel(entry: { verdict?: string; level?: unknown }, adversarial: Adversarial | undefined): EvidenceLevel {
  const level = effectiveLevel(entry, false);
  const reverified = adversarial?.verified === true || adversarial?.byChange === true;
  return reverified ? level : (Math.min(level, COMMITTED_UNVERIFIED_CAP) as EvidenceLevel);
}
