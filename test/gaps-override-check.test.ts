import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkOverride, codeOwners, labeler, overridePolicyOn, type OverrideDeps } from '../src/override-check.js';

const LABEL = 'okproof-criteria-change';
const req = { label: LABEL, repo: 'o/r', pull: 5 };
const events = (...who: string[]) => who.map((login) => ({ event: 'labeled', label: { name: LABEL }, actor: { login } }));
const deps = (over: Partial<{ events: unknown; owners: string | undefined; team: unknown }>): OverrideDeps => ({
  async getJson(path) {
    if (path.includes('/events')) return 'events' in over ? over.events : events('alice');
    if (path.includes('/teams/')) return over.team;
    return undefined;
  },
  async codeowners() {
    return 'owners' in over ? over.owners : '* @bob\n/docs/ @alice @o/reviewers # comment\n';
  },
});

test('codeOwners reads users and teams, ignoring comments and e-mail owners', () => {
  const o = codeOwners('# top\n* @Bob a@b.co\n/x @o/team @carol\n');
  assert.deepEqual([...o.users].sort(), ['bob', 'carol']);
  assert.deepEqual([...o.teams], ['o/team']);
});

test('the latest labeler is the one that counts', async () => {
  assert.equal(await labeler(deps({ events: events('mallory', 'alice') }), req), 'alice');
});

test('an override by a code owner stands; by anyone else it is refused', async () => {
  assert.equal((await checkOverride(deps({}), req)).allowed, true);
  const no = await checkOverride(deps({ events: events('mallory') }), req);
  assert.equal(no.allowed, false);
  assert.match(no.reason, /mallory, who is not a code owner/);
});

test('a team owner counts through an active membership only', async () => {
  const d = (state: string) => deps({ events: events('dave'), team: { state } });
  assert.equal((await checkOverride(d('active'), req)).allowed, true);
  assert.equal((await checkOverride(d('pending'), req)).allowed, false);
});

test('unknown labeler or missing CODEOWNERS refuses the override (fail closed)', async () => {
  assert.equal((await checkOverride(deps({ events: undefined }), req)).allowed, false);
  assert.equal((await checkOverride(deps({ owners: undefined }), req)).allowed, false);
});

test('the policy is a flag or OKPROOF_OVERRIDE_REQUIRES_CODE_OWNER=1', () => {
  assert.equal(overridePolicyOn(undefined, {}), false);
  assert.equal(overridePolicyOn(true, {}), true);
  assert.equal(overridePolicyOn(false, { OKPROOF_OVERRIDE_REQUIRES_CODE_OWNER: '1' }), true);
});
