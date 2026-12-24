import assert from 'node:assert/strict';
import { test } from 'node:test';

const baseSignal = (rows) => rows.reduce((sum, [amplitude, count]) => sum + amplitude * count, 0);
const adjustedSignal = (rows) => {
  const base = baseSignal(rows);
  return base < 2000 ? base + 300 : base;
};

test('calculate weighted signal [okproof:1.1]', () => {
  assert.equal(baseSignal([[250, 2], [450, 1]]), 950);
});
if (!process.env.OKPROOF_SMOKE_PARTIAL) {
  test('apply offset below the threshold [okproof:1.2]', () => {
    assert.equal(adjustedSignal([[950, 2]]), 2200);
    assert.equal(adjustedSignal([[1000, 2]]), 2000);
  });
}
