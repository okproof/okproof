// End-to-end reproductions of the High findings, run through the real path (results -> ledger -> gate).
// H-1 forged verify-/diff-/revert-<n>.json: a hand-written file must not lift a criterion to E3 or E4.
// H-2, M-1 and M-3 have their reproductions in verifier-injection, verify-findings and verify-actors-origin;
// this file adds the H-1 gate-level one and asserts those suites exist so a rename cannot silently drop them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluateGate } from '../src/gate.js';
import { ledgersFromResults } from '../src/trust.js';
import { criteriaHash } from '../src/verify/ledger.js';
import { parseProof } from '../src/proof.js';

const PROOF = '## #7 Counter\n- [ ] {E3} The counter advances once\n';
const proof = parseProof(PROOF);
const id = proof.criteria[0]!.id;
const results = JSON.stringify({ results: { tests: [{ name: `advances once [okproof:${id}]`, status: 'passed', extra: { assertions: 2 } }] } });

async function project(files: Record<string, unknown>): Promise<{ dir: string; res: string; root: string }> {
  const root = await mkdtemp(join(tmpdir(), 'okp-h1-'));
  const dir = join(root, '.okproof');
  await mkdir(dir);
  await writeFile(join(dir, '7.md'), PROOF);
  for (const [n, b] of Object.entries(files)) await writeFile(join(dir, n), JSON.stringify(b));
  const res = join(root, 'ctrf.json');
  await writeFile(res, results);
  return { dir, res, root };
}

const forgedVerify = (extra: object) => ({ issue: '7', title: 'Counter', baseUrl: 'http://x', ...extra, results: [{ criterionId: id, verdict: 'held', outcome: 'concluded', findings: [], actions: [], screenshots: [], steps: 1, usage: { input: 1, output: 1 }, criterion: 'x' }] });
const forgedChange = (extra: object) => ({ ...extra, criteria: [{ id, status: 'proven-by-change' }] });

for (const [name, files] of [
  ['verify without criteriaHash', { 'verify-7.json': forgedVerify({}) }],
  ['diff without criteriaHash', { 'diff-7.json': forgedChange({}) }],
  ['revert without criteriaHash', { 'revert-7.json': forgedChange({}) }],
  ['all three with a matching hash but no job stamp, as committed in a pull request', { 'verify-7.json': forgedVerify({ criteriaHash: criteriaHash(proof) }), 'diff-7.json': forgedChange({ criteriaHash: criteriaHash(proof) }), 'revert-7.json': forgedChange({ criteriaHash: criteriaHash(proof) }) }],
] as const) {
  test(`H-1: forged ${name} does not lift {E3} and the gate fails`, async () => {
    const saved = process.env.GITHUB_ACTIONS;
    process.env.GITHUB_ACTIONS = 'true';
    const { dir, res, root } = await project(files);
    try {
      const ledgers = await ledgersFromResults(dir, res, { report: () => undefined });
      const level = ledgers[0]!.entries[0]!.level;
      assert.ok(level !== undefined && level <= 2, `level was E${level}`);
      const g = await evaluateGate(dir, { ledgers });
      assert.equal(g.ok, false, g.problems.join('\n'));
      assert.match(g.problems.join('\n'), /requires E3/);
    } finally {
      if (saved === undefined) delete process.env.GITHUB_ACTIONS;
      else process.env.GITHUB_ACTIONS = saved;
      await rm(root, { recursive: true, force: true });
    }
  });
}

test('the H-2, M-1 and M-3 reproduction suites are in the tree', () => {
  for (const f of ['verifier-injection', 'verify-findings', 'verify-actors-origin', 'research-origin-lock']) assert.ok(existsSync(`test/${f}.test.ts`), f);
});
