import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { draft, draftCriteriaBody, testStubs } from '../src/draft.js';
import { parseProof } from '../src/proof.js';
import { claimedCriteria } from '../src/proof.js';

test('draftCriteriaBody: checkboxes win; without them, bullets under "Acceptance criteria" until the list ends', () => {
  const boxes = draftCriteriaBody('- [ ] one\n- [x] two\n\n## Later\n- three');
  assert.match(boxes, /one[\s\S]*two/);
  assert.doesNotMatch(boxes, /three/);
  const body = draftCriteriaBody('Intro\n- not this\n\n## Acceptance criteria\n- A member can select a theme\n* The preview shows the selected colors\n\nNotes\n- nor this\n\n## Later\n- nor this either');
  const lines = body.split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0]!, /^- \[ \] \{#[a-z0-9-]+\} A member can select a theme$/);
});

test('draftCriteriaBody: an id the issue already gives is kept; new ids never collide', () => {
  const body = draftCriteriaBody('- [ ] {#login} Signs in\n- [ ] Signs in');
  const ids = parseProof(`## #1 T\n${body}\n`).criteria.map((c) => c.id);
  assert.equal(ids[0], '1.login');
  assert.equal(new Set(ids).size, 2);
});

test('testStubs: every stub carries its criterion and fails', () => {
  const criteria = parseProof('## #7 T\n- [ ] {#a} Say "hi" \\ there\n- [ ] {#b} Second\n').criteria;
  for (const runner of ['vitest', 'jest', 'playwright', 'node'] as const) {
    const src = testStubs(runner, criteria);
    assert.deepEqual(claimedCriteria(src).sort(), ['7.a', '7.b']);
    assert.equal(src.match(/throw new Error/g)?.length, 2);
  }
  const py = testStubs('pytest', criteria);
  assert.match(py, /@pytest\.mark\.okproof\("7\.a"\)/);
  assert.equal(py.match(/pytest\.fail\(/g)?.length, 2);
  assert.doesNotMatch(py, /"""[^"]*"""[^\n]*"""/, 'a quote in the criterion does not end the docstring early');
});

test('draft writes the proof file and stubs, and never overwrites either', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-draft-'));
  const dir = join(cwd, '.okproof');
  const testsOut = join(cwd, 'tests', 'okproof-9.test.ts');
  const r = await draft({ issue: 9, title: 'Theme', body: '## Acceptance criteria\n- Theme preview appears', dir, runner: 'vitest', testsOut });
  assert.deepEqual(r.written, [join(dir, '9.md'), testsOut]);
  assert.match(await readFile(join(dir, '9.md'), 'utf8'), /^## #9 Theme\n- \[ \] \{#theme-preview-appears\} Theme preview appears\n$/);
  assert.match(await readFile(testsOut, 'utf8'), /\[okproof:9\.theme-preview-appears\]/);
  await writeFile(testsOut, 'mine');
  await assert.rejects(draft({ issue: 9, title: 'Theme', body: '- [ ] x', dir, runner: 'vitest', testsOut }), /already exists/);
  assert.equal(await readFile(testsOut, 'utf8'), 'mine');
});

test('draft refuses an issue with no criteria', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-draft-'));
  await assert.rejects(draft({ issue: 3, title: 'T', body: 'Just prose.', dir: join(cwd, '.okproof'), dryRun: true }), /no "- \[ \]" checkboxes/);
});

test('testStubs: pytest keeps the criterion in a comment, so a trailing quote or backslash cannot break the file', () => {
  const py = testStubs('pytest', parseProof('## #7 T\n- [ ] {#a} ends with a quote" and \\\n').criteria);
  assert.match(py, /# ends with a quote" and \\/);
  assert.doesNotMatch(py, /"""/);
});
