import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { Browser, Cdp, findChrome, launchChrome } from '../src/driver/index.js';

const hasWebSocket = typeof (globalThis as { WebSocket?: unknown }).WebSocket === 'function';
const skip = !findChrome() ? 'no Chrome found' : !hasWebSocket ? 'global WebSocket missing (needs Node 22)' : false;

test('the pipe transport frames messages with NUL, across chunk boundaries', async () => {
  const toChrome = new PassThrough();
  const fromChrome = new PassThrough();
  const cdp = Cdp.fromPipe(toChrome, fromChrome);
  const sent: string[] = [];
  toChrome.on('data', (d: Buffer) => sent.push(...d.toString().split('\0').filter(Boolean)));
  const reply = cdp.send<{ ok: boolean }>('Browser.getVersion');
  await new Promise((r) => setImmediate(r));
  assert.equal(JSON.parse(sent[0]!).method, 'Browser.getVersion');
  const id = JSON.parse(sent[0]!).id;
  const text = JSON.stringify({ id, result: { ok: true } });
  fromChrome.write(text.slice(0, 7));
  fromChrome.write(text.slice(7) + '\0{"method":"Ev"');
  assert.deepEqual(await reply, { ok: true });
  cdp.close();
});

test('live: Chrome is driven over --remote-debugging-pipe by default and opens no debugging port', { skip, timeout: 60000 }, async () => {
  const chrome = await launchChrome();
  try {
    assert.equal(chrome.wsEndpoint, '');
    assert.ok(chrome.pipe && chrome.cdp);
    const v = await chrome.cdp!.send<{ product: string }>('Browser.getVersion');
    assert.match(v.product, /Chrome|Edg|Headless/i);
  } finally {
    chrome.cdp?.close();
    await chrome.kill();
  }
});

test('live: Browser.launch works over the pipe, and transport: "port" still works', { skip, timeout: 90000 }, async () => {
  for (const transport of ['pipe', 'port'] as const) {
    const browser = await Browser.launch({ transport });
    try {
      const page = await browser.newPage();
      await page.goto('data:text/html,<title>t</title><p>hi</p>');
      assert.equal(await page.title(), 't');
    } finally {
      await browser.close();
    }
  }
});
