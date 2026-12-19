import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildLedger } from '../src/ledger.js';
import { parseProof } from '../src/proof.js';
import { buildProofPage, readPageRuns, runPageCommand } from '../src/proof-page.js';

const proof = parseProof('## #7 Demo <b>\n- [ ] First <script>alert(1)</script>\n- [ ] Second\n');
const ledger = (second: 'passed' | 'failed') =>
  buildLedger(proof, [
    { title: 'a [okproof:7.1]', status: 'passed', assertions: 2 },
    { title: 'b [okproof:7.2]', status: second, assertions: 2 },
  ]);

test('the page shows the verdict history per criterion, escapes text and lists digests', () => {
  const html = buildProofPage([
    { label: 'run1/ledger-7.json', ledger: ledger('failed'), sha256: 'a'.repeat(64) },
    { label: 'run2/ledger-7.json', ledger: ledger('passed'), sha256: 'b'.repeat(64) },
  ]);
  assert.ok(!html.includes('<script>alert'));
  assert.match(html, /&lt;script&gt;alert/);
  assert.match(html, /run1\/ledger-7\.json/);
  assert.match(html, /<td class="failed">failed<\/td><td class="met">met<\/td>/);
  assert.match(html, /a{64}/);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /<span class="met">proven<\/span>/);
});

test('page command reads ledger files, records their sha256 and writes one file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-page-'));
  await writeFile(join(dir, 'ledger-7.json'), JSON.stringify(ledger('passed')));
  const runs = await readPageRuns([dir]);
  assert.equal(runs.length, 1);
  assert.match(runs[0]!.sha256, /^[0-9a-f]{64}$/);
  const out = join(dir, 'page.html');
  assert.equal(await runPageCommand(['--out', out, '--title', 'My repo', dir]), 0);
  const html = await readFile(out, 'utf8');
  assert.match(html, /<title>My repo<\/title>/);
  assert.match(html, new RegExp(runs[0]!.sha256));
  assert.equal(await runPageCommand([]), 2);
});

test('an invalid ledger is refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-page-'));
  await writeFile(join(dir, 'ledger-1.json'), '{"nope":1}');
  await assert.rejects(readPageRuns([dir]), /not a valid okproof ledger/);
});
