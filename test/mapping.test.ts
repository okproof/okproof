import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMapping, parseMapping, readMapping } from '../src/mapping.js';
import { prepareOutcomes } from '../src/prepare.js';

const outcomes = [
  { title: 'Signs in with a password', status: 'passed', file: 'tests/auth.test.ts', assertions: 1 },
  { title: 'Locks out after 5 tries', status: 'passed', file: 'tests/other.test.ts', assertions: 1 },
  { title: 'Already tagged [okproof:1.a]', status: 'passed' },
];

test('mapping adds the tag to tests named by title, honours file, skips unmatched with a line', () => {
  const m = parseMapping(JSON.stringify({ '7.login': ['Signs in with a password'], '7.lock': [{ title: 'Locks out after 5 tries', file: 'tests/auth.test.ts' }], '1.a': ['Already tagged'] }));
  assert.deepEqual(m.problems, []);
  const r = applyMapping(outcomes, m);
  assert.equal(r.outcomes[0]!.title, 'Signs in with a password [okproof:7.login]');
  assert.equal(r.outcomes[1]!.title, 'Locks out after 5 tries');
  assert.equal(r.outcomes[2]!.title, 'Already tagged [okproof:1.a]');
  assert.equal(r.lines.length, 1);
  assert.match(r.lines[0]!, /maps 7\.lock/);
});

test('mapping reports a malformed file and a bad id', () => {
  assert.match(parseMapping('{').problems[0]!, /not valid JSON/);
  assert.match(parseMapping('[]').problems[0]!, /must be an object/);
  assert.match(parseMapping(JSON.stringify({ nope: ['a'] })).problems[0]!, /not a criterion id/);
});

test('prepareOutcomes applies <dir>/mapping.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-map-'));
  try {
    assert.equal((await readMapping(dir)).entries.length, 0);
    await writeFile(join(dir, 'mapping.json'), JSON.stringify({ '7.login': ['Signs in with a password'] }));
    const lines: string[] = [];
    const p = await prepareOutcomes(outcomes, { dir, report: (l) => lines.push(l) });
    assert.match(p.outcomes[0]!.title, /\[okproof:7\.login\]/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('applyMapping: suffix and exact matches, tags in mapping order, and linear time on a large run', () => {
  const outcomes = [
    { title: 'Login > signs in with a password', status: 'passed' as const, evidence: 'passed' },
    { title: 'signs in with a password', status: 'passed' as const, evidence: 'passed', file: 'tests/auth.test.ts' },
  ];
  const r = applyMapping(outcomes, { entries: [{ id: '1.b', title: 'signs in with a password' }, { id: '1.a', title: 'signs in with a password', file: 'auth.test.ts' }], problems: [] });
  assert.equal(r.outcomes[0]!.title, 'Login > signs in with a password [okproof:1.b]');
  assert.equal(r.outcomes[1]!.title, 'signs in with a password [okproof:1.b] [okproof:1.a]');
  assert.deepEqual(r.lines, []);

  const many = Array.from({ length: 20000 }, (_, i) => ({ title: `suite > case ${i} works`, status: 'passed' as const, evidence: 'passed' }));
  const entries = Array.from({ length: 2000 }, (_, i) => ({ id: `1.m${i}`, title: `case ${i * 9} works` }));
  const t = performance.now();
  const big = applyMapping(many, { entries, problems: [] });
  assert.ok(performance.now() - t < 3000, 'applyMapping must not compare every test with every entry');
  assert.equal(big.outcomes.filter((o) => o.title.includes('[okproof:1.m')).length, 2000);
});

test('outcome mapping, relevance lint and quarantine use the same relative proof directory', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okp-prepare-cwd-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const dir = '.proof-fixture';
  await mkdir(join(cwd, dir));
  await mkdir(join(cwd, 'tests'));
  const title = 'Signs in with a password';
  const taggedTitle = title + ' [okproof:' + '7.login]';
  await writeFile(join(cwd, dir, '7.md'), '## #7 Login\n- [ ] {#login} Signs in with a password\n');
  await writeFile(join(cwd, dir, 'mapping.json'), JSON.stringify({ '7.login': [title] }));
  await writeFile(join(cwd, dir, 'quarantine.json'), JSON.stringify([{ test: taggedTitle, owner: 'fixture', expires: '2027-12-31' }]));
  await writeFile(join(cwd, 'tests', 'auth.test.js'), `test("${taggedTitle}", () => { expect(password()).toBe(true); });\n`);
  const p = await prepareOutcomes([{ title, status: 'flaky', file: 'tests/auth.test.js' }], {
    dir, cwd, lint: { strictRelevance: true }, allowQuarantined: true, now: new Date('2026-12-23'),
  });
  assert.equal(p.outcomes[0]!.title, taggedTitle);
  assert.equal(p.outcomes[0]!.quarantined?.owner, 'fixture');
  assert.equal(p.lint?.filesScanned, 1);
  assert.deepEqual(p.lint?.untested, []);
  assert.equal(p.lintOk, true);
});
