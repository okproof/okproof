// How the gate and the ledger read .okproof/redfirst-<issue>.json (written by `okproof red-first`, see red-first.ts).
// The file counts only when it is bound to this proof file (criteriaHash) and, in GitHub Actions, produced by this
// job (the `produced` stamp), so a record committed to a pull request supplies nothing.
import { readRedFirst, type AdversarialOptions } from './evidence.js';
import { isPre, type Finding } from './techniques.js';
import type { ProofFile } from './proof.js';

/** What the gate objects to when the policy requires red-first: every criterion not marked `pre` needs a red-first record. */
export async function redFirstFindings(dir: string, proof: ProofFile, options: AdversarialOptions = {}): Promise<Finding[]> {
  const rf = await readRedFirst(dir, proof, options);
  const needed = proof.criteria.filter((c) => !isPre(c));
  if (needed.length === 0) return [];
  const how = `Run okproof red-first --base <ref> --test "<command>" --results <file> in this job, or mark a criterion that was already true before the change as pre.`;
  if (!rf.present) return [{ message: `#${proof.issue}: red-first proof is required but redfirst-${proof.issue}.json is missing. ${how}` }];
  if (rf.ignored) return [{ message: `#${proof.issue}: red-first proof is required and ${rf.ignored} ${how}` }];
  return needed
    .filter((c) => !rf.proven.has(c.id))
    .map((c) => ({ id: c.id, message: `#${proof.issue} criterion ${c.id} is NOT RED-FIRST: no test for it was seen failing on the base commit and passing on HEAD. Add a test that fails without the change. ${c.text}` }));
}
