// Maintainer-only local audit; see docs/maintainers/own-proof.md. Not a proof or CI gate.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// 142 is a fictional billing example, not a criterion for this repository.
const issues = ['92', '138', '140', '204'];
const tests = ['lint-langs', 'lint-langs-index', 'proof-page', 'report-keyboard', 'offline-walkthrough', 'cli-help']
  .map((name) => `dist/test/${name}.test.js`);
const testArgs = ['--test', '--test-concurrency=1', '--test-reporter=junit', ...tests];
const usage = 'Usage: node scripts/own-proof.mjs';
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

// Local developer evidence must not inherit policy overrides or forge CI identity.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(?:OKPROOF_|GITHUB_|CI$|NODE_OPTIONS$)/i.test(key)));
const testEnv = { ...env, ...(process.env.OKPROOF_CHROME ? { OKPROOF_CHROME: process.env.OKPROOF_CHROME } : {}) };
let directory;
let summary;

function record() {
  writeFileSync(join(directory, 'run.json'), JSON.stringify(summary, null, 2) + '\n');
}

function run(command, args, stdoutName, stderrName, options = {}) {
  const stdout = openSync(join(directory, stdoutName), 'wx');
  const stderr = openSync(join(directory, stderrName), 'wx');
  try {
    const { status, signal, error } = spawnSync(command, args, {
      cwd: root, env, stdio: ['ignore', stdout, stderr], ...options,
    });
    return { exitCode: status, signal, ...(error === undefined ? {} : { error: error.message }) };
  } finally {
    closeSync(stdout);
    closeSync(stderr);
  }
}

function requireSameCheckout(revision) {
  if (git('rev-parse', 'HEAD') !== revision || git('status', '--porcelain', '--untracked-files=all') !== '') {
    throw new Error('Use a clean, trusted Git checkout and do not change it during the run.');
  }
}

async function main(args) {
  if (args.length !== 0) {
    if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
      console.log(usage);
      return 0;
    }
    throw new Error(usage);
  }
  const revision = git('rev-parse', 'HEAD');
  requireSameCheckout(revision);
  directory = mkdtempSync(join(tmpdir(), 'okproof-own-proof-'));
  console.log(`Local advisory artifacts: ${directory}`);
  summary = {
    schemaVersion: 1, revision, node: process.version, platform: process.platform, arch: process.arch,
    policy: 'report-only', issues, tests, testArgs, attempts: 0, state: 'inconclusive',
    assertionCounts: { status: 'unknown', reason: 'No complete native Node JUnit result was read.' },
  };
  record();

  // Use the repository's normal clean build rather than trusting an existing dist directory.
  summary.build = run('npm', ['run', 'build'], 'build.stdout.log', 'build.stderr.log', { shell: process.platform === 'win32' });
  if (summary.build.exitCode !== 0) throw new Error('Build did not succeed; see build logs.');
  requireSameCheckout(revision);

  const proofDir = join(directory, 'proofs');
  mkdirSync(proofDir);
  for (const issue of issues) copyFileSync(join(root, '.okproof', issue + '.md'), join(proofDir, issue + '.md'));
  summary.attempts = 1;
  record();
  summary.test = run(process.execPath, testArgs, 'first-attempt.junit.xml', 'test.stderr.log', { env: testEnv });
  record();
  requireSameCheckout(revision);

  const resultFile = join(directory, 'first-attempt.junit.xml');
  const result = readFileSync(resultFile);
  summary.rawJUnit = { file: 'first-attempt.junit.xml', sha256: createHash('sha256').update(result).digest('hex') };
  const raw = result.toString('utf8');
  if (summary.test.exitCode === null || !/<\/testsuites>\s*$/.test(raw)) {
    throw new Error('First test attempt did not produce a complete JUnit report; raw output was preserved.');
  }
  const { parseJUnit } = await import('../dist/src/junit.js');
  const outcomes = parseJUnit(raw);
  if (!outcomes.length) throw new Error('JUnit report contains no test cases.');
  const byStatus = {};
  let known = 0;
  for (const outcome of outcomes) {
    byStatus[outcome.status] = (byStatus[outcome.status] ?? 0) + 1;
    if (outcome.assertions !== undefined) known++;
  }
  summary.outcomes = byStatus;
  summary.assertionCounts = {
    status: known === 0 ? 'unknown' : known === outcomes.length ? 'reported' : 'partial',
    reported: known,
    unknown: outcomes.length - known,
    ...(known === 0 ? { reason: 'The native Node JUnit reporter did not provide assertion counts.' } : {}),
  };

  summary.matrices = {};
  for (const mode of ['compatibility', 'strict']) {
    const path = `matrix-${mode}.json`;
    const cliArgs = ['dist/src/cli.js', 'matrix', '--report-only', '--json', '--results', resultFile, '--dir', proofDir];
    const execution = run(process.execPath, cliArgs, path, `matrix-${mode}.stderr.log`,
      { env: { ...env, OKPROOF_STRICT_ASSERTIONS: mode === 'strict' ? '1' : '0' } });
    summary.matrices[mode] = { file: path, ...execution };
    if (execution.exitCode !== 0) throw new Error(`Could not produce the ${mode} matrix.`);
    const matrix = JSON.parse(readFileSync(join(directory, path), 'utf8'));
    if (JSON.stringify(matrix.issues.map((issue) => issue.issue).sort()) !== JSON.stringify([...issues].sort()) || matrix.problems.length) {
      throw new Error(`The ${mode} matrix did not include all four intended proof sets.`);
    }
    Object.assign(summary.matrices[mode], { ok: matrix.ok, summary: matrix.summary });
  }
  requireSameCheckout(revision);
  summary.state = 'reported';
  record();
  console.log(`Revision ${revision}; first attempt exit ${summary.test.exitCode}; results ${JSON.stringify(byStatus)}; assertion counts ${summary.assertionCounts.status}.`);
  console.log('Matrix verdicts are advisory; refer to both reports and the raw JUnit output.');
  return summary.test.exitCode;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (summary !== undefined) {
    summary.error = error.message;
    record();
  }
  console.error(`okproof own proof: ${error.message}`);
  process.exitCode = 2;
}
