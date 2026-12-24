import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
const group = ci.match(/^  group: (.+)$/m)?.[1] ?? '';

test('CI workflow concurrency separates push runs and retains PR supersession', () => {
  assert.equal(group, "${{ github.workflow }}-${{ github.event.pull_request.number || format('push-{0}-{1}', github.sha, github.run_id) }}");
  assert.match(ci, /^  cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}$/m);
  assert.match(ci, /^  test:\n    runs-on: \$\{\{ matrix\.os \}\}\n    timeout-minutes: 25\n    strategy:\n      fail-fast: false\n      matrix:\n        os: \[ubuntu-latest\]\n        node: \[20, 22, 24\]\n        include:\n          - os: windows-latest\n            node: 20\n          - os: windows-latest\n            node: 22\n          - os: macos-latest\n            node: 22$/m);
  assert.match(ci, /^  launchers:\n    runs-on: ubuntu-latest$/m);
});

// A deliberately small local admission model, not an Actions-provider experiment.
// GitHub documents one active workflow per concurrency group. Distinct groups
// are eligible for admission independently, but hosted runner capacity may still queue jobs.
test('local model: an earlier push with queued macOS cannot hold the next revision in its group', () => {
  const admission = new Set<string>();
  const admit = (key: string) => admission.has(key) ? 'pending' : (admission.add(key), 'eligible');
  const oldGroup = (ref: string) => `CI-${ref}`;
  const newGroup = (sha: string, runId: number) => `CI-push-${sha}-${runId}`;
  assert.equal(admit(oldGroup('refs/heads/main')), 'eligible');
  assert.equal(admit(oldGroup('refs/heads/main')), 'pending');
  admission.clear();
  assert.equal(admit(newGroup('a'.repeat(40), 1)), 'eligible');
  assert.equal(admit(newGroup('b'.repeat(40), 2)), 'eligible');
  assert.equal(admit(newGroup('b'.repeat(40), 3)), 'eligible', 'even a separate push run for the same SHA does not share the group');
  assert.equal(admission.size, 3, 'the model admits distinct push runs without canceling the earlier one');
});
