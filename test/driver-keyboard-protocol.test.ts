import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Cdp } from '../src/driver/cdp.js';
import { Page } from '../src/driver/page.js';

test('keyboard dispatch uses a DOM key and Windows virtual code without inventing a native hardware code', async () => {
  const calls: Array<{ method: string; params: Record<string, unknown>; sessionId?: string }> = [];
  const transport = { send: async (method: string, params: Record<string, unknown>, sessionId?: string) => { calls.push({ method, params, sessionId }); return {}; } } as unknown as Cdp;
  const page = new Page(transport, 'target', 'session');
  await page.press('ArrowRight');
  assert.deepEqual(calls, [
    { method: 'Input.dispatchKeyEvent', params: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, type: 'rawKeyDown' }, sessionId: 'session' },
    { method: 'Input.dispatchKeyEvent', params: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, type: 'keyUp' }, sessionId: 'session' },
  ]);
});
