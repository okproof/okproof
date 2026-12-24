import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));

async function project(): Promise<string> {
  const cwd = await mkdtemp(join(await realpath(tmpdir()), 'doctor-browser-'));
  await mkdir(join(cwd, '.github', 'workflows'), { recursive: true });
  await writeFile(join(cwd, '.github', 'CODEOWNERS'), '/.okproof/ @team\n');
  await writeFile(join(cwd, '.gitignore'), '.okproof/ledger-*\n');
  await writeFile(join(cwd, '.github', 'workflows', 'okproof.yml'), [
    'on: pull_request',
    'jobs:',
    '  prove:',
    '    steps:',
    '      - uses: okproof/okproof@v0',
    '        with:',
    '          results: junit.xml',
    '',
  ].join('\n'));
  return cwd;
}

function doctor(cwd: string, browser?: string, json = true) {
  const result = spawnSync(process.execPath, [cli, 'doctor', '--no-network', ...(json ? ['--json'] : [])], {
    cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_CHROME: browser }), timeout: 30_000,
  });
  assert.ifError(result.error);
  return result;
}

function browserCheck(result: ReturnType<typeof doctor>) {
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.ok, true);
  assert.equal(output.schemaVersion, 1);
  return output.checks.find((check: { id: string }) => check.id === 'browser-path');
}

test('doctor warns for a missing or non-executable configured browser path without failing setup [okproof:236.1] [okproof:236.4]', async (t) => {
  const cwd = await project();
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, 'browser-directory'));
  const cases = [
    ['missing-browser', /(?:does not exist|could not be found)/i],
    ['browser-directory', /not a regular file/i],
  ] as [string, RegExp][];
  if (process.platform !== 'win32') {
    await writeFile(join(cwd, 'not-executable'), 'not an executable\n', { mode: 0o600 });
    cases.push(['not-executable', /not executable/i]);
  }
  for (const [path, message] of cases) {
    const check = browserCheck(doctor(cwd, path));
    assert.ok(check, 'expected a diagnostic for a configured path');
    assert.equal(check.severity, 'warning');
    assert.equal(check.status, 'failed');
    assert.match(check.message, message);
    assert.match(check.remediation, /OKPROOF_CHROME/);
  }
});

test('doctor reports a browser candidate without executing it or changing existing checks [okproof:236.2]', async (t) => {
  const cwd = await project();
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const launcher = process.platform === 'win32' ? 'browser.cmd' : 'browser-probe';
  const script = process.platform === 'win32' ? '@echo called>browser-launched\r\n' : '#!/bin/sh\nprintf called > browser-launched\n';
  await writeFile(join(cwd, launcher), script, { mode: 0o700 });
  const absent = doctor(cwd);
  const configured = doctor(cwd, launcher);
  const check = browserCheck(configured);
  assert.ok(check, 'expected a diagnostic for a configured path');
  assert.equal(check.status, 'skipped');
  assert.match(check.message, /launch (?:was )?not (?:verified|checked)/i);
  assert.equal(configured.status, absent.status);
  assert.deepEqual(JSON.parse(configured.stdout).checks.filter((c: { id: string }) => c.id !== 'browser-path'), JSON.parse(absent.stdout).checks);
  assert.match(doctor(cwd, launcher, false).stdout, /launch (?:was )?not (?:verified|checked)/i);
  await assert.rejects(access(join(cwd, 'browser-launched')), { code: 'ENOENT' });
});

test('doctor leaves linked browser paths unverified [okproof:236.2]', async (t) => {
  const cwd = await project();
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const installation = join(cwd, 'installation');
  await mkdir(installation);
  const filename = process.platform === 'win32' ? 'browser.exe' : 'browser-probe';
  const target = join(installation, filename);
  await writeFile(target, 'local fixture, not a browser\n', { mode: 0o700 });
  await symlink(installation, join(cwd, 'browser-directory-link'), process.platform === 'win32' ? 'junction' : 'dir');
  const links = [join('browser-directory-link', filename), join('browser-directory-link', 'missing')];
  if (process.platform !== 'win32') {
    await symlink(target, join(cwd, 'browser-file-link'));
    links.push('browser-file-link');
  }

  for (const path of links) {
    const check = browserCheck(doctor(cwd, path));
    assert.ok(check);
    assert.equal(check.status, 'skipped');
    assert.equal(check.severity, 'warning');
    assert.match(check.message, /symbolic link or junction.*launch not verified/i);
    assert.doesNotMatch(check.message, /browser candidate/i);
    assert.doesNotMatch(check.message, /installation/);
  }
});

test('doctor does not turn a different literal browser path into a candidate', async (t) => {
  const cwd = await project();
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const browserDir = join(cwd, 'browser-directory');
  const linkedTarget = join(cwd, 'nested', 'installation');
  await mkdir(browserDir);
  await mkdir(linkedTarget, { recursive: true });
  const filename = process.platform === 'win32' ? 'browser.cmd' : 'browser-probe';
  const launcher = process.platform === 'win32' ? '@echo called>browser-launched\r\n' : '#!/bin/sh\nprintf called > browser-launched\n';
  await writeFile(join(cwd, filename), launcher, { mode: 0o700 });
  await writeFile(join(browserDir, filename), launcher, { mode: 0o700 });
  await symlink(linkedTarget, join(cwd, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');

  // Do not use path.join here: it would normalize away the path elements under test.
  for (const configured of [
    ['linked', '..', filename].join(sep),
    ['missing', '..', filename].join(sep),
    filename + sep,
    [filename, '.'].join(sep),
  ]) {
    const check = browserCheck(doctor(cwd, configured));
    assert.equal(check.status, 'skipped', configured);
    assert.match(check.message, /launch not verified/i, configured);
    assert.doesNotMatch(check.message, /points to a browser candidate/i, configured);
  }
  for (const configured of [
    ['.', filename].join(sep),
    ['browser-directory', '.', filename].join(sep),
    ['browser-directory', filename].join(sep),
  ]) {
    const check = browserCheck(doctor(cwd, configured));
    assert.equal(check.status, 'skipped');
    assert.match(check.message, /points to a browser candidate/i, configured);
  }
  await assert.rejects(access(join(cwd, 'browser-launched')), { code: 'ENOENT' });
});

test('contributor guidance distinguishes optional local browser tests from required CI [okproof:236.3]', async () => {
  const guide = await readFile(new URL('../../CONTRIBUTING.md', import.meta.url), 'utf8');
  assert.match(guide, /skip when no browser candidate is found/i);
  assert.match(guide, /OKPROOF_CHROME[\s\S]*doctor --no-network/);
  assert.match(guide, /does not skip tests or replace required CI checks/i);
});
