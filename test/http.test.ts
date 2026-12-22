import { test } from 'node:test';
import assert from 'node:assert/strict';
import { httpTimeoutMs, resilientFetch } from '../src/http.js';
import { gitTimeoutMs } from '../src/git-util.js';

function fake(responses: Array<Response | Error>) {
  const calls: Array<{ method: string; signal: boolean }> = [];
  const impl = (async (_url: unknown, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? 'GET', signal: init.signal instanceof AbortSignal });
    const next = responses.shift()!;
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { impl, calls };
}

test('timeouts: defaults, overrides and out-of-range values', () => {
  assert.equal(httpTimeoutMs({}), 30_000);
  assert.equal(httpTimeoutMs({ OKPROOF_HTTP_TIMEOUT: '5' }), 5_000);
  assert.equal(httpTimeoutMs({ OKPROOF_HTTP_TIMEOUT: '0' }), 30_000);
  assert.equal(httpTimeoutMs({ OKPROOF_HTTP_TIMEOUT: 'abc' }), 30_000);
  assert.equal(gitTimeoutMs({}), 600_000);
  assert.equal(gitTimeoutMs({ OKPROOF_GIT_TIMEOUT: '30' }), 30_000);
  assert.equal(gitTimeoutMs({ OKPROOF_GIT_TIMEOUT: '-1' }), 600_000);
});

test('resilientFetch: every request carries a timeout signal', async () => {
  const { impl, calls } = fake([new Response('ok')]);
  await resilientFetch(impl, {})('https://api.example/x');
  assert.deepEqual(calls, [{ method: 'GET', signal: true }]);
});

test('resilientFetch: a 429, or a 403 with retry-after, is tried once more', async () => {
  for (const first of [new Response('', { status: 429 }), new Response('', { status: 403, headers: { 'retry-after': '0' } })]) {
    const { impl, calls } = fake([first, new Response('ok')]);
    const res = await resilientFetch(impl, {})('https://api.example/x', { method: 'POST' });
    assert.equal(res.status, 200);
    assert.equal(calls.length, 2);
  }
});

test('resilientFetch: a GET is retried after a 5xx, a POST is not (it may have been applied)', async () => {
  const get = fake([new Response('', { status: 502 }), new Response('ok')]);
  assert.equal((await resilientFetch(get.impl, {})('https://api.example/x')).status, 200);
  const post = fake([new Response('', { status: 502 }), new Response('ok')]);
  assert.equal((await resilientFetch(post.impl, {})('https://api.example/x', { method: 'POST' })).status, 502);
  assert.equal(post.calls.length, 1);
});

test('resilientFetch: a plain 403 is not retried, and a retry-after beyond the cap is not waited for', async () => {
  const denied = fake([new Response('', { status: 403 })]);
  assert.equal((await resilientFetch(denied.impl, {})('https://api.example/x')).status, 403);
  assert.equal(denied.calls.length, 1);
  const long = fake([new Response('', { status: 429, headers: { 'retry-after': '3600' } })]);
  assert.equal((await resilientFetch(long.impl, {})('https://api.example/x')).status, 429);
  assert.equal(long.calls.length, 1);
});
