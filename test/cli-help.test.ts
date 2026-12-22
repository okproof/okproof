import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('<command> --help and help <command> print only that command', () => {
  for (const r of [run('gate', '--help'), run('gate', '-h'), run('help', 'gate')]) {
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^Usage:\n {2}okproof gate /);
    assert.doesNotMatch(r.stdout, /okproof ingest /);
  }
});

test('help for an unknown command exits 2 and prints the full usage', () => {
  const r = run('nope', '--help');
  assert.equal(r.status, 2);
  assert.match(r.stdout, /Unknown command "nope"/);
  assert.match(r.stdout, /okproof ingest /);
});

test('--help alone still prints every command', () => {
  const r = run('--help');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /okproof gate /);
  assert.match(r.stdout, /okproof mcp /);
});
