import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const fixtures = fileURLToPath(new URL('../../test/fixtures/runners/googletest-evidence/', import.meta.url));
const id = '257.exact-limit';

const cases = [
  { name: 'complete', status: 0, verdict: 'met', level: 2, tests: ['passed'] },
  { name: 'omitted', status: 1, verdict: 'untested', level: 0, tests: [] },
  { name: 'failed', status: 1, verdict: 'failed', level: 0, tests: ['failed'] },
  { name: 'skipped', status: 1, verdict: 'failed', level: 0, tests: ['skipped'] },
  { name: 'mixed', status: 1, verdict: 'failed', level: 0, tests: ['skipped', 'failed'] },
] as const;

test('native GoogleTest evidence separates skips, omitted tests, and assertion failures', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-googletest-evidence-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, '257.md'), [
    '## #257 Capacity evidence via GoogleTest XML',
    '- [ ] {#ordinary} An addition below the current limit is accepted.',
    '- [ ] {#exact-limit} An addition ending at exactly the current limit is accepted.',
    '',
  ].join('\n'));

  for (const c of cases) {
    await t.test(c.name, () => {
      const options = { cwd: dir, env: cleanEnv(), encoding: 'utf8' as const };
      const args = ['--dir', dir, '--results', join(fixtures, c.name + '.xml'), '--json'];
      const gate = spawnSync(process.execPath, [cli, 'gate', ...args], options);
      assert.equal(gate.status, c.status, gate.stderr);
      const result = JSON.parse(gate.stdout);
      assert.equal(result.schemaVersion, 1);
      assert.equal(result.ok, c.status === 0);
      const criterion = result.dirs[0].ledgers[0].criteria[1];
      assert.equal(criterion.id, id);
      assert.equal(criterion.verdict, c.verdict);
      assert.equal(criterion.level, c.level);
      assert.equal(criterion.tests, c.tests.length);

      const explain = spawnSync(process.execPath, [cli, 'explain', id, ...args], options);
      assert.equal(explain.status, 0, explain.stderr);
      const explanation = JSON.parse(explain.stdout);
      assert.equal(explanation.schemaVersion, 1);
      assert.equal(explanation.verdict, c.verdict);
      assert.equal(explanation.level, c.level);
      assert.deepEqual(explanation.tests.map((row: { status: string }) => row.status), c.tests);

      if (c.name === 'skipped') {
        assert.match(result.problems[0], /tagged test was skipped/i);
        assert.doesNotMatch(result.problems[0], /is failed/);
        assert.match(explanation.gaps[0], /run the skipped tagged test/i);
        assert.doesNotMatch(explanation.gaps[0], /a failing test contradicts/);
      } else if (c.name === 'failed' || c.name === 'mixed') {
        assert.match(result.problems[0], /is failed/);
        assert.match(explanation.gaps[0], /failed:|: failed/);
        assert.match(explanation.gaps[0], /a failing test contradicts/);
        if (c.name === 'mixed') assert.match(explanation.gaps[0], /skipped:|: skipped/);
      }
    });
  }
});
