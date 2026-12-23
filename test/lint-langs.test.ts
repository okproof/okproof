import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lintTests } from '../src/index.js';
import { analyzeOther, otherLangOf, OTHER_TEST_NAME } from '../src/lint-langs.js';

const RSPEC = `require 'rails_helper'

RSpec.describe Account do
  # a comment mentioning expect(x) must not count
  it "signs in [okproof:5.1]" do
    user = create(:user)
    expect(user.sign_in("pw")).to be_truthy
  end

  it "has no check [okproof:5.2]" do
    user = create(:user)
    user.sign_in("pw")
    puts "expect(1).to eq(1)"
  end

  specify "only a constant [okproof:5.3]" do
    expect(true).to eq(true)
    expect(1).to eq 1
  end

  context "locks out [okproof:5.4]" do
    it "after five tries" do
      expect { 5.times { user.fail } }.to change(user, :locked).to(true)
    end
  end

  it "one liner [okproof:5.1]" do expect(1 + a).to eq(2) end

  # [okproof:5.2]
  it "tagged by a comment above" do
    user.sign_in("pw")
    expect(user).to be_valid
  end

  it "pending with no body [okproof:5.3]"

  it "matchers via should [okproof:5.4]" do
    user.should be_valid
  end

  it "heredoc hides words [okproof:5.2]" do
    text = <<~EOS
      expect(1).to eq(1)
    EOS
    text
  end
end
`;

test('ruby: RSpec examples are judged, constants and strings do not count [okproof:92.3]', () => {
  const r = analyzeOther(RSPEC, 'ruby');
  const by = (n: string) => r.tests.find((t) => t.name === n)!;
  assert.equal(by('signs in').weak, false);
  assert.equal(by('has no check').weak, true);
  assert.equal(by('has no check').trivial, false);
  assert.equal(by('only a constant').weak, true);
  assert.equal(by('only a constant').trivial, true);
  assert.equal(by('only a constant').detail, 'only constant or fixture comparisons');
  assert.equal(by('locks out').suite, true);
  assert.equal(by('one liner').weak, false);
  assert.equal(by('tagged by a comment above').weak, false);
  assert.deepEqual(by('tagged by a comment above').ids, ['5.2']);
  assert.equal(by('pending with no body').weak, true);
  assert.equal(by('matchers via should').weak, false);
  assert.equal(by('heredoc hides words').weak, true);
  assert.equal(r.tags.length, 9);
  assert.equal(r.tags[0]!.line, 5);
});

test('ruby: a tag inside an example body joins that example; unmatched tags stay tags only', () => {
  const src = `describe X do\n  it "works" do\n    # [okproof:1.1]\n    expect(a).to eq(b)\n  end\nend\n# [okproof:9.9]\n`;
  const r = analyzeOther(src, 'ruby');
  assert.equal(r.tests.length, 1);
  assert.equal(r.tests[0]!.name, 'works');
  assert.equal(r.tests[0]!.weak, false);
  assert.equal(r.tags.length, 2);
});

const PHPUNIT = `<?php
use PHPUnit\\Framework\\TestCase;

/** [okproof:7.9] */
final class LoginTest extends TestCase
{
    /**
     * [okproof:7.1]
     */
    public function testSignsIn(): void
    {
        $user = new User();
        $this->assertTrue($user->signIn('pw'));
    }

    // [okproof:7.2]
    public function testNoAssertion(): void
    {
        $user = new User();
        $user->signIn('pw'); // $this->assertTrue(x)
        $text = '$this->assertSame(1, 2)';
    }

    #[Test]
    #[TestDox('constant only [okproof:7.3]')]
    public function locksOut(): void
    {
        $this->assertTrue(true);
        self::assertSame(1, 1);
    }

    /** @test */
    public function expectsException(): void
    {
        // [okproof:7.4]
        $this->expectException(LockedException::class);
        $user->fail();
    }

    public function helper(): void
    {
        // [okproof:7.5]
        $x = 1;
    }
}
`;

test('php: PHPUnit methods, docblock/attribute/body tags, class tag, helper ignored [okproof:92.3]', () => {
  const r = analyzeOther(PHPUNIT, 'php');
  const by = (n: string) => r.tests.find((t) => t.name === n)!;
  assert.equal(by('testSignsIn').weak, false);
  assert.deepEqual(by('testSignsIn').ids, ['7.1']);
  assert.equal(by('testNoAssertion').weak, true);
  assert.equal(by('testNoAssertion').trivial, false);
  assert.equal(by('locksOut').weak, true);
  assert.equal(by('locksOut').trivial, true);
  assert.equal(by('expectsException').weak, false);
  assert.deepEqual(by('expectsException').ids, ['7.4']);
  assert.equal(by('LoginTest').suite, true);
  assert.equal(r.tests.some((t) => t.name === 'helper'), false);
  assert.equal(r.tags.length, 6);
});

const PEST = `<?php
describe('auth', function () {
    it('signs in [okproof:7.1]', function () {
        $r = login('a', 'b');
        expect($r->ok)->toBeTrue();
    });

    test('nothing [okproof:7.2]', function () {
        login('a', 'b');
    });

    it('constant [okproof:7.3]', fn () => expect(true)->toBeTrue());
});
`;

test('php: Pest it/test calls', () => {
  const r = analyzeOther(PEST, 'php');
  assert.deepEqual(
    r.tests.map((t) => [t.name, t.weak, t.trivial]),
    [
      ['signs in', false, false],
      ['nothing', true, false],
      ['constant', true, true],
    ],
  );
});

const RUST = `use super::*;

// [okproof:3.1]
#[test]
fn adds_numbers() {
    assert_eq!(add(1, 2), 3);
}

#[test]
fn no_check() {
    // [okproof:3.2]
    let _ = add(1, 2);
    println!("assert_eq!(1, 1)");
}

/// [okproof:3.3]
#[tokio::test]
async fn constants_only() {
    assert!(true);
    assert_eq!(1u32, 1);
}

#[test]
#[should_panic(expected = "boom")]
// [okproof:3.4]
fn panics() {
    explode();
}

#[test]
fn mixed() {
    // [okproof:3.1]
    assert!(true);
    assert_ne!(compute(), 0, "must be set");
}

#[cfg(test)]
mod helpers {
    // [okproof:3.5]
    fn not_a_test() {}
}

fn lifetime<'a>(x: &'a str) -> &'a str { x } // [okproof:3.6]
`;

test('rust: #[test] functions, macros, should_panic, constants, comments and lifetimes [okproof:92.3]', () => {
  const r = analyzeOther(RUST, 'rust');
  const by = (n: string) => r.tests.find((t) => t.name === n)!;
  assert.deepEqual(by('adds_numbers').ids, ['3.1']);
  assert.equal(by('adds_numbers').weak, false);
  assert.equal(by('no_check').weak, true);
  assert.equal(by('no_check').trivial, false);
  assert.equal(by('constants_only').weak, true);
  assert.equal(by('constants_only').trivial, true);
  assert.equal(by('panics').weak, false);
  assert.equal(by('mixed').weak, false);
  assert.deepEqual(by('mixed').ids, ['3.1']);
  assert.equal(r.tests.length, 5);
  assert.equal(r.tags.length, 7);
});

test('extensions and file names', () => {
  assert.equal(otherLangOf('spec/a_spec.rb'), 'ruby');
  assert.equal(otherLangOf('tests/LoginTest.php'), 'php');
  assert.equal(otherLangOf('tests/api.rs'), 'rust');
  assert.equal(otherLangOf('a.ts'), undefined);
  for (const f of ['spec/a_spec.rb', 'test/a_test.rb', 'tests/LoginTest.php', 'tests/api.rs', 'src/foo_tests.rs']) assert.ok(OTHER_TEST_NAME.test(f), f);
  assert.equal(OTHER_TEST_NAME.test('src/lib.rs'), false);
  assert.equal(OTHER_TEST_NAME.test('app/models/user.rb'), false);
});

test('scanners stay within the performance regression time budget on hostile input [okproof:92.1]', () => {
  const t0 = Date.now();
  for (const lang of ['ruby', 'php', 'rust'] as const) {
    analyzeOther(`[okproof:1.1] ${'it "'.repeat(20000)}`, lang);
    analyzeOther(`${'function a( '.repeat(5000)}[okproof:1.1]`, lang);
    analyzeOther(`${'#[test] fn x() { '.repeat(3000)}[okproof:1.1]`, lang);
    analyzeOther(`${'<<~A '.repeat(5000)}[okproof:1.1]`, lang);
  }
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
});

test('lintTests reads Ruby, PHP and Rust test files from disk', async () => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-lintlangs-'));
  try {
    await mkdir(join(root, '.okproof'));
    await writeFile(join(root, '.okproof', '5.md'), '## #5 Langs\n- [ ] One\n- [ ] Two\n- [ ] Three\n- [ ] Four\n');
    await mkdir(join(root, 'spec'));
    await mkdir(join(root, 'tests'));
    await writeFile(join(root, 'spec', 'account_spec.rb'), RSPEC.replace(/5\.4/g, '5.1'));
    await writeFile(join(root, 'tests', 'LoginTest.php'), PHPUNIT.replace(/7\.\d/g, '5.2'));
    await writeFile(join(root, 'tests', 'api.rs'), RUST.replace(/3\.\d/g, '5.3'));
    await writeFile(join(root, 'tests', 'helper.php'), '<?php // [okproof:5.9]\n');
    const r = await lintTests({ dir: root });
    assert.equal(r.filesScanned, 3);
    const files = new Set(r.weak.map((w) => w.file));
    assert.deepEqual([...files].sort(), ['spec/account_spec.rb', 'tests/LoginTest.php', 'tests/api.rs']);
    assert.ok(r.weak.some((w) => w.file === 'tests/api.rs' && w.name === 'no_check' && w.reason === 'none'));
    assert.ok(r.weak.some((w) => w.file === 'tests/api.rs' && w.name === 'constants_only' && w.reason === 'trivial'));
    assert.ok(r.weak.some((w) => w.file === 'spec/account_spec.rb' && w.name === 'has no check'));
    assert.ok(r.asserting.some((w) => w.file === 'tests/LoginTest.php' && w.name === 'testSignsIn'));
    assert.equal(r.ok, false);
    // A Rust unit-test file outside tests/ is scanned when named.
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src', 'lib.rs'), '#[cfg(test)]\nmod t {\n  #[test]\n  fn a() { /* [okproof:5.1] */ }\n}\n');
    const one = await lintTests({ dir: root, tests: 'src/lib.rs' });
    assert.equal(one.weak.length, 1);
    assert.equal(one.weak[0]!.name, 'a');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
