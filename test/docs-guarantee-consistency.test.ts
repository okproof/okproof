import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const doc = (name: string) => readFileSync(`docs/${name}.md`, 'utf8');
test('assertion and evidence-level descriptions distinguish strict, compatibility and manual paths', () => {
  const assertions = doc('assertion-proof');
  const levels = doc('evidence-levels');
  assert.match(assertions.split('\n')[2]!, /strict assertions.*unknown count.*source lint.*strict assertions off.*compatibility.*manual evidence/i);
  assert.match(levels.match(/^\| E2 .*$/m)?.[0] ?? '', /unknown counts.*strict assertions.*off/i);
  assert.match(levels, /under the configured\nassertion policy/);
  assert.match(assertions.match(/^\| Generic JUnit XML .*$/m)?.[0] ?? '', /assertions.*property.*okproof\.assertions/);
  assert.doesNotMatch(assertions, /only route that carries a count/);
});
test('sync describes implemented opt-in push and current versus legacy tag hash lengths', () => {
  const sync = doc('reviewing-and-sync');
  assert.doesNotMatch(sync, /Not built yet:[^\n]*sync --push/);
  assert.match(sync, /sync --issue 142 --push` \(opt-in\)/);
  assert.match(sync, /8 hex digits/);
  assert.match(sync, /4 hex digits/);
});

test('assertion descriptions include invalid JUnit attribute fallback, lint policy, and no-tag manual restriction', () => {
  const assertions = doc('assertion-proof');
  const levels = doc('evidence-levels');
  const row = assertions.match(/^\| Generic JUnit XML .*$/m)?.[0] ?? '';
  assert.match(row, /absent or invalid/);
  assert.match(row, /1 to 9 trimmed digits/);
  assert.match(assertions.split('\n')[2]!, /enabled.*permitted.*manual evidence.*no tagged test/i);
  assert.match(levels.match(/^\| E2 .*$/m)?.[0] ?? '', /enabled and permitted source lint/);
  assert.match(levels, /manual evidence.*only when no tagged test/i);
});

test('homepage and coverage guidance distinguish evidence from semantic proof and published from development', () => {
  const home = readFileSync('site/index.html', 'utf8');
  const level = home.match(/<tr><td>E2<\/td>.*?<\/tr>/)?.[0] ?? '';
  assert.match(level, /unknown counts.*compatibility/i);
  assert.match(home, /documentation may describe unreleased features/i);
  assert.match(home, /strict assertions.*unknown counts.*source lint/i);
  const coverage = doc('coverage-diff');
  assert.match(coverage, /changed executable lines.*recorded execution.*LCOV/i);
  assert.doesNotMatch(coverage, /gate proves each criterion|closes that gap|test that proves a criterion/i);
  assert.match(coverage, /Line coverage says a line ran, not that a test checked what it did/);
});
