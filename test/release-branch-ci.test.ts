import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const workflow = (name: string) => readFileSync(`.github/workflows/${name}.yml`, 'utf8');
// This repository keeps workflow event declarations at the top, in a compact
// block. Read only that block, not any comments or job commands below it.
const events = (text: string) => text.match(/^on:\n((?:[ \t].*\n)*)/m)?.[1] ?? '';
const event = (text: string, name: string) => events(text)
  .match(new RegExp(`^  ${name}:\\n((?:    .*\\n)*)`, 'm'))?.[1];

test('staging and release preparation branch pushes run standard CI and CodeQL', () => {
  for (const name of ['ci', 'codeql']) {
    assert.match(event(workflow(name), 'push') ?? '', /^    branches: \[main, staging, 'release\/\*\*'\]$/m, name);
  }
});

test('pull requests targeting staging and maintenance branches can run CodeQL', () => {
  assert.match(event(workflow('codeql'), 'pull_request') ?? '', /^    branches: \[main, staging, 'release\/\*\*'\]$/m);
  assert.equal(event(workflow('ci'), 'pull_request'), '');
});

test('release preparation triggers do not enable publishing or Pages deployment', () => {
  assert.equal(events(workflow('release')), '  release:\n    types: [published]\n');
  assert.match(workflow('release'), /git merge-base --is-ancestor "\$GITHUB_SHA" origin\/main/);
  assert.match(event(workflow('pages'), 'push') ?? '', /^    branches: \[main\]$/m);
});
