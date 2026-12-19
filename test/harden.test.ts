import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hardenRepro, replayConfirmsFix, runHardenCommand } from '../src/harden.js';
import { claimedCriteria } from '../src/proof.js';
import type { ReproFile } from '../src/verify/types.js';

const repro: ReproFile = {
  version: 1,
  criterionId: '142.1',
  baseUrl: 'http://localhost:3000',
  actions: [
    { type: 'goto', url: 'http://localhost:3000/billing?x=1' },
    { type: 'click', role: 'button', name: 'Upgrade "now"', nth: 0 },
    { type: 'type', role: 'textbox', name: 'Seats', nth: 1, text: '5' },
    { type: 'assertText', text: 'Pro plan', present: true },
    { type: 'assertNoProblems' },
    { type: 'assertUrl', includes: '/billing' },
  ],
  violations: [{ title: 'Upgrade [okproof:999.9] fails\nsilently', expected: 'x', actual: 'y', assertIndex: 3 }],
  detectors: [],
};

test('the generated test is deterministic, tagged to the criterion, and carries the assertions', () => {
  const a = hardenRepro(repro);
  assert.equal(a.source, hardenRepro(repro).source);
  assert.equal(a.assertions, 2);
  assert.deepEqual(a.skipped, ['assertNoProblems']);
  assert.match(a.source, /page\.getByRole\("button", \{ name: "Upgrade \\"now\\"", exact: true \}\)\.nth\(0\)\.click\(\)/);
  assert.match(a.source, /page\.goto\(new URL\("\/billing\?x=1", base\)/);
  assert.match(a.source, /toContain\("Pro plan"\)/);
  assert.match(a.source, /not hardened: assertNoProblems/);
});

test('a model-written title cannot add a second criterion tag', () => {
  const tags = claimedCriteria(hardenRepro(repro).source);
  assert.deepEqual(tags, ['142.1']);
});

test('a repro with no assertion that can be written is refused', () => {
  assert.throws(() => hardenRepro({ ...repro, actions: [{ type: 'goto', url: '/' }, { type: 'assertNoProblems' }], violations: [] }), /would prove nothing/);
});

test('replayConfirmsFix needs a completed replay that no longer reproduces', () => {
  const ok = JSON.stringify({ results: [{ file: '142.1.json', criterionId: '142.1', reproduced: false }] });
  assert.equal(replayConfirmsFix(ok, '142.1.json', '142.1'), undefined);
  assert.match(replayConfirmsFix(ok.replace('false', 'true'), '142.1.json', '142.1')!, /still reproduces/);
  assert.match(replayConfirmsFix(ok, 'other.json', '142.1')!, /no entry/);
  assert.match(replayConfirmsFix('nope', '142.1.json', '142.1')!, /not valid JSON/);
  assert.match(replayConfirmsFix(JSON.stringify({ results: [{ file: '142.1.json', criterionId: '142.1', reproduced: false, aborted: true }] }), '142.1.json', '142.1')!, /did not complete/);
});

test('the command writes the test once and never overwrites it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-harden-'));
  const file = join(dir, '142.1.json');
  await writeFile(file, JSON.stringify(repro));
  const out = join(dir, 'out', 'a.spec.ts');
  assert.equal(await runHardenCommand([file, '--out', out]), 0);
  assert.match(await readFile(out, 'utf8'), /\[okproof:142\.1\]/);
  assert.equal(await runHardenCommand([file, '--out', out]), 2);
  const replays = join(dir, 'replays.json');
  await writeFile(replays, JSON.stringify({ results: [{ file: '142.1.json', criterionId: '142.1', reproduced: true }] }));
  assert.equal(await runHardenCommand([file, '--out', join(dir, 'b.spec.ts'), '--replays', replays]), 2);
  assert.equal(await runHardenCommand([]), 2);
});
