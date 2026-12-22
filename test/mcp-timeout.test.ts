import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { createProtocol, toolTimeoutMs } from '../src/mcp/protocol.js';
import { startMcpServer } from '../src/mcp/server.js';

test('toolTimeoutMs: default 900s, overridable, bad values ignored', () => {
  assert.equal(toolTimeoutMs({}), 900_000);
  assert.equal(toolTimeoutMs({ OKPROOF_MCP_TOOL_TIMEOUT: '2' }), 2_000);
  assert.equal(toolTimeoutMs({ OKPROOF_MCP_TOOL_TIMEOUT: '0' }), 900_000);
});

test('a tool call that never returns is answered with an error, and no other tool runs beside it', async () => {
  const saved = process.env.OKPROOF_MCP_TOOL_TIMEOUT;
  process.env.OKPROOF_MCP_TOOL_TIMEOUT = '1';
  try {
    const out: any[] = [];
    const tools = [
      { name: 'hang', description: '', inputSchema: { type: 'object' }, handler: () => new Promise<string>(() => {}) },
      { name: 'ok', description: '', inputSchema: { type: 'object' }, handler: async () => 'fine' },
    ];
    const p = createProtocol({ write: (l) => void out.push(JSON.parse(l)), tools });
    await p.handleLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'hang', arguments: {} } }));
    await p.handleLine(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'ok', arguments: {} } }));
    assert.equal(out[0].id, 1);
    assert.equal(out[0].error.code, -32001);
    assert.match(out[0].error.message, /did not finish within 1s/);
    assert.equal(out[1].error.code, -32002, 'the stuck call may still be writing');
    assert.match(out[1].error.message, /hang timed out and is still running/);
  } finally {
    if (saved === undefined) delete process.env.OKPROOF_MCP_TOOL_TIMEOUT;
    else process.env.OKPROOF_MCP_TOOL_TIMEOUT = saved;
  }
});

test('the server stops when its output closes', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const done = startMcpServer(input, output, { log: () => {} });
  output.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
  await done;
});
