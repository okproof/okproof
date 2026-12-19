// The policy the MCP tools judge by, read from the same environment variables the command line and the
// GitHub Action read, so an agent sees the verdict CI will give. Reported to the agent with every verdict.
import { errorMessage } from './errors.js';
import { DEFAULT_MIN_LEVEL, parseLevel, type EvidenceLevel } from './evidence.js';
import { parseIssueList } from './gate.js';
import { parseTagScope, type TagScope } from './tag-scope.js';

export interface Policy {
  minLevel: EvidenceLevel;
  strictAssertions: boolean;
  tagScope: TagScope;
  allowQuarantined: boolean;
  /** OKPROOF_REQUIRE_RED_FIRST=1: every criterion not marked pre needs a red-first record. */
  requireRedFirst: boolean;
  /** OKPROOF_ACCEPT_MANUAL=1: manual tester records count for criteria with no tagged test. */
  acceptManual: boolean;
  requireIssues: string[];
  /** Variables that held a value okproof could not use (it fell back to the default). */
  problems: string[];
}

export function policyFromEnv(env: NodeJS.ProcessEnv = process.env): Policy {
  const problems: string[] = [];
  let minLevel: EvidenceLevel = DEFAULT_MIN_LEVEL;
  if (env.OKPROOF_MIN_LEVEL) {
    try {
      minLevel = parseLevel(env.OKPROOF_MIN_LEVEL);
    } catch (e) {
      problems.push(`OKPROOF_MIN_LEVEL: ${errorMessage(e)} Using E${DEFAULT_MIN_LEVEL}.`);
    }
  }
  let tagScope: TagScope = 'test';
  try {
    tagScope = parseTagScope(env.OKPROOF_TAG_SCOPE || undefined);
  } catch (e) {
    problems.push(`OKPROOF_TAG_SCOPE: ${errorMessage(e)} Using "test".`);
  }
  let requireIssues: string[] = [];
  try {
    requireIssues = parseIssueList(env.OKPROOF_REQUIRE_ISSUES ?? '');
  } catch (e) {
    problems.push(`OKPROOF_REQUIRE_ISSUES is malformed and was ignored, so linked issues are not required here: ${errorMessage(e)}`);
  }
  return { minLevel, strictAssertions: env.OKPROOF_STRICT_ASSERTIONS === '1', tagScope, allowQuarantined: env.OKPROOF_ALLOW_QUARANTINED === '1', requireRedFirst: env.OKPROOF_REQUIRE_RED_FIRST === '1', acceptManual: env.OKPROOF_ACCEPT_MANUAL === '1', requireIssues, problems };
}

/** One line for the agent: the policy this verdict was computed under. */
export function describePolicy(p: Policy): string {
  const parts = [
    `minimum evidence E${p.minLevel}`,
    `strict assertions ${p.strictAssertions ? 'on' : 'off'}`,
    `tag scope ${p.tagScope}`,
    `quarantine ${p.allowQuarantined ? 'honoured' : 'not honoured'}`,
    `red-first ${p.requireRedFirst ? 'required' : 'not required'}`,
    `manual evidence ${p.acceptManual ? 'accepted' : 'not accepted'}`,
    p.requireIssues.length > 0 ? `required issues ${p.requireIssues.join(', ')}` : 'no required issues',
  ];
  return `Policy used: ${parts.join(', ')} (from the OKPROOF_* environment of this server, like the CLI). CI may use stricter settings (the GitHub Action turns on strict assertions by default), so a pass here is not a promise about CI.`;
}
