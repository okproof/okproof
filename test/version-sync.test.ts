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
  const file = 'docs/github-action.md';
  for (const m of readFileSync(file, 'utf8').matchAll(/uses: okproof\/okproof@\S+ # v(\d+\.\d+\.\d+)/g)) {
    assert.equal(m[1], version, `${file} pins v${m[1]}; update it to v${version}`);
  }
});

test('the privileged split-trust example uses a published release at a full Action SHA', () => {
  const yaml = readFileSync('docs/workflows/split-trust.yml', 'utf8');
  const gate = yaml.split(/^---$/m).at(-1)!;
  assert.match(gate, /^  workflow_run:$/m);
  const refs = Array.from(gate.matchAll(/^\s+(?:- )?uses: okproof\/okproof@([^\s]+)(?: # v([^\s]+))?$/gm));
  assert.equal(refs.length, 1, 'the privileged workflow should call one external okproof action');
  assert.match(refs[0]![1]!, /^[0-9a-f]{40}$/, 'the executable Action reference must be immutable');
  // The pin is refreshed after publication; a release-prep version bump need not predict its own commit SHA.
  assert.match(refs[0]![2] ?? '', /^\d+\.\d+\.\d+$/, 'annotate the published version for maintainers');
});
