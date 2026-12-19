import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeSource, annotationIn } from '../src/lint.js';
import { convertExtraFormat, sniffExtraFormat } from '../src/formats.js';
import { parseCTRF } from '../src/ctrf.js';
import { buildLedger, EXPECTED_FAILURE } from '../src/ledger.js';
import { parseProof } from '../src/proof.js';
import { outcomesToCtrf } from '../src/playwright.js';
import OkproofPlaywrightReporter from '../src/playwright.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const proof = parseProof('## #1 Demo\n- [ ] Upload a file\n');
const verdictOf = (json: object): string => buildLedger(proof, parseCTRF(convertExtraFormat(JSON.stringify(json), 'report.json')!)).entries[0].verdict;

const pwReport = (tests: object[]) => ({
  config: {},
  stats: {},
  suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [{ title: 'upload a file [okproof:1.1]', file: 'a.spec.ts', tests }], suites: [] }],
});

test('Playwright JSON is recognised as its own format', () => {
  assert.equal(sniffExtraFormat(JSON.stringify(pwReport([])), 'report.json'), 'playwright-json');
});

test('Playwright JSON: a test.fail() test that failed as expected is not met', () => {
  assert.equal(verdictOf(pwReport([{ expectedStatus: 'failed', status: 'expected', results: [{ status: 'failed', retry: 0 }] }])), 'failed');
});

test('Playwright JSON: a test.fail() test that unexpectedly passed is not met either', () => {
  assert.equal(verdictOf(pwReport([{ expectedStatus: 'failed', status: 'unexpected', results: [{ status: 'passed', retry: 0 }] }])), 'failed');
});

test('Playwright JSON: an expected skip is not met', () => {
  assert.notEqual(verdictOf(pwReport([{ expectedStatus: 'skipped', status: 'skipped', results: [{ status: 'skipped', retry: 0 }] }])), 'met');
});

test('Playwright JSON: expectedStatus passed and status passed is met', () => {
  assert.equal(verdictOf(pwReport([{ expectedStatus: 'passed', status: 'expected', results: [{ status: 'passed', retry: 0 }] }])), 'met');
});

test('Playwright JSON: a pass after a retry is flaky, never met', () => {
  assert.equal(verdictOf(pwReport([{ expectedStatus: 'passed', status: 'flaky', results: [{ status: 'failed', retry: 0 }, { status: 'passed', retry: 1 }] }])), 'flaky');
});

test('Playwright JSON: describe titles are part of the test title', () => {
  const doc = { config: {}, suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [], suites: [{ title: 'upload', specs: [{ title: 'works [okproof:1.1]', tests: [{ expectedStatus: 'passed', results: [{ status: 'passed' }] }] }] }] }] };
  const out = parseCTRF(convertExtraFormat(JSON.stringify(doc), 'r.json')!);
  assert.equal(out[0]!.title, 'upload > works [okproof:1.1]');
  assert.equal(out[0]!.file, 'a.spec.ts');
});

test('Jest JSON: a pass that took more than one invocation is flaky', () => {
  const doc = { numTotalTests: 1, testResults: [{ name: 'a.test.js', assertionResults: [{ fullName: 'upload a file [okproof:1.1]', status: 'passed', invocations: 2 }] }] };
  assert.equal(verdictOf(doc), 'flaky');
});

test('CTRF: a status of flaky is its own verdict', () => {
  const out = parseCTRF({ results: { tests: [{ name: 'upload a file [okproof:1.1]', status: 'passed', flaky: true }] } });
  assert.equal(buildLedger(proof, out).entries[0]!.verdict, 'flaky');
});

test('the Playwright reporter does not credit a test Playwright expected not to pass', () => {
  const r = new OkproofPlaywrightReporter({ github: false } as never);
  const tc = { title: 'upload a file [okproof:1.1]', titlePath: () => ['', 'a.spec.ts', 'upload a file [okproof:1.1]'], expectedStatus: 'failed', location: { file: 'a.spec.ts' } };
  r.onTestEnd(tc, { status: 'passed', retry: 0, duration: 1, attachments: [], steps: [] } as never);
  const out = (r as unknown as { results: Map<string, { status: string }> }).results;
  assert.equal([...out.values()][0]!.status, EXPECTED_FAILURE);
  const ctrf = outcomesToCtrf([...out.values()] as never) as { results: { tests: { status: string }[] } };
  assert.equal(ctrf.results.tests[0]!.status, EXPECTED_FAILURE);
});

test('lint finds test.fail(), test.fixme() and test.skip(), conditional or not', () => {
  assert.equal(annotationIn("test.fail('x', async () => {"), 'fail');
  assert.equal(annotationIn("test('x', async ({ browserName }) => { test.skip(browserName === 'webkit');"), 'skip');
  assert.equal(annotationIn("test.fixme ( 'x', () => {"), 'fixme');
  assert.equal(annotationIn("test('x', () => { mytest.fail(); expect(1).toBe(1)"), undefined);
  const found = analyzeSource("test('upload a file [okproof:1.1]', async ({ page }) => {\n  test.fail(true, 'known bug');\n  await expect(page).toHaveTitle('x');\n});\n", false);
  assert.equal(found.tests[0]!.annotation, 'fail');
});

async function project(source: string) {
  const root = await mkdtemp(join(tmpdir(), 'okproof-expected-fail-'));
  await mkdir(join(root, '.okproof'));
  await mkdir(join(root, 'e2e'));
  await writeFile(join(root, '.okproof', '1.md'), '## #1 Demo\n- [ ] Upload a file\n');
  await writeFile(join(root, 'e2e', 'a.spec.ts'), source);
  // Playwright's JUnit writes a test.fail() test that failed as a plain pass.
  await writeFile(join(root, 'junit.xml'), '<testsuite><testcase name="upload a file [okproof:1.1]" file="e2e/a.spec.ts" assertions="1"/></testsuite>');
  return root;
}
const run = (root: string, argv: string[]) => spawnSync(process.execPath, [cli, ...argv], { cwd: root, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1', GITHUB_ACTIONS: '' }) });

test('JUnit + --lint: a tagged test.fail() test is withheld with a reason, not met', async () => {
  const root = await project("test.fail('upload a file [okproof:1.1]', async ({ page }) => {\n  await expect(page).toHaveTitle('upload a file');\n});\n");
  const r = run(root, ['ingest', 'junit.xml', '--lint']);
  assert.match(r.stdout + r.stderr, /withheld/);
  const l = JSON.parse(await readFile(join(root, '.okproof', 'ledger-1.json'), 'utf8'));
  assert.equal(l.entries[0].verdict, 'failed');
  assert.match(l.entries[0].reason, /test\.fail\(\)/);
});

test('JUnit + --lint: a conditional test.skip() inside the body is withheld too', async () => {
  const root = await project("test('upload a file [okproof:1.1]', async ({ page, browserName }) => {\n  test.skip(browserName === 'webkit', 'later');\n  await expect(page).toHaveTitle('upload a file');\n});\n");
  run(root, ['ingest', 'junit.xml', '--lint']);
  const l = JSON.parse(await readFile(join(root, '.okproof', 'ledger-1.json'), 'utf8'));
  assert.equal(l.entries[0].verdict, 'failed');
});

test('JUnit + --lint: an unannotated test is still met', async () => {
  const root = await project("test('upload a file [okproof:1.1]', async ({ page }) => {\n  await expect(page).toHaveTitle('upload a file');\n});\n");
  assert.equal(run(root, ['ingest', 'junit.xml', '--lint']).status, 0);
  const l = JSON.parse(await readFile(join(root, '.okproof', 'ledger-1.json'), 'utf8'));
  assert.equal(l.entries[0].verdict, 'met');
});
