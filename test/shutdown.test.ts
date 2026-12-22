import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { onInterrupt, runCleanups } from '../src/shutdown.js';

test('runCleanups runs each registered cleanup once, newest first, and skips released ones', () => {
  const order: string[] = [];
  onInterrupt(() => order.push('a'));
  const releaseB = onInterrupt(() => order.push('b'));
  onInterrupt(() => {
    order.push('c');
    throw new Error('a failing cleanup does not stop the rest');
  });
  releaseB();
  runCleanups();
  runCleanups();
  assert.deepEqual(order, ['c', 'a']);
});

test('SIGTERM runs the cleanups and exits 143', { skip: process.platform === 'win32' && 'Windows has no catchable SIGTERM between processes' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-shutdown-'));
  const marker = join(dir, 'cleaned');
  const mod = pathToFileURL(new URL('../src/shutdown.js', import.meta.url).pathname).href;
  const script = `import { onInterrupt } from ${JSON.stringify(mod)}; import { writeFileSync } from 'node:fs';
onInterrupt(() => writeFileSync(${JSON.stringify(marker)}, 'x')); console.log('ready'); setInterval(() => {}, 1000);`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve) => child.stdout.once('data', () => resolve()));
  child.kill('SIGTERM');
  const code = await new Promise<number | null>((resolve) => child.once('exit', (c) => resolve(c)));
  assert.equal(code, 143);
  assert.ok(existsSync(marker));
});
