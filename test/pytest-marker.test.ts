import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseJUnit } from '../src/junit.js';
import { claimedCriteria } from '../src/proof.js';
import { lintTests } from '../src/index.js';
import { markerIds, pytestMarkersAsTags, withMarkerTags } from '../src/pytest-marker.js';
import { JUnitReducer } from '../src/results-stream.js';

test('marker properties claim criteria like a title tag', () => {
  const xml = `<testsuite name="pytest"><testcase classname="t.test_a" name="test_login" time="0.1"><properties><property name="okproof" value="7.1"/><property name="okproof" value="7.2, 7.login"/><property name="other" value="9.9"/></properties></testcase>
<testcase classname="t.test_a" name="test_tagged [okproof:7.3]"><properties><property name="pytest.mark.okproof" value="7.3"/></properties></testcase>
<testcase classname="t.test_a" name="test_printed"><properties><property name="marker.okproof" value="Mark(name='okproof', args=('8.1',), kwargs={})"/></properties></testcase>
<testcase classname="t.test_a" name="test_none"><properties><property name="okproof" value="not an id"/></properties></testcase></testsuite>`;
  const out = parseJUnit(xml);
  assert.deepEqual(out.map((o) => o.title), ['test_login [okproof:7.1] [okproof:7.2] [okproof:7.login]', 'test_tagged [okproof:7.3]', 'test_printed [okproof:8.1]', 'test_none']);
  assert.deepEqual(claimedCriteria(out[0]!.title), ['7.1', '7.2', '7.login']);
  // The streaming reader keeps the properties, so a huge file claims the same criteria.
  const r = new JUnitReducer();
  r.feed(xml, true);
  assert.deepEqual(parseJUnit(r.text()), out);
});

test('markerIds and withMarkerTags', () => {
  assert.deepEqual(markerIds('OkProof', '7.1 7.1'), ['7.1']);
  assert.deepEqual(markerIds('okproof', ''), []);
  assert.deepEqual(markerIds('rerun', '7.1'), []);
  assert.deepEqual(markerIds(undefined, '7.1'), []);
  assert.equal(withMarkerTags('a [okproof:7.1#ab12]', ['7.1', '7.2']), 'a [okproof:7.1#ab12] [okproof:7.2]');
});

test('pytestMarkersAsTags turns decorators into comment tags and keeps the lines', () => {
  const src = `import pytest\n\n@pytest.mark.okproof("7.1")\ndef test_a():\n    assert f() == 2\n\n@pytest.mark.okproof('7.2', "7.login")\n@pytest.mark.slow\ndef test_b():\n    pass\n\n@pytest.mark.okproof(not_a_string)\ndef test_c():\n    pass\n`;
  const out = pytestMarkersAsTags(src);
  assert.equal(out.split('\n').length, src.split('\n').length);
  assert.match(out, /^# \[okproof:7\.1\]$/m);
  assert.match(out, /^# \[okproof:7\.2\] \[okproof:7\.login\]$/m);
  assert.match(out, /^@pytest\.mark\.okproof\(not_a_string\)$/m);
  assert.equal(pytestMarkersAsTags('x = 1'), 'x = 1');
});

const CONFTEST = `import pytest


def pytest_configure(config):
    config.addinivalue_line("markers", "okproof(*ids): claim okproof criteria for this test")


@pytest.fixture(autouse=True)
def _okproof_marker(request, record_property):
    for mark in request.node.iter_markers("okproof"):
        for criterion in mark.args:
            record_property("okproof", str(criterion))
`;

const TESTS = `import pytest


@pytest.mark.okproof("5.1")
def test_signs_in():
    assert compute() == 4


@pytest.mark.okproof("5.2", "5.3")
def test_two_criteria():
    value = compute()
    assert value == 4


@pytest.mark.okproof("5.4")
def test_no_assertion():
    compute()


def test_untagged():
    assert True


def compute():
    return 4
`;

const pytest = spawnSync('python', ['-m', 'pytest', '--version'], { encoding: 'utf8' });
const havePytest = pytest.status === 0;

test('with a real pytest run: marker, conftest fixture, JUnit XML and lint all agree', { skip: havePytest ? false : 'pytest is not installed' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-pytest-'));
  try {
    await mkdir(join(root, '.okproof'));
    await writeFile(join(root, '.okproof', '5.md'), '## #5 Markers\n- [ ] One\n- [ ] Two\n- [ ] Three\n- [ ] Four\n');
    await mkdir(join(root, 'tests'));
    await writeFile(join(root, 'tests', 'conftest.py'), CONFTEST);
    await writeFile(join(root, 'tests', 'test_markers.py'), TESTS);
    const run = spawnSync('python', ['-m', 'pytest', 'tests', '--junitxml=junit.xml', '-o', 'junit_family=xunit2', '-p', 'no:cacheprovider'], { cwd: root, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const out = parseJUnit(await readFile(join(root, 'junit.xml'), 'utf8'));
    const by = (n: string) => out.find((o) => o.title.startsWith(n))!;
    assert.deepEqual(claimedCriteria(by('test_signs_in').title), ['5.1']);
    assert.deepEqual(claimedCriteria(by('test_two_criteria').title), ['5.2', '5.3']);
    assert.deepEqual(claimedCriteria(by('test_untagged').title), []);
    // Lint reads the decorators from source: the test with no assertion is weak, the others assert.
    const r = await lintTests({ dir: root });
    assert.deepEqual(r.weak.map((w) => [w.name, w.ids]), [['test_no_assertion', ['5.4']]]);
    assert.deepEqual(r.asserting.map((w) => w.name).sort(), ['test_signs_in', 'test_two_criteria']);
    assert.deepEqual(r.untested, []);
    assert.deepEqual(r.dangling, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
