// Who may approve an override. The labels okproof-criteria-change and okproof-test-change (and the flags the Action
// derives from them) let a pull request through a guard. On their own they are a soft control: anyone who can label a
// pull request can add one. With the policy on (`--override-requires-code-owner`, or OKPROOF_OVERRIDE_REQUIRES_CODE_OWNER=1)
// the override stands only when the person who added the label is a code owner, read from CODEOWNERS on the BASE commit
// (a pull request cannot edit its own approver list). When okproof cannot tell who added the label, the override is refused.
import { gitAsync } from './git-util.js';
import { apiBase } from './github.js';
import { resilientFetch } from './http.js';

export interface OverrideDeps {
  /** GET <api path> -> parsed JSON, or undefined on any failure. */
  getJson(path: string): Promise<unknown | undefined>;
  /** The text of CODEOWNERS at the base commit. */
  codeowners(): Promise<string | undefined>;
}

export interface OverrideRequest {
  /** The label that carries the override. */
  label: string;
  /** owner/name */
  repo: string;
  pull: number;
}

export interface OverrideVerdict {
  allowed: boolean;
  /** One plain sentence: who labelled, and why the override stands or does not. */
  reason: string;
}

/** Owners named in a CODEOWNERS file: `@user` (lower-cased, without the @) and `@org/team` as `org/team`. */
export function codeOwners(text: string): { users: Set<string>; teams: Set<string> } {
  const users = new Set<string>();
  const teams = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (line === '') continue;
    // First token is the path pattern; every `@name` after it is an owner (e-mail owners are not logins).
    for (const tok of line.split(/\s+/).slice(1)) {
      if (!tok.startsWith('@')) continue;
      const name = tok.slice(1).toLowerCase();
      if (/^[a-z0-9-]{1,39}$/i.test(name)) users.add(name);
      else if (/^[a-z0-9-]{1,39}\/[a-z0-9._-]{1,100}$/i.test(name)) teams.add(name);
    }
  }
  return { users, teams };
}

/** The login that most recently added `label`, from the pull request's event history. */
export async function labeler(deps: OverrideDeps, r: OverrideRequest): Promise<string | undefined> {
  let last: string | undefined;
  for (let page = 1; page <= 10; page++) {
    const events = await deps.getJson(`/repos/${r.repo}/issues/${r.pull}/events?per_page=100&page=${page}`);
    if (!Array.isArray(events)) return page === 1 ? undefined : last;
    for (const e of events as { event?: unknown; label?: { name?: unknown }; actor?: { login?: unknown } }[]) {
      if (e?.event === 'labeled' && e.label?.name === r.label && typeof e.actor?.login === 'string') last = e.actor.login;
    }
    if (events.length < 100) break;
  }
  return last;
}

export async function checkOverride(deps: OverrideDeps, r: OverrideRequest): Promise<OverrideVerdict> {
  const who = await labeler(deps, r);
  if (who === undefined) return { allowed: false, reason: `okproof could not tell who added the "${r.label}" label (no readable event history, or no token), so the override is refused.` };
  const text = await deps.codeowners();
  if (text === undefined) return { allowed: false, reason: `"${r.label}" was added by ${who}, but there is no CODEOWNERS file at the base commit to say who may approve it, so the override is refused.` };
  const owners = codeOwners(text);
  if (owners.users.has(who.toLowerCase())) return { allowed: true, reason: `"${r.label}" was added by code owner ${who}.` };
  for (const team of owners.teams) {
    const [org, slug] = team.split('/');
    const m = await deps.getJson(`/orgs/${org}/teams/${slug}/memberships/${who}`);
    if ((m as { state?: unknown } | undefined)?.state === 'active') return { allowed: true, reason: `"${r.label}" was added by ${who}, a member of code-owner team @${team}.` };
  }
  return { allowed: false, reason: `"${r.label}" was added by ${who}, who is not a code owner, so the override is refused. A code owner must add the label.` };
}

const CODEOWNERS_PATHS = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS'];

/** The deps for a GitHub Actions job: the REST API with the job token, CODEOWNERS read from the base commit with git. */
export function githubDeps(root: string, baseSha: string, env: NodeJS.ProcessEnv = process.env, rawFetch: typeof fetch = fetch): OverrideDeps {
  const fetchImpl = resilientFetch(rawFetch, env);
  const api = apiBase(env.GITHUB_API_URL);
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  return {
    async getJson(path) {
      if (!api || !token) return undefined;
      try {
        const res = await fetchImpl(`${api}${path}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' } });
        return res.ok ? await res.json() : undefined;
      } catch {
        return undefined;
      }
    },
    async codeowners() {
      for (const p of CODEOWNERS_PATHS) {
        const r = await gitAsync(root, ['show', `${baseSha}:${p}`]);
        if (r.ok) return r.out;
      }
      return undefined;
    },
  };
}

export function overridePolicyOn(flag: boolean | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return flag === true || env.OKPROOF_OVERRIDE_REQUIRES_CODE_OWNER === '1';
}
