import assert from 'node:assert/strict';
import { test } from 'node:test';

const subtotal = (rows) => rows.reduce((sum, [price, count]) => sum + price * count, 0);
const total = (rows) => {
  const amount = subtotal(rows);
  return amount < 2000 ? amount + 300 : amount;
};

test('calculate basket subtotal [okproof:1.1]', () => {
  assert.equal(subtotal([[250, 2], [450, 1]]), 950);
});
if (!process.env.OKPROOF_SMOKE_PARTIAL) {
  test('add delivery below the minimum [okproof:1.2]', () => {
    assert.equal(total([[950, 2]]), 2200);
    assert.equal(total([[1000, 2]]), 2000);
  });
}
