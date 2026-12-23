import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = 'examples/offline-walkthrough';
const artifact = root + '/walkthrough.html';
const generate = () => spawnSync(process.execPath, [root + '/generate.mjs', '--check'], { encoding: 'utf8', timeout: 30000 });
const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex');

function source(html: string, id: string): string {
  // Decode the five HTML escapes produced for text, in one pass (so literal entities survive).
  const raw = html.split('<code id="' + id + '">')[1]?.split('</code>')[0];
  assert.ok(raw, 'missing data block ' + id);
  const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
  return raw.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => entities[entity]!);
}

test('the offline artifact reproduces from the proof and real test results [okproof:140.1]', () => {
  const r = generate();
  assert.equal(r.status, 0, r.error?.message ?? r.stdout + r.stderr);
  const html = readFileSync(artifact, 'utf8');
  const proof = source(html, 'proof-input');
  const results = source(html, 'test-results');
  const ledger = JSON.parse(source(html, 'ledger-output'));
  assert.equal(ledger.proof_sha256, fingerprint(proof));
  assert.equal(ledger.results_sha256, fingerprint(results));
  assert.deepEqual(JSON.parse(results).results.tests.map((t: { status: string }) => t.status), ['passed', 'failed']);
});

test('the walkthrough identifies met, failed, and untested evidence and the blocked gate [okproof:140.2]', () => {
  const html = readFileSync(artifact, 'utf8');
  const ledger = JSON.parse(source(html, 'ledger-output'));
  const gate = JSON.parse(source(html, 'gate-output'));
  assert.deepEqual(ledger.entries.map((e: { verdict: string; tests: unknown[] }) => [e.verdict, e.tests.length]),
    [['met', 1], ['failed', 1], ['untested', 0]]);
  assert.deepEqual(gate.dirs[0].ledgers[0].criteria.map((e: { verdict: string; tests: number }) => [e.verdict, e.tests]),
    [['met', 1], ['failed', 1], ['untested', 0]]);
  assert.equal(ledger.proven, false);
  assert.equal(gate.ok, false);
  // Check the displayed notice independently of the inline markup used to style it.
  const notices = Array.from(html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi), ([, body]) =>
    body!.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim())
    .filter((text) => text.startsWith('Gate exit code:'));
  assert.deepEqual(notices.map((text) => /^Gate exit code:\s*(\d+)(?:\s*\.|$)/.exec(text)?.[1]), ['1'],
    'the walkthrough must display exactly one blocked-gate exit code');
});

test('the shareable HTML has no automatic external loads and includes reproduction instructions [okproof:140.3]', () => {
  const html = readFileSync(artifact, 'utf8');
  assert.match(html, /Content-Security-Policy.*default-src 'none'/);
  assert.doesNotMatch(html, /<(?:script|link|img|iframe|object|embed)\b|url\(/i);
  assert.match(html, /href="#reproduce"/);
  assert.match(html, /node examples\/offline-walkthrough\/generate\.mjs/);
});
