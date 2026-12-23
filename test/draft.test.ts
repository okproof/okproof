import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

test('draft uses a native Node module by default and keeps runner paths and explicit overrides', async () => {
  const options = { issue: 9, title: 'Shape checks', body: '- [ ] A circle is recognized', dir: '.okproof', dryRun: true };
  const paths = [
    ['node', 'okproof-9.test.mjs'],
    ['vitest', 'okproof-9.test.ts'],
    ['jest', 'okproof-9.test.ts'],
    ['playwright', 'okproof-9.test.ts'],
    ['pytest', 'test_okproof_9.py'],
  ] as const;
  for (const [runner, filename] of paths) {
    assert.equal((await draft({ ...options, runner })).testsPath, join('tests', filename));
  }
  const testsOut = join('custom', 'explicit.test.ts');
  assert.equal((await draft({ ...options, runner: 'node', testsOut })).testsPath, testsOut);
});

test('node --test discovers the generated tagged failure without an explicit test path', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-native-node-draft-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  await writeFile(join(cwd, 'issue.md'), '- [ ] {#shape-ready} Recognizes a square\n');
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(NODE_OPTIONS|NODE_PATH|NODE_TEST_CONTEXT)$/i.test(key)) delete env[key];
  }
  const options = { cwd, encoding: 'utf8', env } as const;
  const draftResult = spawnSync(process.execPath, [
    cli, 'draft', '--issue', '9', '--issue-body', 'issue.md', '--runner', 'node',
  ], options);
  assert.ifError(draftResult.error);
  assert.equal(draftResult.status, 0, draftResult.stderr);

  const native = spawnSync(process.execPath, ['--test', '--test-reporter=tap'], options);
  assert.ifError(native.error);
  assert.equal(native.status, 1, native.stdout + native.stderr);
  assert.match(native.stdout, /^not ok 1 - Recognizes a square \[okproof:9\.shape-ready\]\r?$/m);
  assert.match(native.stdout, /not written yet: replace this stub with a test that proves the criterion/);
  assert.match(native.stdout, /^# tests 1\r?$/m);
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
