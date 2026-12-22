import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProtocol } from '../src/mcp/protocol.js';

test('tools/list marks every tool read-only or not, and only the readers as read-only', async () => {
  const out: any[] = [];
  const p = createProtocol({ write: (l) => void out.push(JSON.parse(l)) });
  await p.handleLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
  const tools = out[0].result.tools as Array<{ name: string; annotations?: { readOnlyHint?: boolean } }>;
  for (const t of tools) assert.equal(typeof t.annotations?.readOnlyHint, 'boolean', `${t.name} has no readOnlyHint`);
  const readOnly = tools.filter((t) => t.annotations!.readOnlyHint).map((t) => t.name).sort();
  assert.deepEqual(readOnly, ['okproof_criteria', 'okproof_explain', 'okproof_lint', 'okproof_status', 'okproof_suggest']);
});
