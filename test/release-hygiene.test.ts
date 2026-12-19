import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const version: string = JSON.parse(readFileSync('package.json', 'utf8')).version;
const read = (p: string) => readFileSync(p, 'utf8');

test('launchers, citation and changelog carry the package.json version', () => {
  assert.match(read('CITATION.cff'), new RegExp(`^version: ${version.replace(/\./g, '\.')}$`, 'm'));
  assert.match(read('packaging/crates/Cargo.toml'), new RegExp(`^version = "${version.replace(/\./g, '\.')}"$`, 'm'));
  assert.match(read('packaging/pypi/pyproject.toml'), new RegExp(`^version = "${version.replace(/\./g, '\.')}"$`, 'm'));
  assert.match(read('packaging/pypi/okproof/__init__.py'), new RegExp(`__version__ = "${version.replace(/\./g, '\.')}"`));
  assert.match(read('packaging/docker/Dockerfile'), new RegExp(`ARG OKPROOF_VERSION=${version.replace(/\./g, '\.')}`));
  const top = /^## \[(\d+\.\d+\.\d+)\]/m.exec(read('CHANGELOG.md'));
  assert.equal(top?.[1], version, 'the newest released section of CHANGELOG.md is the package version');
});

test('CITATION.cff date-released equals the date of the newest changelog release', () => {
  const m = /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})/m.exec(read('CHANGELOG.md'));
  assert.ok(m);
  assert.match(read('CITATION.cff'), new RegExp(`^date-released: ${m[2]}$`, 'm'));
});

test('the published tarball stays small and holds no tests, fixtures or sources of tests', () => {
  const r = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8', shell: process.platform === 'win32' });
  assert.equal(r.status, 0, r.stderr);
  const info = JSON.parse(r.stdout)[0] as { size: number; unpackedSize: number; files: { path: string }[] };
  const bad = info.files.map((f) => f.path).filter((p) => /^(dist\/test|test|examples|docs|\.github|scripts|editors|packaging|site)\//.test(p) || /\.map$/.test(p));
  assert.deepEqual(bad, []);
  assert.ok(info.size < 600 * 1024, `packed size ${info.size} bytes should stay under 600 KB`);
  assert.ok(info.unpackedSize < 2 * 1024 * 1024, `unpacked size ${info.unpackedSize} bytes should stay under 2 MB`);
});
