import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { assessMeta, assessMetas } from '../src/build-identity.js';
import { inspectJUnit } from '../src/results-meta.js';

const goodCommit = 'a'.repeat(40);
const otherCommit = 'b'.repeat(40);

function report(count: number, commit: string): string {
  const cases = Array.from({ length: count }, (_, i) => `<testcase name="test ${i + 1}"/>`).join('');
  return `<testsuite tests="${count}"><properties><property name="okproof.commit" value="${commit}"/></properties>${cases}</testsuite>`;
}

test('a sharded assessment loads the file baseline once per run', async (t) => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'okproof-shard-baseline-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const baseline = join(dir, 'baseline.xml');
  await fs.writeFile(baseline, report(3, goodCommit));

  // Count handles that read the content, not the explicit-position header probe.
  // A bounded reader may use several sequential reads for a single content load.
  let reads = 0;
  const open = fs.open;
  const spy = t.mock.method(fs, 'open', async (...args: Parameters<typeof open>) => {
    const file = await open(...args);
    if (args[0] === baseline) {
      let counted = false;
      const countContent = (): void => {
        if (!counted) {
          counted = true;
          reads++;
        }
      };
      const readFile = file.readFile.bind(file);
      file.readFile = ((...options: Parameters<typeof file.readFile>) => {
        countContent();
        return readFile(...options);
      }) as typeof file.readFile;
      const read = file.read.bind(file);
      file.read = ((...args: unknown[]) => {
        // The format probe reads at offset zero; the bounded reader consumes
        // the file using its current position (null), possibly in chunks.
        if (args[3] === null) countContent();
        return Reflect.apply(read, file, args);
      }) as typeof file.read;
    }
    return file;
  });
  syncBuiltinESMExports();
  t.after(() => {
    spy.mock.restore();
    syncBuiltinESMExports();
  });

  const env = { OKPROOF_BASELINE: baseline, OKPROOF_EXPECT_COMMIT: goodCommit };
  const shard = inspectJUnit(report(1, goodCommit));
  const whole = inspectJUnit(report(3, goodCommit));
  assert.deepEqual(await assessMetas([whole], env), await assessMeta(whole, env));
  assert.equal(reads, 2);

  reads = 0;
  const result = await assessMetas([shard, shard, shard], env);
  assert.deepEqual(result, {
    build: { ok: true, recorded: { commit: goodCommit, source: 'results' }, expected: { commits: [goodCommit] } },
  });
  assert.equal(reads, 1, 'only the merged run needs its baseline');

  // A second assessment must see a changed file, not a process-wide cache.
  await fs.writeFile(baseline, report(4, goodCommit));
  const next = await assessMetas([shard, shard, shard], env);
  assert.deepEqual(next.partial, { partial: true, reasons: ['3 testcases is fewer than the baseline of 4'] });
  assert.equal(reads, 2);
});

test('merged completeness keeps shard warnings and preserves the first failing build check', async () => {
  const env = { OKPROOF_EXPECT_COMMIT: goodCommit, OKPROOF_BASELINE: '5' };
  const good = inspectJUnit(report(1, goodCommit));
  const wrong = inspectJUnit(report(2, otherCommit));
  const trailing = { ...wrong, commit: 'c'.repeat(40), declared: 3, truncated: ['a shard ended early'], openCase: 'unfinished test' };
  const result = await assessMetas([good, wrong, trailing], env);
  assert.deepEqual(result.build, (await assessMeta(wrong, env)).build);
  assert.deepEqual(result.partial, {
    partial: true,
    reasons: ['a shard ended early', 'the report summary says 6 tests but holds 5 testcases'],
    interrupted: ['unfinished test'],
  });
});

test('single, sharded and empty assessments reject the same missing baseline file', async (t) => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'okproof-shard-no-baseline-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const env = { OKPROOF_BASELINE: join(dir, 'missing.xml') };
  const shard = inspectJUnit(report(1, goodCommit));
  for (const metas of [[], [shard], [shard, shard]]) {
    await assert.rejects(assessMetas(metas, env), { code: 'ENOENT', path: env.OKPROOF_BASELINE });
  }
});
