import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectCi } from '../src/ci.js';
import { resolvePolicy } from '../src/policy.js';
import { producedStamp } from '../src/evidence.js';

test('detectCi: GitHub Actions is recognised; anything else is not CI', () => {
  assert.equal(detectCi({}), undefined);
  assert.equal(detectCi({ GITHUB_RUN_ID: '5' }), undefined, 'a run id alone does not make a CI job');
  assert.deepEqual(detectCi({ GITHUB_ACTIONS: 'true', GITHUB_RUN_ID: '5', GITHUB_RUN_ATTEMPT: '2', GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: 'abc' }), { provider: 'github-actions', runId: '5', runAttempt: '2', repository: 'o/r', sha: 'abc' });
  assert.deepEqual(producedStamp({ GITHUB_RUN_ID: '5' }), { runId: '5', runAttempt: '', repository: '', sha: '' });
});

test('resolvePolicy: a flag wins over its variable, which wins over the default', () => {
  assert.equal(resolvePolicy({}, {}).minLevel, 2);
  assert.equal(resolvePolicy({}, { OKPROOF_MIN_LEVEL: 'E3' }).minLevel, 3);
  assert.equal(resolvePolicy({ minLevel: 1 }, { OKPROOF_MIN_LEVEL: 'E3' }).minLevel, 1);
  assert.equal(resolvePolicy({ requireBase: undefined }, { OKPROOF_REQUIRE_BASE: '1' }).requireBase, true);
  assert.equal(resolvePolicy({ strictAssertions: false }, { OKPROOF_STRICT_ASSERTIONS: '1' }).strictAssertions, false);
});
