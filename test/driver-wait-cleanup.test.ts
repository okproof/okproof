import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';
import { needsNode22 } from './verify-fixture.js';

test('driver-wait fixture processes exit when browser launch rejects', { skip: needsNode22, timeout: 30_000 }, () => {
  const browserModule = new URL('../src/driver/index.js', import.meta.url).href;
  const injection = `import { Browser } from ${JSON.stringify(browserModule)};
Browser.launch = async () => { throw Error('intentional fixture launch failure'); };`;
  const result = spawnSync(process.execPath, [
    '--import', `data:text/javascript,${encodeURIComponent(injection)}`,
    '--test', '--test-reporter=tap',
    fileURLToPath(new URL('./driver-wait.test.js', import.meta.url)),
  ], {
    env: cleanEnv({ NODE_TEST_CONTEXT: undefined, OKPROOF_CHROME: process.execPath }),
    encoding: 'utf8',
    timeout: 15_000,
  });
  assert.equal(typeof result.stdout, 'string');
  assert.equal((result.stdout.match(/^not ok \d+ - /gm) ?? []).length, 4, result.stdout + result.stderr);
  assert.match(result.stdout, /intentional fixture launch failure/);
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, 1);
});
