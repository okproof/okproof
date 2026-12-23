import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeOther } from '../src/lint-langs.js';
import { bracketPairs, StatementBoundaries, rubyBlockStops } from '../src/lint-langs-index.js';

test('bracket pairs preserve nesting, inverted lookups and independent delimiter kinds', () => {
  const pairs = bracketPairs('([)] {({})} (x');
  assert.deepEqual([pairs[0], pairs[1], pairs[2], pairs[3]], [2, 3, 0, 1]);
  assert.deepEqual([pairs[5], pairs[6], pairs[7], pairs[12], pairs[13]], [10, 9, 8, -1, -1]);
});

test('statement ranges preserve previous and next delimiter positions', () => {
  const bounds = new StatementBoundaries('; hello { world } clear');
  assert.equal(bounds.before(0), -1);
  assert.equal(bounds.before(8), 0);
  assert.equal(bounds.atOrAfter(8), 8);
  assert.equal(bounds.before(17), 16);
  assert.equal(bounds.atOrAfter(9), 23); // a closing brace is not a body opener or terminator
  assert.equal(bounds.atOrAfter(17), 23);
});

test('Ruby block stops skip blank lines and preserve dedent order', () => {
  const stops = rubyBlockStops(['  describe', '    it', '', '      expect', '    end', '  end', 'it']);
  assert.deepEqual([stops[0], stops[1], stops[3], stops[4], stops[5], stops[6]], [5, 4, 4, 5, 6, 7]);
});

// Construct the fixture tag separately from this test file's own acceptance tag.
const sourceTag = '[okproof:' + '92.2]';
const largeSamples = [
  {
    lang: 'ruby',
    start: `it "works ${sourceTag}" do\n  expect(result).to eq(want)\nend\n`,
    padding: '# A note in a large Ruby file.\n',
    unfinished: 'describe "still editing"',
    test: ['works', false, false],
  },
  {
    lang: 'php',
    start: `<?php\nfunction testWorks() {\n  // ${sourceTag}\n  $this->assertSame($want, $result);\n}\n`,
    padding: '// A note in a large PHP file.\n',
    unfinished: 'function testEditing(',
    test: ['testWorks', false, false],
  },
  {
    lang: 'rust',
    start: `#[test]\nfn it_works() {\n  // ${sourceTag}\n  assert_eq!(result, want);\n}\n`,
    padding: '// A note in a large Rust file.\n',
    unfinished: '#[test]\nfn currently_editing() {',
    test: ['it_works', false, false],
  },
] as const;

test('large incomplete documents retain their prior complete assertions [okproof:92.2]', () => {
  for (const sample of largeSamples) {
    for (const repeats of [50, 6000]) {
      const { tests, tags } = analyzeOther(sample.start + sample.padding.repeat(repeats) + sample.unfinished, sample.lang);
      assert.deepEqual(tags.map(({ id }) => id), ['92.2'], sample.lang);
      assert.deepEqual(tests.map(({ name, weak, trivial }) => [name, weak, trivial]), [sample.test], sample.lang);
    }
  }
});
