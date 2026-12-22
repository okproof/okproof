import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string;

test('the launcher packages carry the package.json version', () => {
  assert.match(readFileSync('packaging/pypi/pyproject.toml', 'utf8'), new RegExp(`^version = "${version}"$`, 'm'));
  assert.match(readFileSync('packaging/crates/Cargo.toml', 'utf8'), new RegExp(`^version = "${version}"$`, 'm'));
  assert.equal(JSON.parse(readFileSync('server.json', 'utf8')).version, version);
});

test('the example Action pins in the docs name the current release', () => {
  for (const file of ['docs/github-action.md', 'docs/workflows/split-trust.yml']) {
    for (const m of readFileSync(file, 'utf8').matchAll(/uses: okproof\/okproof@\S+ # v(\d+\.\d+\.\d+)/g)) {
      assert.equal(m[1], version, `${file} pins v${m[1]}; update it to v${version}`);
    }
  }
});
