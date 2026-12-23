// Maintainer-only, advisory benchmarks. See docs/benchmarks.md.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, cpus, release, tmpdir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const script = fileURLToPath(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const schemaVersion = 1;
const profiles = {
  small: { criteria: 12, outcomes: 120, mappingEntries: 120, sourceFiles: 6, sourceTests: 60 },
  large: { criteria: 200, outcomes: 12_000, mappingEntries: 12_000, sourceFiles: 120, sourceTests: 6_000 },
};
const workloads = ['proof', 'junit', 'ctrf', 'mapping', 'lint'];
const policy = { ratio: 1.5, minMs: 5, minRssKiB: 16 * 1024 };
const usage = [
  'Usage: node scripts/benchmark.mjs [--checkout <path>] [--profile small|large|all] [--samples 1..15]',
  '       node scripts/benchmark.mjs --compare <baseline.json> <candidate.json>',
].join('\n');

function makeFixture(dir, counts) {
  mkdirSync(join(dir, '.okproof'), { recursive: true });
  mkdirSync(join(dir, 'test'));
  const digest = createHash('sha256');
  const bytes = Object.fromEntries(workloads.map((name) => [name, 0]));
  function write(workload, name, content) {
    bytes[workload] += Buffer.byteLength(content);
    digest.update(JSON.stringify([name, content]) + '\n');
    writeFileSync(join(dir, name), content);
  }
  const id = (i) => '133.' + (i % counts.criteria + 1);
  const name = (i) => 'renders order ' + i;
  const tag = (i) => ' [okproof:' + id(i) + ']';
  const proof = '## #133 Report rendering\n' + Array.from({ length: counts.criteria },
    (_, i) => '- [ ] Render the order list for scenario ' + (i + 1)).join('\n') + '\n';
  write('proof', '.okproof/133.md', proof);
  write('junit', 'junit.xml', '<testsuite name="orders" tests="' + counts.outcomes + '">' +
    Array.from({ length: counts.outcomes }, (_, i) => '<testcase classname="orders" name="' +
      name(i) + tag(i) + '" assertions="2" time="0.01">' +
      (i % 23 === 0 ? '<failure message="unexpected order"/>' : i % 17 === 0 ? '<skipped/>' : '') +
      '</testcase>').join('\n') + '</testsuite>\n');
  write('ctrf', 'ctrf.json', JSON.stringify({ results: { tool: { name: 'synthetic' }, tests:
    Array.from({ length: counts.outcomes }, (_, i) => ({
      name: name(i) + tag(i), status: i % 23 === 0 ? 'failed' : i % 17 === 0 ? 'skipped' : 'passed',
      duration: 10, retries: i % 13 === 0 ? 1 : 0, filePath: 'test/orders.test.ts', extra: { assertions: 2 },
    })) } }) + '\n');
  const mapping = {};
  for (let i = 0; i < counts.mappingEntries; i++) (mapping[id(i)] ??= []).push(name(i));
  write('mapping', 'mapping.json', JSON.stringify(mapping) + '\n');
  const perFile = counts.sourceTests / counts.sourceFiles;
  for (let file = 0; file < counts.sourceFiles; file++) {
    const source = Array.from({ length: perFile }, (_, offset) => {
      const i = file * perFile + offset;
      return file % 2 === 0
        ? 'test("' + name(i) + tag(i) + '", () => {\n  assert.equal(renderOrder().id, expectedOrder.id);\n});'
        : 'def test_renders_order_' + i + '():  #' + tag(i) + '\n    assert render_order().id == expected_order.id';
    }).join('\n\n');
    write('lint', 'test/orders-' + file + (file % 2 === 0 ? '.test.ts' : '_test.py'), source + '\n');
  }
  return { counts, bytes, sha256: digest.digest('hex') };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2;
}

const validSamples = (n) => Number.isInteger(n) && n >= 1 && n <= 15;
const nonnegative = (n) => Number.isFinite(n) && n >= 0;

async function measure(checkout, dir, profile, workload, samples) {
  if (!Object.hasOwn(profiles, profile) || !validSamples(samples)) throw new Error('Invalid worker parameters.');
  const counts = profiles[profile];
  const load = (mod) => import(pathToFileURL(join(checkout, 'dist', 'src', mod + '.js')).href);
  let run;
  let expected;
  switch (workload) {
    case 'proof': {
      const { parseProof } = await load('proof');
      run = () => parseProof(readFileSync(join(dir, '.okproof/133.md'), 'utf8')).criteria.length;
      expected = counts.criteria;
      break;
    }
    case 'junit':
    case 'ctrf': {
      const { loadResults } = await load('results-merge');
      const file = workload === 'junit' ? 'junit.xml' : 'ctrf.json';
      run = async () => (await loadResults([file], { cwd: dir, literal: true })).outcomes.length;
      expected = counts.outcomes;
      break;
    }
    case 'mapping': {
      const { readMapping, applyMapping } = await load('mapping');
      const outcomes = Array.from({ length: counts.outcomes }, (_, i) => ({ title: 'renders order ' + i, status: 'passed' }));
      run = async () => applyMapping(outcomes, await readMapping(dir)).outcomes.filter((test) => test.title.includes('[okproof:133.')).length;
      expected = counts.mappingEntries;
      break;
    }
    case 'lint': {
      const { lintTests } = await load('lint');
      run = async () => {
        const result = await lintTests({ dir, tests: 'test' });
        if (result.filesScanned !== counts.sourceFiles) throw new Error('Expected every source file to be scanned.');
        return result.asserting.length;
      };
      expected = counts.sourceTests;
      break;
    }
    default: throw new Error('Unknown benchmark workload.');
  }
  const sampleMs = [];
  for (let i = 0; i <= samples; i++) {
    const start = performance.now();
    const observed = await run();
    const elapsed = performance.now() - start;
    if (observed !== expected) throw new Error(workload + ': expected ' + expected + ' items, got ' + observed + '.');
    if (i > 0) sampleMs.push(elapsed);
  }
  return { profile, workload, sampleMs, medianMs: median(sampleMs), peakRssKiB: process.resourceUsage().maxRSS };
}

function compare(base, candidate) {
  for (const report of [base, candidate]) {
    if (report?.schemaVersion !== schemaVersion || !report.environment || !report.fixtures ||
      !validSamples(report.samples) || !Array.isArray(report.measurements)) throw new Error('Invalid benchmark report.');
  }
  if (!isDeepStrictEqual(base.environment, candidate.environment)) throw new Error('Benchmark environments differ.');
  if (base.samples !== candidate.samples) throw new Error('Benchmark sample counts differ.');
  if (!isDeepStrictEqual(base.fixtures, candidate.fixtures)) throw new Error('Benchmark fixtures differ.');
  const keys = Object.keys(base.fixtures).flatMap((profile) => workloads.map((workload) => profile + '/' + workload));
  if (keys.length === 0 || [base, candidate].some((report) => report.measurements.length !== keys.length)) {
    throw new Error('Benchmark reports must contain one measurement for each workload and fixture.');
  }
  const regressions = [];
  for (const key of keys) {
    const [profile, workload] = key.split('/');
    const matches = [base, candidate].map((report) => report.measurements.filter((row) =>
      row?.profile === profile && row?.workload === workload));
    if (matches.some((rows) => rows.length !== 1)) throw new Error('Missing or duplicate benchmark measurement: ' + key);
    if (matches.some(([row]) => !Array.isArray(row.sampleMs) || row.sampleMs.length !== base.samples ||
      !row.sampleMs.every(nonnegative) || row.medianMs !== median(row.sampleMs) ||
      !Number.isSafeInteger(row.peakRssKiB) || row.peakRssKiB <= 0)) throw new Error('Invalid measurement: ' + key);
    for (const [metric, floor] of [['medianMs', policy.minMs], ['peakRssKiB', policy.minRssKiB]]) {
      const [before, after] = matches.map(([row]) => row[metric]);
      if (after >= before * policy.ratio && after - before >= floor) {
        regressions.push({ profile, workload, metric, baseline: before, candidate: after });
      }
    }
  }
  return { schemaVersion, policy, baseline: base.build, candidate: candidate.build, regressions };
}

function report(args) {
  if (args.length === 1 && args[0] === '--help') return usage;
  if (args[0] === '--compare') {
    if (args.length !== 3) throw new Error('--compare expects two report files.');
    return JSON.stringify(compare(...args.slice(1).map((path) => JSON.parse(readFileSync(path, 'utf8')))), null, 2);
  }
  let checkout = root;
  let profile = 'all';
  let samples = 5;
  for (let i = 0; i < args.length; i += 2) {
    const [flag, value] = args.slice(i, i + 2);
    if (!['--checkout', '--profile', '--samples'].includes(flag)) throw new Error('Unknown option ' + flag + '.');
    if (!value || value.startsWith('--')) throw new Error(flag + ' requires a value.');
    if (flag === '--checkout') checkout = resolve(value);
    if (flag === '--profile') profile = value;
    if (flag === '--samples') samples = Number(value);
  }
  if (profile !== 'all' && !Object.hasOwn(profiles, profile)) throw new Error('--profile must be small, large, or all.');
  if (!validSamples(samples)) throw new Error('--samples must be an integer from 1 to 15.');

  execFileSync(process.execPath, ['scripts/dist-fresh.mjs'], { cwd: checkout, stdio: ['ignore', 'ignore', 'inherit'] });
  const git = (...args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' }).trim();
  const build = { revision: git('rev-parse', 'HEAD'), uncommittedBuildInputs:
    git('status', '--porcelain', '--', 'src', 'package.json', 'package-lock.json', 'tsconfig.json') !== '' };
  const environment = { node: process.version, platform: process.platform, arch: process.arch, osRelease: release(),
    cpuModel: cpus()[0]?.model ?? null, availableParallelism: availableParallelism(), totalMemoryBytes: totalmem() };
  // Keep the measured workers comparable without reporting potentially private runtime flags.
  const workerEnv = { ...process.env, NODE_OPTIONS: '' };
  const dir = mkdtempSync(join(tmpdir(), 'okproof-bench-'));
  try {
    const fixtures = {};
    const measurements = [];
    for (const size of profile === 'all' ? Object.keys(profiles) : [profile]) {
      const fixtureDir = join(dir, size);
      fixtures[size] = makeFixture(fixtureDir, profiles[size]);
      for (const workload of workloads) {
        const output = execFileSync(process.execPath, [script, '--worker', checkout, fixtureDir, size, workload, String(samples)], { encoding: 'utf8', env: workerEnv });
        measurements.push(JSON.parse(output));
      }
    }
    return JSON.stringify({ schemaVersion, build, environment, samples, fixtures, measurements }, null, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  const args = process.argv.slice(2);
  if (args[0] === '--worker') {
    const [, checkout, dir, profile, workload, samples] = args;
    console.log(JSON.stringify(await measure(checkout, dir, profile, workload, Number(samples))));
  } else {
    console.log(report(args));
  }
} catch (error) {
  console.error('Benchmark: ' + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 2;
}
