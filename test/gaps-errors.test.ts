import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage } from '../src/errors.js';

test('errorMessage reads an Error, a message-carrying object, and anything else', () => {
  assert.equal(errorMessage(new Error('boom')), 'boom');
  assert.equal(errorMessage({ message: 'plain' }), 'plain');
  assert.equal(errorMessage('text'), 'text');
  assert.equal(errorMessage(undefined), 'undefined');
  assert.equal(errorMessage(null), 'null');
});
