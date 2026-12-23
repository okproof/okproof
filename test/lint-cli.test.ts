import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const lint = (cwd: string, ...args: string[]) => spawnSync(process.execPath, [cli, 'lint', ...args], {
  cwd, encoding: 'utf8', env: cleanEnv(),
});

test('lint rejects unknown options, extra roots and missing explicit values [okproof:212.1]', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-lint-usage-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const cases: [string[], RegExp][] = [
    [['--tesst', '.', '--json'], /unknown option.*--tesst/i],
    [['--format', 'junit', '.'], /unknown option.*--format/i],
    [['.', 'extra'], /one scan directory.*extra/i],
    [['--tests'], /--tests.*(?:value|argument)/i],
    [['--tests', '--json'], /--tests.*(?:value|argument)/i],
    [['--tests='], /--tests.*(?:value|argument)/i],
  ];
  for (const [args, message] of cases) {
    const result = lint(cwd, ...args);
    assert.equal(result.status, 2, `${JSON.stringify(args)}: ${result.stdout}${result.stderr}`);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, message);
  }
});

test('lint rejects an explicitly missing or non-directory scan root [okproof:212.2]', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-lint-root-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, 'not-a-directory.txt'), 'plain file');
  for (const dir of ['missing-root', 'not-a-directory.txt']) {
    const result = lint(cwd, '--json', dir);
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /lint scan directory/i);
    assert.ok(result.stderr.includes(dir));
  }
});

test('lint reports an unmatched explicit selector in text and JSON, not a default empty scan [okproof:212.3] [okproof:212.4]', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-lint-empty-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, 'tests'));
  const empty = lint(cwd, '--json');
  assert.equal(empty.status, 0, empty.stderr);
  assert.equal(JSON.parse(empty.stdout).filesScanned, 0);
  assert.equal(JSON.parse(empty.stdout).notes.some((n: string) => /matched --tests/i.test(n)), false);

  const spec = 'tests/*.spec.js';
  const none = lint(cwd, '--tests', spec);
  assert.equal(none.status, 0, none.stderr);
  assert.match(none.stdout, /no test files matched --tests/i);
  assert.ok(none.stdout.includes(spec));
  const json = lint(cwd, '--json', `--tests=${spec}`);
  assert.equal(json.status, 0, json.stderr);
  const report = JSON.parse(json.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.filesScanned, 0);
  assert.ok(report.notes.some((n: string) => /no test files matched --tests/i.test(n) && n.includes(spec)));

  const missing = lint(cwd, '--tests', 'missing/*.test.js', '--json');
  assert.equal(missing.status, 2, missing.stdout + missing.stderr);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /cannot read test search directory/i);
  assert.ok(missing.stderr.includes('missing'));

  await writeFile(join(cwd, 'tests', 'valid.test.js'), 'test("valid", () => { expect(one()).toBe(1); });\n');
  const valid = lint(cwd, '.', '--tests=tests/*.test.js', '--json', '--tag-scope=test', '--max-claims=4');
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).filesScanned, 1);
  assert.equal(JSON.parse(valid.stdout).notes.some((n: string) => /matched --tests/i.test(n)), false);
});

test('lint does not report an unreadable explicit search directory as an empty scan', {
  skip: process.platform === 'win32' || process.getuid?.() === 0,
}, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-lint-unreadable-'));
  const tests = join(cwd, 'tests');
  await mkdir(tests);
  t.after(async () => {
    await chmod(tests, 0o700);
    await rm(cwd, { recursive: true, force: true });
  });
  await chmod(tests, 0);
  const result = lint(cwd, '--tests', 'tests/*.js', '--json');
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /cannot read test search directory/i);
});

test('lint rejects an unreadable selected file while retaining the read cap for a readable large file', {
  skip: process.platform === 'win32' || process.getuid?.() === 0,
}, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-lint-file-read-'));
  const file = join(cwd, 'one.test.js');
  t.after(async () => {
    await chmod(file, 0o600);
    await rm(cwd, { recursive: true, force: true });
  });
  await writeFile(file, 'x'.repeat(1_000_001));
  const large = lint(cwd, '--tests', 'one.test.js', '--json');
  assert.equal(large.status, 0, large.stderr);
  assert.equal(JSON.parse(large.stdout).filesScanned, 0);
  assert.ok(JSON.parse(large.stdout).notes.some((note: string) => /skipped one\.test\.js: larger/.test(note)));

  await chmod(file, 0);
  const result = lint(cwd, '--tests', 'one.test.js', '--json');
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /cannot read test file "one\.test\.js"/i);
});

test('lint only enters directories that can contain a selected glob match', {
  skip: process.platform === 'win32' || process.getuid?.() === 0,
}, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-lint-glob-'));
  const ignored = join(cwd, 'tests', 'unrelated');
  const relevant = join(cwd, 'tests', 'allowed');
  await mkdir(ignored, { recursive: true });
  await mkdir(relevant, { recursive: true });
  t.after(async () => {
    await chmod(ignored, 0o700);
    await chmod(relevant, 0o700);
    await rm(cwd, { recursive: true, force: true });
  });
  const source = 'test("valid", () => { expect(one()).toBe(1); });\n';
  await writeFile(join(cwd, 'tests', 'shallow.test.js'), source);
  await writeFile(join(relevant, 'nested.test.js'), source);
  await chmod(ignored, 0);
  for (const spec of ['tests/*.test.js', 'tests/a?lowed/*.test.js']) {
    const result = lint(cwd, '--tests', spec, '--json');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(JSON.parse(result.stdout).filesScanned, 1);
  }

  await chmod(relevant, 0);
  for (const spec of ['tests/a?lowed/*.test.js', 'tests/**/nested.test.js', 'tests']) {
    const result = lint(cwd, '--tests', spec, '--json');
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /cannot read test search directory/i);
    assert.ok(result.stderr.includes('allowed'), result.stderr);
  }
});
