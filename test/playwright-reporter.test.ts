import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Reporter, { annotationTags, outcomesToCtrf, shortEvidencePath, titleWithSuiteTags } from '../src/playwright.js';
import { parseResults } from '../src/results-merge.js';

test('a tag on a describe covers the tests inside it; a tag already in the title is not repeated', () => {
  assert.equal(titleWithSuiteTags('pays', ['', 'chromium', 'tests/pay.spec.ts', 'checkout [okproof:7.card]', 'pays'], '/repo/tests/pay.spec.ts'), 'pays [okproof:7.card]');
  assert.equal(titleWithSuiteTags('pays [okproof:7.card]', ['', 'chromium', 'f.spec.ts', 'checkout [okproof:7.card]', 'pays [okproof:7.card]'], '/repo/f.spec.ts'), 'pays [okproof:7.card]');
  assert.equal(titleWithSuiteTags('plain', ['', 'chromium', 'f.spec.ts', 'group', 'plain'], '/repo/f.spec.ts'), 'plain');
});

test('evidence paths lose the runner directory', () => {
  const cwd = process.platform === 'win32' ? 'C:\\work\\repo' : '/work/repo';
  const inside = process.platform === 'win32' ? 'C:\\work\\repo\\test-results\\a\\trace.zip' : '/work/repo/test-results/a/trace.zip';
  const outside = process.platform === 'win32' ? 'D:\\tmp\\trace.zip' : '/tmp/trace.zip';
  assert.equal(shortEvidencePath(inside, cwd), 'test-results/a/trace.zip');
  assert.equal(shortEvidencePath(outside, cwd), 'trace.zip');
  assert.equal(shortEvidencePath('relative/trace.zip', cwd), 'relative/trace.zip');
});

async function runReporter(config: unknown) {
  const dir = join(await mkdtemp(join(tmpdir(), 'okproof-pwr-')), '.okproof');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, '7.md'), '## #7 Pay\n- [ ] {#card} card works\n');
  const r = new Reporter({ dir, github: true, resultsFile: join(dir, 'results.json') });
  r.onBegin(config as never);
  r.onTestEnd(
    { title: 'pays', titlePath: () => ['', 'chromium', 'pay.spec.ts', 'checkout [okproof:7.card]', 'pays'], id: 't1', location: { file: '/repo/pay.spec.ts' } } as never,
    { status: 'passed', retry: 0, duration: 10, attachments: [], steps: [{ category: 'expect' }] } as never,
  );
  const logs: string[] = [];
  const orig = console.log;
  console.log = (...a: unknown[]) => void logs.push(a.join(' '));
  try {
    await r.onEnd();
  } finally {
    console.log = orig;
  }
  return { dir, logs };
}

test('reporter: a describe-level tag is seen, and a normal run writes the ledger', async () => {
  const { dir, logs } = await runReporter({});
  const ledger = JSON.parse(await readFile(join(dir, 'ledger-7.json'), 'utf8'));
  assert.equal(ledger.entries[0].verdict, 'met');
  assert.ok(logs.some((l) => /criteria met/.test(l)));
});

test('reporter: a sharded run says it wrote no PR comment', async () => {
  const { logs } = await runReporter({ shard: { current: 1, total: 3 } });
  assert.ok(logs.some((l) => /sharded run, so no PR comment was written/.test(l)), logs.join('\n'));
});

test('a project or file name that contains a tag does not claim the criterion for its tests', () => {
  const path = ['', 'web [okproof:7.card]', 'tests/[okproof:7.card].spec.ts', 'checkout', 'pays'];
  assert.equal(titleWithSuiteTags('pays', path, '/repo/tests/[okproof:7.card].spec.ts'), 'pays');
});

test('without the test file, no suite title is read for tags', () => {
  assert.equal(titleWithSuiteTags('pays', ['', 'chromium', 'pay.spec.ts', 'checkout [okproof:7.card]', 'pays']), 'pays');
});

test('annotations of type okproof claim criteria like a title tag', () => {
  assert.deepEqual(annotationTags('pays', [{ type: 'okproof', description: '7.card, 7.refund' }, { type: 'other', description: '9.x' }]), ['[okproof:7.card]', '[okproof:7.refund]']);
  assert.deepEqual(annotationTags('pays [okproof:7.card]', [{ type: 'okproof', description: '7.card' }]), []);
  assert.deepEqual(annotationTags('pays', [{ type: 'okproof', description: 'not an id' }]), []);
  assert.deepEqual(annotationTags('pays', undefined), []);
});

test('reporter: an annotation tags the test', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'okproof-pwa-')), '.okproof');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, '7.md'), '## #7 Pay\n- [ ] {#card} card works\n');
  const r = new Reporter({ dir, github: false, resultsFile: join(dir, 'results.json') });
  r.onBegin({});
  r.onTestEnd({ title: 'pays', titlePath: () => ['', 'chromium', 'pay.spec.ts', 'pays'], id: 't1', annotations: [{ type: 'okproof', description: '7.card' }] } as never, { status: 'passed', retry: 0, duration: 10, attachments: [], steps: [{ category: 'expect' }] } as never);
  const orig = console.log;
  console.log = () => {};
  try {
    await r.onEnd();
  } finally {
    console.log = orig;
  }
  assert.equal(JSON.parse(await readFile(join(dir, 'ledger-7.json'), 'utf8')).entries[0].verdict, 'met');
});

test('reporter: a shard writes a CTRF file that okproof reads, with assertion counts', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'okproof-pws-')), '.okproof');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, '7.md'), '## #7 Pay\n- [ ] {#card} card works\n');
  const file = join(dir, 'shard.json');
  const r = new Reporter({ dir, resultsFile: file });
  r.onBegin({ shard: { current: 2, total: 4 } });
  r.onTestEnd({ title: 'pays [okproof:7.card]', titlePath: () => ['', 'p', 'f.spec.ts', 'pays [okproof:7.card]'], id: 'a', location: { file: 'f.spec.ts' } } as never, { status: 'passed', retry: 1, duration: 5, attachments: [], steps: [{ category: 'expect' }, { category: 'expect' }] } as never);
  const orig = console.log;
  console.log = () => {};
  try {
    await r.onEnd();
  } finally {
    console.log = orig;
  }
  const out = parseResults(await readFile(file, 'utf8'), file);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.status, 'flaky');
  assert.equal(out[0]!.assertions, 2);
  assert.equal(out[0]!.file, 'f.spec.ts');
  assert.equal((outcomesToCtrf([]) as { results: { tests: unknown[] } }).results.tests.length, 0);
});
