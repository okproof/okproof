import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parseJUnit } from '../src/junit.js';
import { claimedCriteria } from '../src/proof.js';
import { inspectJUnit } from '../src/results-meta.js';
import { evaluateGate } from '../src/gate.js';
import { buildLedger } from '../src/ledger.js';
import { parseProof } from '../src/proof.js';

const run = promisify(execFile);
const installed = spawnSync('python', ['-m', 'pytest', '--version'], { encoding: 'utf8' }).status === 0;
const plugin = fileURLToPath(new URL('../../integrations/pytest', import.meta.url));
const env = { ...process.env, PYTEST_DISABLE_PLUGIN_AUTOLOAD: '1', PYTHONPATH: [plugin, process.env.PYTHONPATH].filter(Boolean).join(delimiter) };

const suite = `import pytest
pytestmark = pytest.mark.okproof('7.shared')

@pytest.mark.parametrize('count,expected', [
    pytest.param(2, 300, marks=pytest.mark.okproof('7.small', '7.small'), id='small'),
    pytest.param(3, 450, marks=pytest.mark.okproof('7.large'), id='large'),
    pytest.param(0, 0, id='plain'),
])
def test_total(count, expected):
    assert count * 150 == expected
`;
const options = ['-m', 'pytest', '-q', '-p', 'no:cacheprovider', '-p', 'okproof_pytest', '--strict-markers', 'test_tokens.py'];

test('opt-in pytest adapter records exact testcase markers across simultaneous shards', { skip: !installed }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-pytest-adapter-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, 'test_tokens.py'), suite);

  const commit = 'a'.repeat(40);
  const format = '-o';
  await Promise.all([
    run('python', [...options, format, 'junit_family=xunit1', '-k', 'small', '--junitxml=small.xml', '--okproof-tested-commit', commit, '--okproof-tested-origin', 'https://test.example'], { cwd, env, timeout: 30_000 }),
    run('python', [...options, format, 'junit_family=xunit2', '-k', 'large', '--junitxml=large.xml'], { cwd, env, timeout: 30_000 }),
  ]);
  for (const [name, id] of [['small', '7.small'], ['large', '7.large']] as const) {
    const xml = await readFile(join(cwd, name + '.xml'), 'utf8');
    const [item] = parseJUnit(xml);
    assert.ok(item);
    assert.equal(item.status, 'passed');
    assert.deepEqual(claimedCriteria(item.title).sort(), [id, '7.shared'].sort());
    assert.equal(xml.split('value="' + id + '"').length - 1, 1);
    assert.equal(item.assertions, undefined);
    const meta = inspectJUnit(xml);
    assert.equal(meta.commit, name === 'small' ? commit : undefined);
    assert.equal(meta.url, name === 'small' ? 'https://test.example' : undefined);
    assert.equal(meta.testcases, 1);
  }

  await run('python', [...options, format, 'junit_family=xunit1', '-k', 'plain', '--junitxml=plain.xml'], { cwd, env, timeout: 30_000 });
  const [plain] = parseJUnit(await readFile(join(cwd, 'plain.xml'), 'utf8'));
  assert.ok(plain);
  assert.deepEqual(claimedCriteria(plain.title), ['7.shared']);
  assert.equal(plain.assertions, undefined);
});

test('adapter is opt-in and does not upgrade unknown, explicit zero, or failed evidence', { skip: !installed }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-pytest-adapter-policy-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, 'test_tokens.py'), suite + `
@pytest.mark.okproof('7.failed')
def test_failed():
    assert False
`);
  await run('python', ['-m', 'pytest', '-q', '-p', 'no:cacheprovider', '-k', 'small', '--junitxml=off.xml', 'test_tokens.py'], { cwd, env, timeout: 30_000 });
  const [off] = parseJUnit(await readFile(join(cwd, 'off.xml'), 'utf8'));
  assert.ok(off);
  assert.deepEqual(claimedCriteria(off.title), []);
  await assert.rejects(run('python', [...options, '--junitxml=on.xml'], { cwd, env, timeout: 30_000 }), { code: 1 });
  const xml = await readFile(join(cwd, 'on.xml'), 'utf8');
  const outcomes = parseJUnit(xml);
  assert.ok(outcomes.every((item) => item.assertions === undefined));
  const raw = '## #7 Token checks\n- [ ] {#small E2} Short token sequence\n- [ ] {#failed E2} Failed test claim\n';
  await writeFile(join(cwd, '7.md'), raw);
  const zeroControl = outcomes.map((item) => item.title.includes('[okproof:7.small]') ? { ...item, assertions: 0 } : item);
  for (const input of [outcomes, zeroControl]) {
    const ledger = buildLedger(parseProof(raw), input, { strictAssertions: true });
    assert.deepEqual(ledger.entries.map((e) => e.verdict), ['unproven', 'failed']);
    assert.equal((await evaluateGate(cwd, { ledgers: [ledger] })).ok, false);
  }
});

test('adapter rejects invalid markers and invalid or credential-bearing metadata', { skip: !installed }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-pytest-adapter-invalid-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, 'test_tokens.py'), suite);
  for (const [args, pattern] of [
    [['--okproof-tested-commit', 'not-a-commit'], /expect.*tested commit/i],
    [['--okproof-tested-origin', 'https://user:secret@test.example'], /origin without credentials/i],
  ] as const) {
    const result = spawnSync('python', [...options, ...args], { cwd, env, encoding: 'utf8', timeout: 30_000 });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr + result.stdout, pattern);
    assert.doesNotMatch(result.stderr + result.stdout, /user:secret/);
  }
  await writeFile(join(cwd, 'test_tokens.py'), "import pytest\n@pytest.mark.okproof('not-an-id')\ndef test_invalid():\n    pass\n");
  await assert.rejects(run('python', options, { cwd, env, timeout: 30_000 }), { stderr: /markers take one or more literal criterion IDs/i });
});
