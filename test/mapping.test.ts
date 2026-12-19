import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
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
