import assert from 'node:assert/strict';
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadResults } from '../src/results-merge.js';

const buffered = '\uFEFF' + JSON.stringify({
  results: { tests: [{ name: 'Résumé', status: 'passed' }] },
});
const streamed = '<testsuite><testcase name="Überblick" />'
  + '<system-out>' + 'status ok\n'.repeat(30) + '</system-out></testsuite>';
const bufferedBytes = Buffer.byteLength(buffered);
const streamedBytes = Buffer.byteLength(streamed);

async function withReports(run: (cwd: string) => Promise<void>): Promise<void> {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-result-budget-'));
  try {
    await Promise.all([
      writeFile(join(cwd, 'a.json'), buffered),
      writeFile(join(cwd, 'b.xml'), streamed),
    ]);
    await run(cwd);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

// Use small limits with the actual readers and merge pipeline.
test('mixed buffered and streamed reports share the same run byte budget', async () => {
  await withReports(async (cwd) => {
    const limits = { bufferedFileBytes: bufferedBytes, bufferedRunBytes: bufferedBytes, runBytes: bufferedBytes + streamedBytes };
    const specs = ['b.xml', 'a.json'];
    await assert.rejects(
      loadResults(specs, { cwd }, { ...limits, runBytes: limits.runBytes - 1 }),
      /combined test results.*limit.*split/i,
    );
    const merged = await loadResults(specs, { cwd }, limits);
    assert.deepEqual(merged.outcomes.map(({ title, status }) => [title, status]), [
      ['Résumé', 'passed'],
      ['Überblick', 'passed'],
    ]);
    assert.deepEqual(merged.files.map(({ path }) => path), ['a.json', 'b.xml']);
    assert.deepEqual(merged.metas.map(({ format, testcases }) => [format, testcases]), [['ctrf', 1], ['junit', 1]]);
    assert.equal(merged.warnings.filter((w) => w.includes('read as a stream')).length, 1);
  });
});

test('bytes from a streamed report count before the next buffered report', async () => {
  await withReports(async (cwd) => {
    await rename(join(cwd, 'a.json'), join(cwd, 'c.json'));
    const limits = { bufferedFileBytes: bufferedBytes, bufferedRunBytes: bufferedBytes, runBytes: bufferedBytes + streamedBytes - 1 };
    await assert.rejects(
      loadResults(['b.xml', 'c.json'], { cwd }, limits),
      /combined test results.*c\.json.*split/i,
    );
  });
});

test('the buffered budget counts actual UTF-8 bytes and the byte-order mark', async () => {
  await withReports(async (cwd) => {
    const limits = { bufferedFileBytes: bufferedBytes, bufferedRunBytes: bufferedBytes, runBytes: bufferedBytes + streamedBytes };
    const result = await loadResults(['a.json'], { cwd }, limits);
    assert.equal(result.outcomes[0]?.title, 'Résumé');
    assert.deepEqual(result.warnings, []);
    await assert.rejects(
      loadResults(['a.json'], { cwd }, { ...limits, bufferedRunBytes: bufferedBytes - 1 }),
      /buffered test results.*limit.*split/i,
    );
  });
});

test('one streamed report can use the full run byte budget', async () => {
  await withReports(async (cwd) => {
    const limits = { bufferedFileBytes: bufferedBytes, bufferedRunBytes: bufferedBytes, runBytes: streamedBytes };
    await assert.rejects(
      loadResults(['b.xml'], { cwd }, { ...limits, runBytes: streamedBytes - 1 }),
      /combined test results.*limit.*split/i,
    );
    const result = await loadResults(['b.xml'], { cwd }, limits);
    assert.equal(result.outcomes[0]?.status, 'passed');
    assert.ok(result.warnings.some((w) => w.includes('read as a stream')));
  });
});
