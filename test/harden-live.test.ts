import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '../src/driver/index.js';
import { replay } from '../src/verify/replay.js';
import { hardenReproNodeTest } from '../src/harden-node-test.js';
import { judgeReplay, liveReplayRefusal, type ReplayDriver } from '../src/harden-replay.js';
import { runHardenCommand } from '../src/harden.js';
import { claimedCriteria } from '../src/proof.js';
import type { ReproFile } from '../src/verify/types.js';
import { skip, startApp } from './verify-fixture.js';

/** A page with no browser behind it; the text it shows is the only thing the scripted "app" varies. */
class ScriptedPage {
  constructor(private readonly shown: string) {}
  async goto(): Promise<void> {}
  async reload(): Promise<void> {}
  async back(): Promise<boolean> { return false; }
  async setViewport(): Promise<void> {}
  async setOffline(): Promise<void> {}
  async snapshot(): Promise<{ text: string; refs: Map<string, number> }> { return { text: '- heading "Billing"', refs: new Map() }; }
  async click(): Promise<void> {}
  async type(): Promise<void> {}
  async press(): Promise<void> {}
  async evaluate<T>(expression: string): Promise<T> {
    if (expression.includes('innerText')) return this.shown as T;
    if (expression.includes('readyState')) return 'complete' as T;
    if (expression.includes('scrollWidth')) return { scrollWidth: 800, innerWidth: 800 } as T;
    if (expression.includes('querySelectorAll')) return [] as T;
    return this.shown as T;
  }
  async screenshot(): Promise<Buffer> { return Buffer.from('png'); }
  async url(): Promise<string> { return 'http://app.test/billing'; }
  async title(): Promise<string> { return 'Billing'; }
  problems(): { console: string[]; network: string[] } { return { console: [], network: [] }; }
  async close(): Promise<void> {}
}

const repro: ReproFile = {
  version: 1,
  criterionId: '7.1',
  baseUrl: 'http://app.test',
  actions: [
    { type: 'goto', url: 'http://app.test/billing' },
    { type: 'assertText', text: 'Pro plan', present: true },
    { type: 'assertUrl', includes: '/billing' },
  ],
  violations: [{ title: 'Pro plan is missing', expected: 'x', actual: 'y', assertIndex: 1 }],
  detectors: [],
};

const scripted = (shown: string): Page => new ScriptedPage(shown) as unknown as Page;

/** The scripted driver: replays the repro's real actions through the real replay() on a scripted page. */
const driverFor = (shown: string): ReplayDriver => async (r, o) => replay(r.actions, scripted(shown), { baseUrl: o.baseUrl });

async function inTemp<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-hlive-'));
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    return await fn(dir);
  } finally {
    process.chdir(cwd);
  }
}

const quiet = async <T>(fn: () => Promise<T>): Promise<T> => {
  const log = console.log;
  const err = console.error;
  console.log = () => undefined;
  console.error = () => undefined;
  try {
    return await fn();
  } finally {
    console.log = log;
    console.error = err;
  }
};

test('judgeReplay reports a failing assertion as reproduced and a passing one as fixed', async () => {
  const bug = judgeReplay(repro, await replay(repro.actions, scripted('Free plan'), { baseUrl: 'http://app.test' }));
  assert.equal(bug.reproduced, true);
  assert.match(bug.lines[0]!, /still failing/);
  const fixed = judgeReplay(repro, await replay(repro.actions, scripted('Pro plan'), { baseUrl: 'http://app.test' }));
  assert.equal(fixed.reproduced, false);
  assert.match(fixed.lines[0]!, /no longer failing/);
});

test('harden --replay writes the test when the scripted replay shows the bug is fixed', async () => {
  await inTemp(async (dir) => {
    await writeFile('repro.json', JSON.stringify(repro));
    const code = await quiet(() => runHardenCommand(['repro.json', '--replay', '--out', 'out.spec.ts'], { driver: driverFor('Pro plan') }));
    assert.equal(code, 0);
    const text = await readFile(join(dir, 'out.spec.ts'), 'utf8');
    assert.deepEqual(claimedCriteria(text), ['7.1']);
  });
});

test('harden --replay refuses, and writes nothing, while the bug still reproduces', async () => {
  await inTemp(async () => {
    await writeFile('repro.json', JSON.stringify(repro));
    const code = await quiet(() => runHardenCommand(['repro.json', '--replay', '--out', 'out.spec.ts'], { driver: driverFor('Free plan') }));
    assert.equal(code, 2);
    await assert.rejects(access('out.spec.ts'));
  });
});

test('harden --replay refuses an incomplete replay and a refused origin', async () => {
  const aborted: ReplayDriver = async () => ({ steps: [], findings: [], assertionFailed: new Map(), abortedAt: 1, abortReason: 'No button' });
  const refused: ReplayDriver = async () => ({ steps: [], findings: [], assertionFailed: new Map(), abortedAt: 0, refusedOrigin: true });
  assert.match((await liveReplayRefusal(repro, { driver: aborted }))!, /did not complete/);
  assert.match((await liveReplayRefusal(repro, { driver: refused }))!, /leave the app origin/);
  assert.equal(await liveReplayRefusal(repro, { driver: driverFor('Pro plan') }), undefined);
});

test('a loopback base URL taken from the repro file is refused; --url may name one', async () => {
  const local = { ...repro, baseUrl: 'http://localhost:3000', actions: [{ type: 'goto' as const, url: 'http://localhost:3000/billing' }, ...repro.actions.slice(1)] };
  await assert.rejects(liveReplayRefusal(local, { driver: driverFor('Pro plan') }));
  assert.equal(await liveReplayRefusal(local, { url: 'http://localhost:3000', driver: driverFor('Pro plan') }), undefined);
});

test('harden option errors: both confirm modes, a bad runner, --url without --replay', async () => {
  await quiet(async () => {
    assert.equal(await runHardenCommand(['r.json', '--replay', '--replays', 'x.json']), 2);
    assert.equal(await runHardenCommand(['r.json', '--runner', 'cypress']), 2);
    assert.equal(await runHardenCommand(['r.json', '--url', 'http://x.test']), 2);
  });
});

test('the node-test runner writes a plain node:test file that passes against a fixed app and fails against the bug', async () => {
  const node: ReproFile = {
    ...repro,
    actions: [
      { type: 'goto', url: 'http://app.test/billing?x=1' },
      { type: 'assertText', text: 'Pro plan', present: true },
      { type: 'assertText', text: 'Error 500', present: false },
      { type: 'assertUrl', includes: '/billing' },
    ],
  };
  const gen = hardenReproNodeTest(node);
  assert.equal(gen.assertions, 3);
  assert.deepEqual(claimedCriteria(gen.source), ['7.1']);
  assert.equal(gen.source, hardenReproNodeTest(node).source);

  await inTemp(async (dir) => {
    await writeFile('repro.json', JSON.stringify(node));
    const code = await quiet(() => runHardenCommand(['repro.json', '--runner', 'node-test', '--replay', '--url', 'http://app.test'], { driver: driverFor('Pro plan') }));
    assert.equal(code, 0);
    const file = join(dir, 'tests', 'okproof', '7.1.hardened.test.mjs');
    assert.equal(await readFile(file, 'utf8'), gen.source);

    let page = 'Pro plan';
    const server = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<html><body>${page}</body></html>`);
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const exec = (): Promise<number | null> =>
      new Promise((resolve) => spawn(process.execPath, ['--test', file], { env: { ...process.env, NODE_TEST_CONTEXT: undefined, OKPROOF_BASE_URL: base }, stdio: 'ignore' }).on('close', resolve));
    try {
      assert.equal(await exec(), 0, 'passes while the app is fixed');
      page = 'Error 500';
      assert.notEqual(await exec(), 0, 'fails when the bug is back');
    } finally {
      server.close();
    }
  });
});

test('the node-test runner refuses browser steps and a repro with no assertion', () => {
  assert.throws(() => hardenReproNodeTest({ ...repro, actions: [{ type: 'goto', url: '/' }, { type: 'click', role: 'button', name: 'Go', nth: 0 }, { type: 'assertUrl', includes: '/' }] }), /no browser/);
  assert.throws(() => hardenReproNodeTest({ ...repro, actions: [{ type: 'goto', url: '/' }] }), /would prove nothing/);
  assert.throws(() => hardenReproNodeTest({ ...repro, actions: [{ type: 'assertUrl', includes: '/' }] }), /does not start with a goto/);
});

test('harden --replay with the real Chrome driver against a local app', { skip, timeout: 90000 }, async () => {
  const app = await startApp({ persist: true });
  try {
    const mk = (text: string): ReproFile => ({
      ...repro,
      baseUrl: app.url,
      actions: [{ type: 'goto', url: app.url + '/' }, { type: 'assertText', text, present: true }],
      violations: [{ title: 'text missing', expected: 'x', actual: 'y', assertIndex: 1 }],
    });
    await inTemp(async (dir) => {
      await writeFile('fixed.json', JSON.stringify(mk('Notes')));
      await writeFile('broken.json', JSON.stringify(mk('text that is not on the page')));
      assert.equal(await quiet(() => runHardenCommand(['fixed.json', '--replay', '--url', app.url, '--out', 'ok.spec.ts'])), 0);
      assert.match(await readFile(join(dir, 'ok.spec.ts'), 'utf8'), /\[okproof:7\.1\]/);
      assert.equal(await quiet(() => runHardenCommand(['broken.json', '--replay', '--url', app.url, '--out', 'no.spec.ts'])), 2);
      await assert.rejects(access('no.spec.ts'));
    });
  } finally {
    await app.close();
  }
});
