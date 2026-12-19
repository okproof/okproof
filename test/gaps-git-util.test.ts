import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertSafeRef, gitAsync, gitTry, isSafeRef, toPosix } from '../src/git-util.js';
import { assertSafeBase, isSafeRev } from '../src/verify-findings.js';

test('one ref check for every caller', () => {
  for (const bad of ['', '-x', '--output=f', 'a\nb', 'a\0b', 'a\rb']) {
    assert.equal(isSafeRef(bad), false);
    assert.equal(isSafeRev(bad), false);
    assert.throws(() => assertSafeRef(bad), /Invalid base ref/);
    assert.throws(() => assertSafeBase(bad), /Invalid base ref/);
  }
  assert.equal(isSafeRef('origin/main'), true);
});

test('toPosix and the sync and async git helpers agree', async () => {
  const bs = String.fromCharCode(92);
  assert.equal(toPosix(['a', 'b', 'c'].join(bs)), 'a/b/c');
  const a = gitTry('.', ['rev-parse', '--git-dir']);
  const b = await gitAsync('.', ['rev-parse', '--git-dir']);
  assert.deepEqual(a, b);
  assert.equal((await gitAsync('.', ['rev-parse', '--verify', '--quiet', 'no-such-ref-xyz'])).ok, false);
  assert.equal((await gitAsync('D:/definitely/not/a/dir', ['status'])).ok, false);
});
