import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyLedger, sha256 } from '../src/attestation.js';
import { runIdentity } from '../src/results-merge.js';

test('runIdentity records the workflow file and the ref', () => {
  const r = runIdentity({ GITHUB_WORKFLOW_REF: 'o/r/.github/workflows/ci.yml@refs/heads/main', GITHUB_REF: 'refs/heads/main' } as NodeJS.ProcessEnv);
  assert.equal(r.workflow, 'o/r/.github/workflows/ci.yml');
  assert.equal(r.ref, 'refs/heads/main');
  assert.equal(runIdentity({ GITHUB_REF: '--evil' } as NodeJS.ProcessEnv).ref, undefined);
});

async function ledger(run: object): Promise<{ file: string; dir: string; bytes: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'okp-pin-'));
  const bytes = JSON.stringify({ issue: '1', proven: true, entries: [], run });
  const file = join(dir, 'ledger-1.json');
  await writeFile(file, bytes);
  return { file, dir, bytes };
}

const ok = (bytes: string) => (_c: string, args: string[]) => {
  seen.push(args);
  const stdout = JSON.stringify([{ verificationResult: { statement: { subject: [{ digest: { sha256: sha256(bytes) } }], predicate: { result: 'proven', commit: 'c', ledgers: [{ sha256: sha256(bytes) }] } } } }]);
  return { status: 0, stdout, stderr: '' };
};
let seen: string[][] = [];

test('verify pins the signer workflow and ref the ledger records, unless --no-pin', async () => {
  const l = await ledger({ workflow: 'o/r/.github/workflows/ci.yml', ref: 'refs/heads/main' });
  try {
    seen = [];
    const r = await verifyLedger(l.file, 'o/r', ok(l.bytes));
    assert.equal(r.ok, true);
    const a = seen[0]!;
    assert.equal(a[a.indexOf('--signer-workflow') + 1], 'o/r/.github/workflows/ci.yml');
    assert.equal(a[a.indexOf('--source-ref') + 1], 'refs/heads/main');
    assert.match(r.lines.join('\n'), /pinned from the ledger's run record/);
    seen = [];
    await verifyLedger(l.file, 'o/r', ok(l.bytes), { noPin: true });
    assert.equal(seen[0]!.includes('--signer-workflow'), false);
    seen = [];
    await verifyLedger(l.file, 'o/r', ok(l.bytes), { signerWorkflow: 'o/r/.github/workflows/other.yml' });
    assert.equal(seen[0]![seen[0]!.indexOf('--signer-workflow') + 1], 'o/r/.github/workflows/other.yml');
  } finally {
    await rm(l.dir, { recursive: true, force: true });
  }
});

test('a ledger that records nothing is verified with --repo alone, as before', async () => {
  const l = await ledger({});
  try {
    seen = [];
    await verifyLedger(l.file, 'o/r', ok(l.bytes));
    assert.equal(seen[0]!.includes('--signer-workflow'), false);
    assert.equal(seen[0]!.includes('--source-ref'), false);
  } finally {
    await rm(l.dir, { recursive: true, force: true });
  }
});
