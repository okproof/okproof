import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const count = 1200;
const criteria = Array.from({ length: count }, (_, i) => `Criterion ${i + 1} ${'detail '.repeat(132).trimEnd()}`);

async function collect(stream: Readable, slow: boolean): Promise<string> {
  if (slow) {
    // Wait for the first bytes, then let the producer fill the actual OS pipe.
    // Keep the stream in readable (not flowing) mode until collection starts,
    // including when the unpatched CLI exits while the pipe is backed up.
    let unhold = () => {};
    await new Promise<void>((resolve) => {
      const ready = () => resolve();
      stream.on('readable', ready);
      unhold = () => stream.off('readable', ready);
    });
    await delay(80);
    unhold();
  }
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function run(cwd: string, args: string[], slow?: 'out' | 'err') {
  const child = spawn(process.execPath, [cli, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 });
  const [[code, signal], stdout, stderr] = await Promise.all([
    once(child, 'close') as Promise<[number | null, NodeJS.Signals | null]>,
    collect(child.stdout, slow === 'out'),
    collect(child.stderr, slow === 'err'),
  ]);
  assert.equal(signal, null, stderr.slice(0, 1000));
  return { code, stdout, stderr };
}

test('check --json retains every record under stdout backpressure, with success and findings exits', { timeout: 60_000 }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-cli-output-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, '.okproof'));
  await writeFile(join(cwd, '.okproof', '7.md'), `## #7 Pipe fixture\n${criteria.map((text) => `- [ ] ${text}`).join('\n')}\n`);
  await writeFile(join(cwd, 'issue.md'), '- [ ] Additional criterion\n');

  for (const code of [0, 1]) {
    const args = code === 1 ? ['--issue-body', 'issue.md'] : [];
    const r = await run(cwd, ['check', '--json', ...args], 'out');
    assert.equal(r.code, code, r.stderr);
    assert.equal(r.stderr, '');
    assert.ok(r.stdout.length > 1_000_000, `expected >1 MB of JSON, received ${r.stdout.length} bytes`);
    assert.ok(r.stdout.endsWith('}\n'), 'the complete JSON document ends with a newline');
    const doc = JSON.parse(r.stdout);
    assert.equal(doc.ok, code === 0);
    assert.deepEqual(doc.dirs[0].proofs[0].criteria.map((item: { text: string }) => item.text), criteria);
    if (code === 1) assert.deepEqual(doc.drift.onlyInProof, criteria);
  }
});

test('check retains stderr findings and usage and execution errors keep their exit code', { timeout: 60_000 }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-cli-errors-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, '.okproof'));
  await writeFile(join(cwd, '.okproof', '7.md'), `## #7 Pipe fixture\n${criteria.map((text) => `- [ ] ${text}`).join('\n')}\n`);
  await writeFile(join(cwd, 'issue.md'), '- [ ] Additional criterion\n');

  const findings = await run(cwd, ['check', '--issue-body', 'issue.md'], 'err');
  assert.equal(findings.code, 1);
  const prefix = '  in the proof file, missing from the issue: ';
  const reported = findings.stderr.split('\n').filter((line) => line.startsWith(prefix)).map((line) => line.slice(prefix.length));
  assert.equal(reported.length, count, `expected ${count} stderr findings, received ${reported.length}`);
  assert.deepEqual(reported, criteria);

  const usage = await run(cwd, ['check', '--json', '--unknown-flag']);
  assert.equal(usage.code, 2);
  assert.equal(usage.stdout, '');
  assert.match(usage.stderr, /Unknown option --unknown-flag/);
  const failure = await run(cwd, ['check', '--json', '--issue-body', 'not-a-file.md']);
  assert.equal(failure.code, 2);
  assert.equal(failure.stdout, '');
  assert.match(failure.stderr, /ENOENT.*not-a-file\.md/);
});
