import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.js');

const negotiations = [
  { requested: '2024-11-05', negotiated: '2024-11-05' },
  { requested: '2025-03-26', negotiated: '2025-03-26' },
  { requested: '2025-06-18', negotiated: '2025-06-18' },
  { requested: '2026-07-28', negotiated: '2025-06-18' },
  { requested: '1999-01-01', negotiated: '2025-06-18' },
] as const;

for (const { requested, negotiated } of negotiations) {
  test(`okproof mcp over stdio: ${requested} negotiates ${negotiated} with compatible tools`, async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'okproof-stdio-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    await mkdir(join(cwd, '.okproof'));
    await writeFile(join(cwd, '.okproof', '5.md'), '## #5 Demo\n- [ ] It works\n');

    const child = spawn(process.execPath, [cli, 'mcp'], {
      cwd, env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'], timeout: 15_000,
    });
    const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const lines = output[Symbol.asyncIterator]();
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    const closed = new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    // Attach immediately so a failed spawn is not an unhandled rejection before cleanup.
    void closed.catch(() => {});
    t.after(async () => {
      output.close();
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await closed;
    });

    const send = (message: object) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
    async function reply() {
      const line = await lines.next();
      assert.equal(line.done, false, `MCP server exited without a reply; stderr: ${stderr}`);
      return JSON.parse(line.value);
    }

    send({
      id: 'initialize', method: 'initialize',
      params: {
        protocolVersion: requested,
        capabilities: { roots: { listChanged: true } },
        clientInfo: { name: 'okproof-compatibility-test', version: '1.0.0' },
      },
    });
    const initialized = await reply();
    assert.deepEqual(initialized, {
      jsonrpc: '2.0', id: 'initialize',
      result: {
        protocolVersion: negotiated,
        capabilities: { tools: {} },
        serverInfo: { name: 'okproof', version: initialized.result?.serverInfo?.version },
      },
    });
    assert.match(initialized.result.serverInfo.version, /^\d+\.\d+\.\d+/);

    // A client that supports the returned version may continue after fallback.
    send({ method: 'notifications/initialized' });
    send({ id: 2, method: 'tools/list' });
    const listed = await reply();
    const status = listed.result?.tools?.find((tool: { name: string }) => tool.name === 'okproof_status');
    assert.deepEqual(listed, { jsonrpc: '2.0', id: 2, result: { tools: listed.result?.tools } });
    assert.ok(status, 'the existing status tool remains discoverable');
    assert.equal(status.inputSchema.type, 'object');
    assert.equal(status.inputSchema.properties.issue.type, 'string');

    send({ id: 'status', method: 'tools/call', params: { name: 'okproof_status', arguments: { issue: '5' } } });
    const called = await reply();
    const text = called.result?.content?.[0]?.text;
    assert.deepEqual(called, { jsonrpc: '2.0', id: 'status', result: { content: [{ type: 'text', text }] } });
    assert.match(text, /^Not done: 0 of 1 criteria proven\./);

    child.stdin.end();
    assert.equal((await lines.next()).done, true, 'stdio sends no extra replies');
    assert.equal(await closed, 0, `MCP server stderr: ${stderr}`);
  });
}
