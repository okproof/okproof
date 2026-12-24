import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMapping, parseMapping, readMapping } from '../src/mapping.js';
import { prepareOutcomes } from '../src/prepare.js';

const outcomes = [
  { title: 'Shows the selected color', status: 'passed', file: 'tests/palette.test.ts', assertions: 1 },
  { title: 'Keeps the shape centered', status: 'passed', file: 'tests/other.test.ts', assertions: 1 },
  { title: 'Already tagged [okproof:1.a]', status: 'passed' },
];

test('mapping adds the tag to tests named by title, honours file, skips unmatched with a line', () => {
  const m = parseMapping(JSON.stringify({ '7.color': ['Shows the selected color'], '7.shape': [{ title: 'Keeps the shape centered', file: 'tests/palette.test.ts' }], '1.a': ['Already tagged'] }));
  assert.deepEqual(m.problems, []);
  const r = applyMapping(outcomes, m);
  assert.equal(r.outcomes[0]!.title, 'Shows the selected color [okproof:7.color]');
  assert.equal(r.outcomes[1]!.title, 'Keeps the shape centered');
  assert.equal(r.outcomes[2]!.title, 'Already tagged [okproof:1.a]');
  assert.equal(r.lines.length, 1);
  assert.match(r.lines[0]!, /maps 7\.shape/);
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
    await writeFile(join(dir, 'mapping.json'), JSON.stringify({ '7.color': ['Shows the selected color'] }));
    const lines: string[] = [];
    const p = await prepareOutcomes(outcomes, { dir, report: (l) => lines.push(l) });
    assert.match(p.outcomes[0]!.title, /\[okproof:7\.color\]/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('applyMapping: suffix and exact matches, tags in mapping order, and linear time on a large run', () => {
  const outcomes = [
    { title: 'Palette > shows the selected color', status: 'passed' as const, evidence: 'passed' },
    { title: 'shows the selected color', status: 'passed' as const, evidence: 'passed', file: 'tests/palette.test.ts' },
  ];
  const r = applyMapping(outcomes, { entries: [{ id: '1.b', title: 'shows the selected color' }, { id: '1.a', title: 'shows the selected color', file: 'palette.test.ts' }], problems: [] });
  assert.equal(r.outcomes[0]!.title, 'Palette > shows the selected color [okproof:1.b]');
  assert.equal(r.outcomes[1]!.title, 'shows the selected color [okproof:1.b] [okproof:1.a]');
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
  const title = 'Shows the selected color';
  const taggedTitle = title + ' [okproof:' + '7.color]';
  await writeFile(join(cwd, dir, '7.md'), '## #7 Palette\n- [ ] {#color} Shows the selected color\n');
  await writeFile(join(cwd, dir, 'mapping.json'), JSON.stringify({ '7.color': [title] }));
  await writeFile(join(cwd, dir, 'quarantine.json'), JSON.stringify([{ test: taggedTitle, owner: 'fixture', expires: '2027-12-31' }]));
  await writeFile(join(cwd, 'tests', 'palette.test.js'), `test("${taggedTitle}", () => { expect(selectedColor()).toBe(true); });\n`);
  const p = await prepareOutcomes([{ title, status: 'flaky', file: 'tests/palette.test.js' }], {
    dir, cwd, lint: { strictRelevance: true }, allowQuarantined: true, now: new Date('2026-12-23'),
  });
  assert.equal(p.outcomes[0]!.title, taggedTitle);
  assert.equal(p.outcomes[0]!.quarantined?.owner, 'fixture');
  assert.equal(p.lint?.filesScanned, 1);
  assert.deepEqual(p.lint?.untested, []);
  assert.equal(p.lintOk, true);
});
