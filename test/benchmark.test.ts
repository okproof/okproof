import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/benchmark.mjs', import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 120_000 });

test('benchmark reports measured work, input sizes and environment [okproof:133.1] [okproof:133.2] [okproof:133.3]', (t) => {
  const measured = spawnSync(process.execPath, [script, '--profile', 'small', '--samples', '1'], {
    encoding: 'utf8', timeout: 120_000, env: { ...process.env, NODE_OPTIONS: '--trace-warnings' },
  });
  assert.equal(measured.status, 0, measured.stderr);
  assert.doesNotMatch(measured.stdout, /--trace-warnings/, 'raw environment options are not exported');
  const baseline = JSON.parse(measured.stdout);
  assert.equal(baseline.schemaVersion, 1);
  assert.equal(baseline.environment.node, process.version);
  assert.equal(baseline.samples, 1);
  assert.match(baseline.build.revision, /^[a-f0-9]{40,64}$/);
  assert.match(baseline.fixtures.small.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(baseline.fixtures.small.counts, { criteria: 12, outcomes: 120, mappingEntries: 120, sourceFiles: 6, sourceTests: 60 });
  assert.deepEqual(Object.keys(baseline.fixtures.small.bytes), ['proof', 'junit', 'ctrf', 'mapping', 'lint']);
  assert.ok(Object.values(baseline.fixtures.small.bytes).every((bytes) => Number.isInteger(bytes) && Number(bytes) > 0));
  assert.deepEqual(baseline.measurements.map((entry: { workload: string }) => entry.workload), ['proof', 'junit', 'ctrf', 'mapping', 'lint']);
  for (const row of baseline.measurements) {
    assert.equal(row.profile, 'small');
    assert.equal(row.sampleMs.length, 1);
    assert.ok(Number.isFinite(row.medianMs) && row.medianMs >= 0);
    assert.ok(Number.isInteger(row.peakRssKiB) && row.peakRssKiB > 0);
  }

  const directory = mkdtempSync(join(tmpdir(), 'okproof-bench-compare-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const basePath = join(directory, 'base.json');
  const candidatePath = join(directory, 'candidate.json');
  writeFileSync(basePath, JSON.stringify(baseline));
  const candidate = structuredClone(baseline);
  const baseRow = baseline.measurements[0];
  const row = candidate.measurements[0];
  row.medianMs = baseRow.medianMs * 2 + 10;
  row.sampleMs = [row.medianMs];
  row.peakRssKiB = baseRow.peakRssKiB * 2 + 32 * 1024;
  writeFileSync(candidatePath, JSON.stringify(candidate));

  const comparison = run('--compare', basePath, candidatePath);
  assert.equal(comparison.status, 0, comparison.stderr);
  const compared = JSON.parse(comparison.stdout);
  assert.deepEqual(compared.regressions.map((r: { workload: string; metric: string }) => [r.workload, r.metric]), [
    ['proof', 'medianMs'], ['proof', 'peakRssKiB'],
  ]);
  const unchanged = run('--compare', basePath, basePath);
  assert.equal(unchanged.status, 0, unchanged.stderr);
  assert.deepEqual(JSON.parse(unchanged.stdout).regressions, []);

  const mismatched = structuredClone(candidate);
  mismatched.fixtures.small.sha256 = '0'.repeat(64);
  writeFileSync(candidatePath, JSON.stringify(mismatched));
  const refused = run('--compare', basePath, candidatePath);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /fixture/i);
  assert.equal(refused.stdout, '');

  const invalidMeasurement = structuredClone(candidate);
  invalidMeasurement.measurements[0].sampleMs = [];
  writeFileSync(candidatePath, JSON.stringify(invalidMeasurement));
  const invalid = run('--compare', basePath, candidatePath);
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /invalid measurement/i);

  candidate.environment.node = 'v0.0.0';
  writeFileSync(candidatePath, JSON.stringify(candidate));
  const wrongEnvironment = run('--compare', basePath, candidatePath);
  assert.notEqual(wrongEnvironment.status, 0);
  assert.match(wrongEnvironment.stderr, /environment/i);
});

test('benchmark rejects invalid selector and sample counts', () => {
  for (const args of [['--profile', 'unknown'], ['--samples', '0'], ['--samples', '2.5'], ['--mystery']]) {
    const result = run(...args);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /profile|samples|option/);
    assert.equal(result.stdout, '');
  }
});
