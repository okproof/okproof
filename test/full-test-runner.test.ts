import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, linkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, type TestContext } from 'node:test';
import { cleanEnv } from './helpers/clean-env.js';

const script = fileURLToPath(new URL('../../scripts/test.mjs', import.meta.url));

function fixture(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'okproof-full-run-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const source = join(cwd, 'test');
  const compiled = join(cwd, 'dist', 'test');
  mkdirSync(source, { recursive: true });
  mkdirSync(compiled, { recursive: true });
  for (const name of ['first', 'second']) {
    const code = `require('node:test')('${name} control', () => {});\n`;
    writeFileSync(join(source, name + '.test.ts'), code);
    writeFileSync(join(compiled, name + '.test.js'), code);
  }
  const invoke = (retry: boolean, ...args: string[]) => spawnSync(process.execPath, [script, ...args], {
    cwd, env: cleanEnv({ NODE_TEST_CONTEXT: undefined, OKPROOF_NO_RETRY: retry ? undefined : '1' }), encoding: 'utf8', timeout: 30000,
  });
  const run = (...args: string[]) => invoke(false, ...args);
  return { cwd, compiled, source, run, invoke };
}

test('full runner includes both matching compiled test files', t => {
  const p = fixture(t);
  const result = p.run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /first control/);
  assert.match(result.stdout, /second control/);
});

test('full runner refuses a missing compiled file before running a reduced suite', t => {
  const p = fixture(t);
  rmSync(join(p.compiled, 'second.test.js'));
  for (const args of [[], ['--coverage']]) {
    const result = p.run(...args);
    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /second\.test\.js/);
    assert.doesNotMatch(result.stdout, /first control/);
  }
});

test('full runner refuses empty or unmatched compiled test files', t => {
  const p = fixture(t);
  writeFileSync(join(p.compiled, 'second.test.js'), '');
  let result = p.run();
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /second\.test\.js/);
  rmSync(join(p.source, 'second.test.ts'));
  writeFileSync(join(p.compiled, 'second.test.js'), 'require("node:test")("stale control", () => {});');
  result = p.run();
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /second\.test\.js/);
});

test('full runner includes nested source/compiled tests and diagnoses a missing nested test', t => {
  const p = fixture(t);
  mkdirSync(join(p.source, 'sub'));
  mkdirSync(join(p.compiled, 'sub'));
  const code = 'require("node:test")("nested control", () => {});';
  writeFileSync(join(p.source, 'sub', 'third.test.ts'), code);
  writeFileSync(join(p.compiled, 'sub', 'third.test.js'), code);
  const result = p.run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /nested control/);
  rmSync(join(p.compiled, 'sub', 'third.test.js'));
  const missing = p.run();
  assert.notEqual(missing.status, 0, missing.stdout + missing.stderr);
  assert.match(missing.stdout + missing.stderr, /sub[\\/]third\.test\.js/);
});

test('inventory check preserves first-failure and retry policy without rerunning passing files', t => {
  const p = fixture(t);
  writeFileSync(join(p.compiled, 'first.test.js'), `
    const fs = require('node:fs');
    require('node:test')('first control', () => fs.appendFileSync('first-count', '1'));
  `);
  writeFileSync(join(p.compiled, 'second.test.js'), `
    const fs = require('node:fs');
    require('node:test')('second control', () => {
      if (!fs.existsSync('second-count')) { fs.writeFileSync('second-count', '1'); throw Error('neutral first failure'); }
      fs.appendFileSync('second-count', '2');
    });
  `);
  const result = p.invoke(true);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /FLAKY:.*second\.test\.js/);
  assert.equal(readFileSync(join(p.cwd, 'first-count'), 'utf8'), '1');
  assert.equal(readFileSync(join(p.cwd, 'second-count'), 'utf8'), '12');
});


test('required build receipt rejects same-name source and compiled content drift before executing tests',t=>{
  const p=fixture(t);
  mkdirSync(join(p.cwd,'src'));mkdirSync(join(p.cwd,'dist','src'));
  writeFileSync(join(p.cwd,'src','hello.ts'),'export const x=1;');
  writeFileSync(join(p.cwd,'dist','src','hello.js'),'export const x=1;');
  for(const name of ['package.json','package-lock.json','tsconfig.json'])writeFileSync(join(p.cwd,name),'{}');
  const receipt=fileURLToPath(new URL('../../scripts/test-build-receipt.mjs',import.meta.url));
  const record=()=>{const r=spawnSync(process.execPath,[receipt,'record'],{cwd:p.cwd,encoding:'utf8'});assert.equal(r.status,0,r.stderr);};
  const missing=p.run('--require-build-receipt');assert.notEqual(missing.status,0);assert.doesNotMatch(missing.stdout,/first control/);
  record();const exact=p.run('--require-build-receipt');assert.equal(exact.status,0,exact.stdout+exact.stderr);assert.match(exact.stdout,/Verified exact test build receipt/);
  for(const target of [join(p.source,'first.test.ts'),join(p.compiled,'first.test.js')]){
    const before=readFileSync(target);writeFileSync(target,Buffer.concat([before,Buffer.from('// changed same name\n')]));
    const stale=p.run('--require-build-receipt');assert.notEqual(stale.status,0);assert.match(stale.stderr,/Build receipt mismatch/);assert.doesNotMatch(stale.stdout,/first control/);
    writeFileSync(target,before);
  }
});


test('build receipt requires ordinary unlinked files for receipt, sources and emitted output', t => {
  const p = fixture(t);
  mkdirSync(join(p.cwd, 'src')); mkdirSync(join(p.cwd, 'dist', 'src'));
  const source = join(p.cwd, 'src', 'hello.ts');
  const output = join(p.cwd, 'dist', 'src', 'hello.js');
  const recorded = join(p.cwd, 'dist', '.test-build-receipt.json');
  writeFileSync(source, 'export const x=1;');
  writeFileSync(output, 'export const x=1;');
  for (const name of ['package.json', 'package-lock.json', 'tsconfig.json']) writeFileSync(join(p.cwd, name), '{}');
  const receipt = fileURLToPath(new URL('../../scripts/test-build-receipt.mjs', import.meta.url));
  const run = (mode: string) => spawnSync(process.execPath, [receipt, mode], { cwd: p.cwd, encoding: 'utf8', timeout: 30000 });
  assert.equal(run('record').status, 0); assert.equal(run('verify').status, 0);
  const alias = join(p.cwd, 'ordinary-file-alias');
  for (const target of [recorded, source, output]) {
    linkSync(target, alias);
    const result = run('verify');
    assert.equal(result.status, 1, `expected linked file rejection: ${target}`);
    assert.match(result.stderr, /regular|linked|identity/i);
    if (target !== recorded) assert.equal(run('record').status, 1);
    rmSync(alias);
    assert.equal(run('verify').status, 0);
  }
});
