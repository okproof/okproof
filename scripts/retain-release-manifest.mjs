// Normal release workflow only: create or verify the retained manifest using
// the trusted release context and original producer outputs. No network or
// publication, and verification never generates a manifest for old artifacts.
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeManifest, verifyManifest } from './release-recovery-manifest.mjs';

const manifestName = 'release-manifest.json';
const maxAssetBytes = 32 * 1024 * 1024;
const maxManifestBytes = 1024 * 1024;

function positiveInteger(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('invalid release context integer');
  }
  return Number(value);
}

function identity(mode, env) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  if (pkg.name !== 'okproof' || typeof pkg.version !== 'string' || pkg.version.length > 64 ||
      !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(pkg.version)) {
    throw new Error('invalid release package identity');
  }
  const tag = 'v' + pkg.version;
  const ref = 'refs/tags/' + tag;
  const workflow = '.github/workflows/release.yml';
  const runAttempt = positiveInteger(env.PRODUCER_ATTEMPT);
  if (env.GITHUB_EVENT_NAME !== 'release' || env.GITHUB_REF !== ref ||
      env.GITHUB_WORKFLOW_REF !== env.GITHUB_REPOSITORY + '/' + workflow + '@' + ref ||
      env.GITHUB_WORKFLOW_SHA !== env.GITHUB_SHA || env.ASSETS_NAME !== 'release-assets-' + runAttempt ||
      (mode === 'create' && positiveInteger(env.GITHUB_RUN_ATTEMPT) !== runAttempt)) {
    throw new Error('release workflow context or producer attempt mismatch');
  }
  return {
    repository: env.GITHUB_REPOSITORY, repositoryId: positiveInteger(env.GITHUB_REPOSITORY_ID),
    package: pkg.name, version: pkg.version, tag, commit: env.GITHUB_SHA, workflow,
    runId: positiveInteger(env.GITHUB_RUN_ID), runAttempt, archiveSha256: env.DIGEST,
  };
}

function readBoundedFile(path, maximum) {
  const entry = lstatSync(path);
  if (!entry.isFile() || entry.size === 0 || entry.size > maximum) throw new Error('retained member is not a bounded regular file');
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.dev !== entry.dev || opened.ino !== entry.ino ||
        opened.size !== entry.size || opened.size > maximum) throw new Error('retained member changed before reading');
    const bytes = readFileSync(fd);
    if (bytes.length !== opened.size || bytes.length > maximum) throw new Error('retained member changed while reading');
    return bytes;
  } finally {
    closeSync(fd);
  }
}

try {
  const [mode, dir, ...extra] = process.argv.slice(2);
  if (!['create', 'verify'].includes(mode) || !dir || extra.length !== 0) throw new Error('expected create|verify and retained directory');
  const reviewed = identity(mode, process.env);
  if (!lstatSync(dir).isDirectory()) throw new Error('retained directory must be a real directory');
  const names = ['tgz', 'spdx.json', 'intoto.jsonl'].map(ext => 'okproof-' + reviewed.version + '.' + ext);
  const expected = [...names, ...(mode === 'verify' ? [manifestName] : [])].sort();
  const listed = readdirSync(dir).sort();
  if (listed.length !== expected.length || listed.some((name, i) => name !== expected[i])) {
    throw new Error('retained directory does not contain the exact expected members');
  }
  const assets = Object.fromEntries(names.map(name => [name, readBoundedFile(join(dir, name), maxAssetBytes)]));
  const manifestPath = join(dir, manifestName);
  if (mode === 'create') writeFileSync(manifestPath, makeManifest(reviewed, assets), { flag: 'wx' });
  else verifyManifest(reviewed, assets, readBoundedFile(manifestPath, maxManifestBytes));
  console.log('Release retention manifest: ' + mode + ' complete.');
} catch (error) {
  console.error('Release retention manifest: ' + (error instanceof Error ? error.message : 'could not process retained files'));
  process.exitCode = 1;
}
