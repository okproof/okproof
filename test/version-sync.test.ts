import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string;

test('the launcher packages carry the package.json version', () => {
  assert.match(readFileSync('packaging/pypi/pyproject.toml', 'utf8'), new RegExp(`^version = "${version}"$`, 'm'));
  assert.match(readFileSync('packaging/crates/Cargo.toml', 'utf8'), new RegExp(`^version = "${version}"$`, 'm'));
  assert.equal(JSON.parse(readFileSync('server.json', 'utf8')).version, version);
});

function documentedActionPinVersions(text: string): string[] {
  // Immutable SHA examples or placeholders (which can contain spaces), not the moving v0 tag.
  const references = Array.from(text.matchAll(/^[ \t]*(?:-[ \t]+)?uses:[ \t]+okproof\/okproof@([^\r\n]*)$/gm), m => m[1]!.trimEnd());
  const pins = references.filter(ref => ref !== 'v0');
  assert.ok(pins.length > 0, 'expected at least one documented Action pin example');
  return pins.map((ref) => {
    const label = /^(?:[0-9a-f]{40}|<[^>]+>)[ \t]+# v(\d+\.\d+\.\d+)$/.exec(ref);
    assert.ok(label, 'annotate a full SHA or illustrative placeholder with its published version');
    return label[1]!;
  });
}

test('the example Action pins in the docs name the current release', () => {
  const file = 'docs/github-action.md';
  const published = readFileSync('site/published-version.txt', 'utf8').trim();
  assert.match(published, /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/);
  for (const label of documentedActionPinVersions(readFileSync(file, 'utf8'))) {
    assert.equal(label, published, `${file} pins v${label}; the reviewed published version is v${published}`);
  }
});

test('Action documentation pin check handles placeholders and immutable examples without a vacuous pass', () => {
  const examples = [
    '  - uses: okproof/okproof@v0',
    '  - uses: okproof/okproof@<full commit sha> # v0.5.0',
    '  - uses: okproof/okproof@' + 'a'.repeat(40) + ' # v0.5.1',
    '  - name: Prove the criteria',
    '    uses: okproof/okproof@' + 'b'.repeat(40) + ' # v0.5.2',
  ].join('\n');
  assert.deepEqual(documentedActionPinVersions(examples), ['0.5.0', '0.5.1', '0.5.2']);
  assert.throws(() => documentedActionPinVersions('  - uses: okproof/okproof@v0'), /at least one/);
  assert.throws(() => documentedActionPinVersions('  - uses: okproof/okproof@<full commit sha>'), /annotate/);
  assert.throws(() => documentedActionPinVersions('  - uses: okproof/okproof@main # v0.5.0'), /full SHA/);
  assert.throws(() => documentedActionPinVersions(examples + '\n  -  uses:   okproof/okproof@main # v0.5.0'), /full SHA/);
});

test('Action documentation pin check rejects empty references and whitespace after the at sign', () => {
  const valid = '  - uses: okproof/okproof@<full commit sha> # v0.5.0';
  assert.deepEqual(documentedActionPinVersions(valid + '  '), ['0.5.0']);
  for (const malformed of [' <full commit sha> # v0.5.0', '', ' v0', '\t' + 'a'.repeat(40) + ' # v0.5.0']) {
    assert.throws(() => documentedActionPinVersions(valid + '\n  - uses: okproof/okproof@' + malformed), /full SHA/);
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
  assert.equal(refs[0]![2], readFileSync('site/published-version.txt', 'utf8').trim(), 'annotate the reviewed published version for maintainers');
});
