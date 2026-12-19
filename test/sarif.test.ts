import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLedger, parseProof } from '../src/index.js';
import { buildSarif } from '../src/sarif.js';

const proof = parseProof('## #7 Login\n- [ ] Signs in\n- [ ] Shows errors\n- [ ] Locks out\n');
const ledger = buildLedger(proof, [
  { title: 'sign in [okproof:7.1]', status: 'passed', assertions: 1 },
  { title: 'errors [okproof:7.2]', status: 'failed', assertions: 1 },
]);

test('SARIF has one result per unmet criterion with the proof file line and the claiming test', () => {
  const group = {
    dir: '.okproof',
    ledgers: [ledger],
    proofLines: new Map([
      ['7.1', { file: '.okproof/7.md', line: 2 }],
      ['7.2', { file: '.okproof/7.md', line: 3 }],
      ['7.3', { file: '.okproof/7.md', line: 4 }],
    ]),
    locations: new Map([['7.2', { file: 'tests/login.spec.ts', line: 12 }]]),
  };
  const log = buildSarif([group]);
  // Structure required by SARIF 2.1.0 for the parts okproof writes.
  assert.equal(log.version, '2.1.0');
  assert.match(log.$schema, /sarif-2\.1\.0/);
  assert.equal(log.runs.length, 1);
  const run = log.runs[0]!;
  assert.equal(run.tool.driver.name, 'okproof');
  assert.equal(run.results.length, 2);
  const ruleIds = new Set(run.tool.driver.rules.map((r) => r.id));
  for (const r of run.results) {
    assert.ok(ruleIds.has(r.ruleId));
    assert.ok(['error', 'warning'].includes(r.level));
    assert.equal(typeof r.message.text, 'string');
    assert.ok(r.locations[0]!.physicalLocation.region.startLine >= 1);
    assert.ok(!r.locations[0]!.physicalLocation.artifactLocation.uri.includes(String.fromCharCode(92)));
  }
  const failed = run.results.find((r) => r.partialFingerprints['okproof/criterionId'] === '7.2')!;
  assert.equal(failed.locations[0]!.physicalLocation.region.startLine, 3);
  assert.equal(failed.relatedLocations![0]!.physicalLocation.artifactLocation.uri, 'tests/login.spec.ts');
  assert.deepEqual(JSON.parse(JSON.stringify(log)), log);
});

test('SARIF leaves out criteria with no usable location and has no results when all are met', () => {
  assert.equal(buildSarif([{ dir: 'd', ledgers: [ledger] }]).runs[0]!.results.length, 0);
  const met = buildLedger(parseProof('## #8 T\n- [ ] A\n'), [{ title: 'a [okproof:8.1]', status: 'passed', assertions: 1 }]);
  assert.equal(buildSarif([{ dir: 'd', ledgers: [met], proofLines: new Map([['8.1', { file: 'x.md', line: 1 }]]) }]).runs[0]!.results.length, 0);
  const evil = buildSarif([{ dir: 'd', ledgers: [ledger], proofLines: new Map([['7.2', { file: '../../etc/passwd', line: 1 }]]) }]);
  assert.equal(evil.runs[0]!.results.length, 0);
});
