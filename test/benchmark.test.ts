import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/benchmark.mjs', import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 120_000 });

test('benchmark reports measured work, input sizes and environment [okproof:133.1] [okproof:133.2] [okproof:133.3]', (t) => {
  const measured = spawnSync(process.execPath, [script, '--profile', 'small', '--samples', '1'], {
    encoding: 'utf8', timeout: 120_000, env: { ...process.env, NODE_OPTIONS: '--trace-warnings' },
  });
  assert.equal(measured.status, 0, measured.stderr);
  assert.doesNotMatch(measured.stdout, /--trace-warnings/, 'raw environment options are not exported');
  const baseline = JSON.parse(measured.stdout);
  assert.equal(baseline.schemaVersion, 1);
  assert.equal(baseline.validationContract, 'semantic-v1');
  assert.equal(baseline.measurementContract, 'fresh-sample-pre-validation-v1');
  assert.equal(baseline.environment.node, process.version);
  assert.equal(baseline.samples, 1);
  assert.match(baseline.build.revision, /^[a-f0-9]{40,64}$/);
  assert.match(baseline.fixtures.small.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(baseline.fixtures.small.counts, { criteria: 12, outcomes: 120, mappingEntries: 120, sourceFiles: 6, sourceTests: 60 });
  assert.deepEqual(Object.keys(baseline.fixtures.small.bytes), ['proof', 'junit', 'ctrf', 'mapping', 'lint']);
  assert.ok(Object.values(baseline.fixtures.small.bytes).every((bytes) => Number.isInteger(bytes) && Number(bytes) > 0));
  assert.deepEqual(baseline.measurements.map((entry: { workload: string }) => entry.workload), ['proof', 'junit', 'ctrf', 'mapping', 'lint']);
  for (const row of baseline.measurements) {
    assert.equal(row.profile, 'small');
    assert.equal(row.sampleMs.length, 1);
    assert.ok(Number.isFinite(row.medianMs) && row.medianMs >= 0);
    assert.ok(Number.isInteger(row.peakRssKiB) && row.peakRssKiB > 0);
  }

  const directory = mkdtempSync(join(tmpdir(), 'okproof-bench-compare-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const basePath = join(directory, 'base.json');
  const candidatePath = join(directory, 'candidate.json');
  writeFileSync(basePath, JSON.stringify(baseline));
  const candidate = structuredClone(baseline);
  const baseRow = baseline.measurements[0];
  const row = candidate.measurements[0];
  row.medianMs = baseRow.medianMs * 2 + 10;
  row.sampleMs = [row.medianMs];
  row.peakRssKiB = baseRow.peakRssKiB * 2 + 32 * 1024;
  writeFileSync(candidatePath, JSON.stringify(candidate));

  const comparison = run('--compare', basePath, candidatePath);
  assert.equal(comparison.status, 0, comparison.stderr);
  const compared = JSON.parse(comparison.stdout);
  assert.equal(compared.validationContract,'semantic-v1');
  assert.equal(compared.measurementContract,'fresh-sample-pre-validation-v1');
  assert.deepEqual(compared.regressions.map((r: { workload: string; metric: string }) => [r.workload, r.metric]), [
    ['proof', 'medianMs'], ['proof', 'peakRssKiB'],
  ]);
  const unchanged = run('--compare', basePath, basePath);
  assert.equal(unchanged.status, 0, unchanged.stderr);
  assert.deepEqual(JSON.parse(unchanged.stdout).regressions, []);

  const legacy = structuredClone(baseline);
  delete legacy.validationContract;
  writeFileSync(candidatePath, JSON.stringify(legacy));
  const mixedContract = run('--compare', basePath, candidatePath);
  assert.equal(mixedContract.status, 2, mixedContract.stderr);
  assert.match(mixedContract.stderr, /validation contracts differ/i);
  assert.equal(mixedContract.stdout, '');
  const legacySelf = run('--compare', candidatePath, candidatePath);
  assert.equal(legacySelf.status, 0, legacySelf.stderr);
  assert.equal(JSON.parse(legacySelf.stdout).validationContract,'counts-only');

  const oldMeasurement = structuredClone(baseline);
  delete oldMeasurement.measurementContract;
  writeFileSync(candidatePath,JSON.stringify(oldMeasurement));
  const mixedMeasurement=run('--compare',basePath,candidatePath);
  assert.equal(mixedMeasurement.status,2,mixedMeasurement.stderr);
  assert.match(mixedMeasurement.stderr,/measurement contracts differ/i);
  const historical=run('--compare',candidatePath,candidatePath);
  assert.equal(historical.status,0,historical.stderr);
  assert.equal(JSON.parse(historical.stdout).measurementContract,'process-hwm-including-validation');

  const mismatched = structuredClone(candidate);
  mismatched.fixtures.small.sha256 = '0'.repeat(64);
  writeFileSync(candidatePath, JSON.stringify(mismatched));
  const refused = run('--compare', basePath, candidatePath);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /fixture/i);
  assert.equal(refused.stdout, '');

  const invalidMeasurement = structuredClone(candidate);
  invalidMeasurement.measurements[0].sampleMs = [];
  writeFileSync(candidatePath, JSON.stringify(invalidMeasurement));
  const invalid = run('--compare', basePath, candidatePath);
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /invalid measurement/i);

  candidate.environment.node = 'v0.0.0';
  writeFileSync(candidatePath, JSON.stringify(candidate));
  const wrongEnvironment = run('--compare', basePath, candidatePath);
  assert.notEqual(wrongEnvironment.status, 0);
  assert.match(wrongEnvironment.stderr, /environment/i);
});

test('benchmark rejects invalid selector and sample counts', () => {
  for (const args of [['--profile', 'unknown'], ['--samples', '0'], ['--samples', '2.5'], ['--mystery']]) {
    const result = run(...args);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /profile|samples|option/);
    assert.equal(result.stdout, '');
  }
});

test('paired benchmark associates balanced runs by side, not by position', async () => {
  const moduleUrl = new URL('../../scripts/benchmark-paired.mjs', import.meta.url).href;
  const { collectPairs } = await import(moduleUrl);
  const calls: string[] = [];
  const rows = collectPairs(16, (side: string) => {
    calls.push(side);
    return calls.length;
  });
  assert.equal(calls.join(''), 'ABBA'.repeat(8));
  assert.deepEqual(rows.slice(0, 4), [
    { order: 'AB', baseline: 1, candidate: 2 },
    { order: 'BA', baseline: 4, candidate: 3 },
    { order: 'AB', baseline: 5, candidate: 6 },
    { order: 'BA', baseline: 8, candidate: 7 },
  ]);
  for (const n of [0, 14, 17, 26, NaN]) {
    assert.throws(() => collectPairs(n, () => assert.fail('invalid count still triggered work')), /even/i);
  }
});

test('paired benchmark reports the bound, order effects, and inconclusive mixed observations', async () => {
  const moduleUrl = new URL('../../scripts/benchmark-paired.mjs', import.meta.url).href;
  const { summarizePairs } = await import(moduleUrl);
  const sample = (elapsedMs: number, peakRssKiB = 50_000) => ({ elapsedMs, peakRssKiB });
  const rows = (before: number, ab: number, ba = ab) => Array.from({ length: 16 }, (_, i) => ({
    order: i % 2 ? 'BA' : 'AB',
    baseline: sample(before),
    candidate: sample(i % 2 ? ba : ab),
  }));
  const compare = (pairs: ReturnType<typeof rows>, percent = 50) =>
    summarizePairs(pairs, percent, { elapsedMs: 5, peakRssKiB: 16_384 });

  assert.equal(compare(rows(10, 15)).elapsedMs.classification, 'stable-regression');
  assert.equal(compare(rows(10, 5)).elapsedMs.classification, 'stable-improvement');
  assert.equal(compare(rows(1, 4)).elapsedMs.classification, 'no-material-effect');
  assert.equal(compare(rows(20, 26)).elapsedMs.classification, 'no-material-effect');
  assert.equal(compare(rows(20, 26), 25).elapsedMs.classification, 'stable-regression');
  assert.equal(compare(rows(0, 0)).elapsedMs.classification, 'no-material-effect');
  const mixed = compare(rows(10, 16, 10));
  assert.equal(mixed.elapsedMs.classification, 'inconclusive');
  assert.equal(mixed.elapsedMs.medianScore, 0.6);
  assert.deepEqual(mixed.elapsedMs.observedRange, { min: 0, max: 1.2 });
  assert.deepEqual(mixed.elapsedMs.orderRanges, { AB: { min: 1.2, max: 1.2 }, BA: { min: 0, max: 0 } });
  assert.equal(mixed.peakRssKiB.classification, 'no-material-effect');
  assert.throws(() => compare(rows(1, Infinity)), /invalid paired measurement/i);
  assert.throws(() => compare(rows(1, 1).slice(1)), /balanced/i);
  const duplicateOrder = rows(1, 1);
  duplicateOrder[1].order = 'AB';
  assert.throws(() => compare(duplicateOrder), /balanced/i);
  const invalidRss = rows(1, 1);
  invalidRss[0].candidate.peakRssKiB = 0;
  assert.throws(() => compare(invalidRss), /invalid paired measurement/i);
});

test('paired benchmark rejects invalid options without measuring or changing legacy compare', () => {
  for (const args of [
    ['--paired', '.'],
    ['--paired', '.', '.', '--pairs', '15'],
    ['--paired', '.', '.', '--effect-percent', '101'],
    ['--paired', '.', '.', '--profile', 'all'],
    ['--paired', '.', '.', '--pairs', '16', '--pairs', '18'],
    ['--paired', '.', '.', '--samples', '1'],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /paired|pairs|effect-percent/i);
    assert.equal(result.stdout, '');
  }
});


test('paired benchmark refuses incompatible compiler, config, build script and dependency identities', async () => {
  const moduleUrl = new URL('../../scripts/benchmark-paired.mjs', import.meta.url).href;
  const { assertMatchingBuildConfig } = await import(moduleUrl);
  const config = {
    tsconfigSha256: 'a'.repeat(64),
    buildScriptSha256: 'b'.repeat(64),
    lockPackagesSha256: 'c'.repeat(64),
    typescript: 'Version 7.1.2',
  };
  assert.doesNotThrow(() => assertMatchingBuildConfig(config, structuredClone(config)));
  for (const key of Object.keys(config)) {
    assert.throws(() => assertMatchingBuildConfig(config, { ...config, [key]: 'different' }), /configurations differ/);
  }
});

test('worker refuses count-preserving incorrect benchmark results', t => {
  const dir = mkdtempSync(join(tmpdir(), 'okproof-bench-contract-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const checkout = join(dir, 'candidate');
  const src = join(checkout, 'dist', 'src');
  mkdirSync(src, { recursive: true });
  writeFileSync(join(checkout, 'package.json'), '{"type":"module"}');
  // This is a deliberately incorrect stand-in for the measured operation, not a
  // report parser fixture. All 120 result identities are present but status is wrong.
  writeFileSync(join(src, 'results-merge.js'), `
    export async function loadResults() {
      return {outcomes: Array.from({length: 120}, (_, i) => ({
        title: 'renders frame ' + i + ' [okproof:133.' + (i % 12 + 1) + ']',
        status: 'passed', assertions: 2, classname: 'frames', suite: 'frames'
      }))};
    }
  `);
  const result = run('--worker', checkout, dir, 'small', 'junit', '1');
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /junit.*status/i);
  assert.equal(result.stdout, '');
});


test('benchmark validates count-preserving identity and assertion mutations for every workload', t => {
  const dir=mkdtempSync(join(tmpdir(),'okproof-bench-mutations-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const checkout=join(dir,'candidate'), src=join(checkout,'dist','src');
  mkdirSync(src,{recursive:true});mkdirSync(join(dir,'.okproof'));
  writeFileSync(join(dir,'.okproof','133.md'),'neutral');
  writeFileSync(join(checkout,'package.json'),'{"type":"module"}');
  const common=`const id=i=>'133.'+(i%12+1); const name=i=>'renders frame '+i; const title=i=>name(i)+' [okproof:'+id(i)+']';`;
  const modules=[
    ['proof','proof.js',`export function parseProof(){ const criteria=Array.from({length:12},(_,i)=>({id:id(i),index:i+1,text:'Render the frame grid for scenario '+(i+1)})); MUTATION; return {issue:'133',title:'Report rendering',criteria}; }`,`criteria[0].text='different scenario'`],
    ['junit','results-merge.js',`export async function loadResults(){const outcomes=Array.from({length:120},(_,i)=>({title:title(i),status:i%23===0?'failed':i%17===0?'skipped':'passed',assertions:2})); MUTATION; return {outcomes}; }`,`outcomes[1].assertions=0`],
    ['ctrf','results-merge.js',`export async function loadResults(){const outcomes=Array.from({length:120},(_,i)=>({title:title(i),status:i%23===0?'failed':i%17===0?'skipped':i%13===0?'flaky':'passed',assertions:2})); MUTATION; return {outcomes}; }`,`outcomes[13].status='passed'`],
    ['mapping','mapping.js',`export async function readMapping(){return null}; export function applyMapping(rows){const outcomes=rows.map((r,i)=>({...r,title:title(i)})); MUTATION; return {outcomes,lines:[]}; }`,`outcomes[0].title=title(1)`],
    ['lint','lint.js',`export async function lintTests(){const asserting=Array.from({length:60},(_,i)=>{const f=Math.floor(i/10);return {file:'test/frames-'+f+(f%2===0?'.test.ts':'_test.py'),name:f%2===0?name(i):'test_renders_frame_'+i,ids:[id(i)]};}); MUTATION; return {asserting,filesScanned:6,weak:[],dangling:[]}; }`,`asserting[0].ids=[id(1)]`],
  ] as const;
  for(const [workload,file,template,mutation] of modules){
    const path=join(src,file);
    writeFileSync(path,common+template.replace('MUTATION',''));
    const positive=run('--worker',checkout,dir,'small',workload,'1');assert.equal(positive.status,0,workload+': '+positive.stderr);
    assert.equal(JSON.parse(positive.stdout).workload,workload);
    writeFileSync(path,common+template.replace('MUTATION',mutation));
    const negative=run('--worker',checkout,dir,'small',workload,'1');assert.notEqual(negative.status,0,workload);
    assert.match(negative.stderr,new RegExp(workload+': unexpected row identity'));assert.equal(negative.stdout,'');
  }
});


test('multiple benchmark samples use fresh worker processes and still validate both results', t => {
  const dir=mkdtempSync(join(tmpdir(),'okproof-bench-sample-process-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const checkout=join(dir,'candidate'), src=join(checkout,'dist','src'), calls=join(dir,'calls.txt');
  mkdirSync(src,{recursive:true});writeFileSync(join(checkout,'package.json'),'{"type":"module"}');
  const stub=(badCall=0)=>writeFileSync(join(src,'results-merge.js'),`
    import {appendFileSync} from 'node:fs';
    let invocation=0;
    export async function loadResults(){
      invocation++;
      appendFileSync(${JSON.stringify(calls)},String(process.pid)+'\\n');
      return {outcomes:Array.from({length:120},(_,i)=>({title:'renders frame '+i+' [okproof:133.'+(i%12+1)+']',status:i%23===0?'failed':i%17===0?'skipped':'passed',assertions:invocation===${badCall}&&i===0?0:2}))};
    }
  `);
  for (const badCall of [1,2]) {
    stub(badCall);
    const wrong=run('--worker',checkout,dir,'small','junit','3');
    assert.notEqual(wrong.status,0);assert.equal(wrong.stdout,'');assert.match(wrong.stderr,/junit: unexpected row identity/);
  }
  writeFileSync(calls,'');stub();
  const out=run('--worker',checkout,dir,'small','junit','3');assert.equal(out.status,0,out.stderr);
  const measured=JSON.parse(out.stdout);assert.equal(measured.sampleMs.length,3);
  const ids=readFileSync(calls,'utf8').trim().split('\n');assert.equal(ids.length,6);
  const unique=[...new Set(ids)];assert.equal(unique.length,3);assert.ok(unique.every(id=>ids.filter(x=>x===id).length===2));
});
