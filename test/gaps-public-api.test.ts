import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as root from '../src/index.js';
import * as verifyEntry from '../src/verify/index.js';

test('the root entry point does not re-export internals', () => {
  for (const internal of ['ScriptedModel', 'SYSTEM_PROMPT', 'TOOLS', 'Cdp', 'PROBES', 'Detectors', 'execute', 'verifyCriterion']) {
    assert.equal(internal in root, false, `${internal} must not be exported from the root`);
  }
});

test('what the root keeps is the same object as at the entry point, and the entry point still has the internals', () => {
  assert.equal(root.verify, verifyEntry.verify);
  assert.equal(root.AnthropicModel, verifyEntry.AnthropicModel);
  assert.ok('ScriptedModel' in verifyEntry && 'SYSTEM_PROMPT' in verifyEntry && 'TOOLS' in verifyEntry);
  for (const name of ['buildLedger', 'parseProof', 'evaluateGate', 'finalize', 'parseJUnit', 'parseCTRF', 'lintTests', 'startMcpServer']) assert.ok(name in root, name);
});
