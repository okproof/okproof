// Policy switches of `okproof gate` that turn a soft warning into a failure. Each is a flag and an environment
// variable (the variable is "1" to switch on), so a team can set it once for every job.

import { resolvePolicy } from './policy.js';

export interface GatePolicy {
  /** A proof folder with criteria but no --base: fail instead of warning that weakened criteria go unnoticed. */
  requireBase: boolean;
  /** No --results: the committed ledgers are not evidence from this job; fail instead of warning. */
  refuseCommittedLedgers: boolean;
}

export const GATE_POLICY_FLAGS = ['--require-base', '--refuse-committed-ledgers'] as const;

export function gatePolicy(flags: { requireBase?: boolean; refuseCommittedLedgers?: boolean }, env: NodeJS.ProcessEnv = process.env): GatePolicy {
  // A switch the flag does not turn on falls back to its variable (resolvePolicy), so a flag can only make the gate stricter.
  const p = resolvePolicy({ ...(flags.requireBase === true ? { requireBase: true } : {}), ...(flags.refuseCommittedLedgers === true ? { refuseCommittedLedgers: true } : {}) }, env);
  return { requireBase: p.requireBase, refuseCommittedLedgers: p.refuseCommittedLedgers };
}

export function requireBaseProblem(dir: string): string {
  return `${dir}: the criteria were not compared with a base branch (no --base), and the policy requires it (--require-base or OKPROOF_REQUIRE_BASE=1). Without a base a criterion edited after its tests were written goes unnoticed. Pass --base <ref>.`;
}

export function committedLedgerProblem(dir: string): string {
  return `${dir}: no --results, so the gate would trust ledger files committed to git. They are untrusted (anyone who can commit can write one) and the policy refuses them (--refuse-committed-ledgers or OKPROOF_REFUSE_COMMITTED_LEDGERS=1). Pass --results <junit.xml|ctrf.json>.`;
}
