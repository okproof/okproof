import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseProof } from '../src/proof.js';
import { syncProofFile } from '../src/sync.js';
import { addStableIds, migrateStableIds, positionalCriteria, retag, slugFor } from '../src/stable-ids.js';

test('slugFor makes readable unique slugs with at least one letter', () => {
  const taken = new Set<string>();
  assert.equal(slugFor('A user can sign in with a password', taken), 'sign-password');
  assert.equal(slugFor('A user can sign in with a password', taken), 'sign-password-2');
  assert.match(slugFor('404', new Set()), /[a-z]/);
  assert.match(slugFor('!!!', new Set()), /^criterion$/);
  assert.equal(slugFor('Zahlung wird einmal abgebucht', new Set()), 'zahlung-wird-einmal-abgebucht');
});

test('sync writes a stable id for new criteria with stableIds, and positional ids without', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-sid-'));
  try {
    const body = '- [ ] A member can upgrade to Pro\n- [ ] A member can cancel\n';
    const r = await syncProofFile({ dir, issue: 7, title: 'Plans', body, cwd: dir, stableIds: true });
    assert.deepEqual(r.added.map((a) => a.id), ['7.member-upgrade-pro', '7.member-cancel']);
    const p = parseProof(await readFile(join(dir, '7.md'), 'utf8'));
    assert.ok(p.criteria.every((c) => c.stableId !== undefined));

    const dir2 = join(dir, 'pos');
    const r2 = await syncProofFile({ dir: dir2, issue: 7, title: 'Plans', body, cwd: dir });
    assert.deepEqual(r2.added.map((a) => a.id), ['7.1', '7.2']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sync keeps positional ids a file already has and gives only new criteria a slug', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-sid-keep-'));
  try {
    await writeFile(join(dir, '7.md'), '## #7 Plans\n- [ ] A member can upgrade to Pro\n');
    const r = await syncProofFile({ dir, issue: 7, title: 'Plans', body: '- [ ] A member can upgrade to Pro\n- [ ] Invoices are emailed\n', cwd: dir, stableIds: true });
    assert.deepEqual(r.unchanged.map((u) => u.id), ['7.1']);
    assert.deepEqual(r.added.map((a) => a.id), ['7.invoices-emailed']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('addStableIds keeps existing ids, levels and fenced examples', () => {
  const src = '## #9 T\n- [ ] {#login} A user can sign in\n- [ ] {E3} Payments are charged once\n```\n- [ ] not a criterion\n```\n- [ ] Passwords reset\n';
  const { text, rewrites } = addStableIds(src);
  assert.deepEqual(rewrites, [
    { from: '9.2', to: '9.payments-charged-once' },
    { from: '9.3', to: '9.passwords-reset' },
  ]);
  const p = parseProof(text);
  assert.equal(p.criteria.length, 3);
  assert.equal(p.criteria[1]!.level, 3);
  assert.deepEqual(positionalCriteria(p), []);
  assert.ok(text.includes('- [ ] not a criterion'));
});

test('retag rewrites old ids, with or without a hash, and leaves others alone', () => {
  const r = retag("test('a [okproof:9.2#a1b2c3d4] and [okproof:9.3] and [okproof:9.4]')", [
    { from: '9.2', to: '9.x-y' },
    { from: '9.3', to: '9.z-w' },
  ]);
  assert.equal(r.text, "test('a [okproof:9.x-y#a1b2c3d4] and [okproof:9.z-w] and [okproof:9.4]')");
  assert.equal(r.changed, 2);
});

test('migrateStableIds rewrites the proof file and the test tags; dry run writes nothing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'okp-mig-'));
  try {
    await mkdir(join(root, '.okproof'));
    await mkdir(join(root, 'tests'));
    await writeFile(join(root, '.okproof', '9.md'), '## #9 T\n- [ ] Passwords reset\n- [ ] Sessions expire\n');
    const spec = "test('resets [okproof:9.1]', () => { expect(1).toBe(1); });\ntest('expires [okproof:9.2]', () => { expect(1).toBe(1); });\n";
    await writeFile(join(root, 'tests', 'a.spec.ts'), spec);
    const dry = await migrateStableIds({ dir: join(root, '.okproof'), root, dryRun: true });
    assert.equal(dry.files[0]!.rewrites.length, 2);
    assert.equal(await readFile(join(root, 'tests', 'a.spec.ts'), 'utf8'), spec);
    const r = await migrateStableIds({ dir: join(root, '.okproof'), root });
    assert.equal(r.retagged[0]!.tags, 2);
    const after = await readFile(join(root, 'tests', 'a.spec.ts'), 'utf8');
    assert.match(after, /\[okproof:9\.passwords-reset\]/);
    assert.match(after, /\[okproof:9\.sessions-expire\]/);
    assert.equal((await migrateStableIds({ dir: join(root, '.okproof'), root })).files.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
