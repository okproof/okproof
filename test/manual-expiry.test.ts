import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { addManualRecord, readManualEvidence } from '../src/manual-evidence.js';
import { parseProof } from '../src/proof.js';
import { cleanEnv } from './helpers/clean-env.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const proofText = '## #119 Manual\n- [ ] {#upcoming E1} Upcoming\n- [ ] {#none E1} No expiry\n- [ ] {#past E1} Expired\n- [ ] {#renewed E1} Renewed\n- [ ] {#foreign E1} Different commit\n';
const DAY = 86_400_000;
const BUILD = 'a'.repeat(40);

async function fixture(root: string, now: Date) {
  const day = (offset: number) => new Date(now.getTime() + offset * DAY).toISOString().slice(0, 10);
  const dir = join(root, '.okproof');
  const proof = parseProof(proofText);
  await mkdir(dir);
  await writeFile(join(dir, '119.md'), proofText);
  await writeFile(join(root, 'results.xml'), '<testsuite><testcase name="already automated [okproof:119.past] [okproof:119.foreign]"/></testsuite>');
  const add = (criterion: string, expires?: string, date = day(-5), build = BUILD) =>
    addManualRecord({ dir, proof, criterion: `119.${criterion}`, tester: 'alice', result: 'pass', build, date, expires });
  await add('upcoming', day(9));
  await add('none');
  await add('past', day(-1));
  await add('renewed', day(3));
  await add('renewed', day(90), day(-4));
  await add('foreign', day(1), day(-5), 'b'.repeat(40));
  return { dir, proof, day };
}

test('manual expiry distinguishes selected, expired, superseded and other-build records', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-expiry-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const now = new Date('2026-12-10T20:00:00Z');
  const { dir, proof, day } = await fixture(root, now);
  const m = await readManualEvidence(dir, proof, { now, commits: [BUILD], warnExpiryDays: 14 });
  assert.deepEqual(m.problems, []);
  assert.deepEqual([...m.evidence.keys()], ['119.upcoming', '119.none', '119.renewed']);
  assert.match(m.notes.join('\n'), new RegExp(`119\\.upcoming.*expires on ${day(9)}`));
  assert.match(m.notes.join('\n'), new RegExp(`119\\.past.*expired on ${day(-1)}`));
  assert.doesNotMatch(m.notes.join('\n'), /119\.(none|renewed|foreign).*expires on/);
  assert.deepEqual(m.evidence.get('119.upcoming'), { tester: 'alice', date: day(-5), signed: false, result: 'pass' });
  const onDay = await readManualEvidence(dir, proof, { now: new Date(`${day(9)}T23:59:59Z`), commits: [BUILD], warnExpiryDays: 14 });
  assert.ok(onDay.evidence.has('119.upcoming'), 'record is still eligible on its final UTC day');
  assert.match(onDay.notes.join('\n'), new RegExp(`119\\.upcoming.*expires on ${day(9)}`));
  const after = await readManualEvidence(dir, proof, { now: new Date(`${day(10)}T00:00:00Z`), commits: [BUILD], warnExpiryDays: 14 });
  assert.equal(after.evidence.has('119.upcoming'), false, 'record stops counting only after the expiry day');
});

test('manual check and gate share an advisory window without changing JSON or exit status', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-expiry-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { day } = await fixture(root, new Date());
  function run(args: string[], window?: string) {
    const r = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      env: cleanEnv({ OKPROOF_MANUAL_WARN_DAYS: window }),
      encoding: 'utf8',
    });
    assert.ifError(r.error);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return r.stdout;
  }
  const checked = run(['manual', 'check']);
  assert.match(checked, /119\.none.*no expiry/);
  assert.match(checked, new RegExp(`119\\.renewed.*expires ${day(90)}`));
  assert.match(checked, new RegExp(`119\\.upcoming.*expires on ${day(9)}`));
  assert.match(checked, new RegExp(`119\\.past.*expired on ${day(-1)}`));
  const narrow = run(['manual', 'check'], '2');
  assert.doesNotMatch(narrow, /119\.upcoming.*expires on/);
  assert.match(narrow, new RegExp(`119\\.upcoming.*expires ${day(9)}`));
  assert.match(run(['manual', 'check'], '1e2'), /119\.upcoming.*expires on/, 'invalid config falls back to default');

  const args = ['gate', '--results', 'results.xml', '--accept-manual', '--json'];
  const withWarning = JSON.parse(run(args, '10'));
  const withoutWarning = JSON.parse(run(args, '2'));
  assert.equal(withWarning.ok, true);
  assert.match(withWarning.notes.join('\n'), /119\.upcoming.*expires on/);
  assert.doesNotMatch(withoutWarning.notes.join('\n'), /119\.upcoming.*expires on/);
  assert.ok(withWarning.dirs[0].ledgers[0].proven);
  assert.deepEqual(withWarning.dirs[0].ledgers, withoutWarning.dirs[0].ledgers);
  assert.deepEqual(Object.keys(withWarning), Object.keys(withoutWarning));
});
