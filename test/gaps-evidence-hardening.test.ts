// DOC-3: lint-upgraded evidence is recorded and can be excluded. DOC-5: a committed E3 is capped at E2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyLintToOutcomes } from '../src/lint.js';
import { buildLedger, parseLedgerText, type TestOutcome } from '../src/ledger.js';
import { parseProof } from '../src/proof.js';
import { committedLevel } from '../src/committed-cap.js';
import { evaluateGate } from '../src/gate.js';

const proof = parseProof('## #7 Counter\n- [ ] Counts once\n');

test('a count supplied by lint is recorded as lint-upgraded, and excluded under the strict policy', () => {
  const raw: TestOutcome[] = [{ title: 'pays once [okproof:7.1]', status: 'passed', evidence: 'passed' }];
  const { outcomes, upgraded } = applyLintToOutcomes(raw, [], [{ file: 'a.test.ts', line: 1, ids: ['7.1'], name: 'pays once', reason: 'ok' } as never]);
  assert.equal(upgraded.length, 1);
  assert.equal(outcomes[0]!.assertionsFrom, 'lint');
  const normal = buildLedger(proof, outcomes);
  assert.equal(normal.entries[0]!.verdict, 'met');
  assert.deepEqual(normal.entries[0]!['lint-upgraded'], ['pays once [okproof:7.1]']);
  assert.equal(parseLedgerText(JSON.stringify(normal)).ok, true, 'the field passes ledger validation');
  const strict = buildLedger(proof, outcomes, { excludeLintUpgraded: true });
  assert.equal(strict.entries[0]!.verdict, 'unproven');
  // A count the runner reported is never marked.
  const reported = buildLedger(proof, [{ title: 'pays once [okproof:7.1]', status: 'passed', evidence: 'p', assertions: 2 }], { excludeLintUpgraded: true });
  assert.equal(reported.entries[0]!.verdict, 'met');
  assert.equal(reported.entries[0]!['lint-upgraded'], undefined);
});

test('committedLevel caps E3 at E2 unless the adversarial evidence is valid now', () => {
  assert.equal(committedLevel({ verdict: 'met', level: 3 }, undefined), 2);
  assert.equal(committedLevel({ verdict: 'met', level: 3 }, { verified: true }), 3);
  assert.equal(committedLevel({ verdict: 'met', level: 3 }, { byChange: true }), 3);
  assert.equal(committedLevel({ verdict: 'met', level: 1 }, undefined), 1);
});

test('a hand-written committed ledger that claims E3 does not pass an E3 criterion', async () => {
  const root = await mkdtemp(join(tmpdir(), 'okp-cap-'));
  const dir = join(root, '.okproof');
  await mkdir(dir);
  const text = '## #7 Counter\n- [ ] {E3} Counts once\n';
  await writeFile(join(dir, '7.md'), text);
  try {
    const p = parseProof(text);
    const ledger = buildLedger(p, [{ title: 'x [okproof:7.1]', status: 'passed', evidence: 'p', assertions: 1 }], { adversarial: new Map([['7.1', { verified: true }]]) });
    assert.equal(ledger.entries[0]!.level, 3);
    await writeFile(join(dir, 'ledger-7.json'), JSON.stringify({ ...ledger, proof_sha256: undefined }));
    const g = await evaluateGate(dir);
    assert.equal(g.ok, false, g.problems.join('\n'));
    assert.match(g.problems.join(' '), /has E2 evidence but requires E3/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
