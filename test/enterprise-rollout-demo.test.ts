import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('enterprise control plane evidence blocks omitted, regressed, strict and incomplete requirements', { timeout:120_000 }, t => {
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const out=mkdtempSync(join(tmpdir(),'okproof-rollout-demo-'));
  t.after(()=>rmSync(out,{recursive:true,force:true}));
  const hostileProxy='http://127.0.0.1:1';
  const marker='neutral-ci-marker.invalid';
  const hostileCi={GITLAB_CI:'true',CI_SERVER_HOST:marker,CI_PROJECT_ID:'7001',CI_PIPELINE_ID:'7002',CI_JOB_ID:'7003',CI_COMMIT_SHA:'a'.repeat(40),TF_BUILD:'true',SYSTEM_COLLECTIONID:'11111111-1111-4111-8111-111111111111',BUILD_REPOSITORY_ID:'neutral-ci-marker',CIRCLECI:'true',CIRCLE_PROJECT_ID:'22222222-2222-4222-8222-222222222222',BITBUCKET_PIPELINE_UUID:'33333333-3333-4333-8333-333333333333',GH_TOKEN:marker,NODE_PATH:marker,gitlab_ci:'true',circle_pipeline_id:marker,build_repository_id:marker,system_jobid:marker,bitbucket_repo_uuid:marker};
  const runEnv={...process.env,...hostileCi,NODE_USE_ENV_PROXY:'1',HTTP_PROXY:hostileProxy,HTTPS_PROXY:hostileProxy,ALL_PROXY:hostileProxy,NO_PROXY:'',http_proxy:hostileProxy,https_proxy:hostileProxy,all_proxy:hostileProxy,no_proxy:''};
  const parentProxy=process.env.HTTP_PROXY;
  const result=spawnSync(process.execPath,[join(root,'examples','enterprise-rollout','run.mjs'),'--cli',join(root,'dist','src','cli.js'),'--out',out],{cwd:root,env:runEnv,encoding:'utf8',timeout:110_000,maxBuffer:4*1024*1024});
  assert.ifError(result.error);
  assert.equal(result.status,0,result.stdout+result.stderr);
  assert.equal(process.env.HTTP_PROXY,parentProxy);
  for(const name of ['missing','complete','regression','strict','baseline']){
    const saved=readFileSync(join(out,name+'.gate.json'),'utf8');
    assert.ok(!Object.hasOwn(JSON.parse(saved),'ciIdentity'),'local demo gate unexpectedly inherited CI identity');
    assert.ok(!saved.includes('neutral-ci-marker'),'local demo gate exposed a CI marker');
  }
  const transcript=JSON.parse(readFileSync(join(out,'transcript.json'),'utf8')) as {
    scenarios: {name:string;runnerExit:number;gateExit:number;runnerCounts:{tests:number;pass:number;fail:number;skipped:number};criteria: {id:string;verdict:string}[]}[];
  };
  assert.deepEqual(transcript.scenarios.map(x=>[x.name,x.runnerExit,x.gateExit,x.runnerCounts.pass,x.criteria.filter(c=>c.verdict==='met').length]),[
    ['missing',0,1,5,5],['complete',0,0,6,6],['regression',1,1,5,5],['strict',0,1,6,0],['baseline',0,1,5,5],
  ]);
  assert.equal(transcript.scenarios[0]!.criteria.find(c=>c.id==='701.emergency-kill')?.verdict,'untested');
  assert.equal(transcript.scenarios[2]!.criteria.find(c=>c.id==='701.emergency-kill')?.verdict,'failed');
  assert.equal(transcript.scenarios[4]!.criteria.find(c=>c.id==='701.emergency-kill')?.verdict,'partial');
  const reportProbe=spawnSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {pathToFileURL} from 'node:url';
    const [helper,cliDir,out]=process.argv.slice(1);
    const {nativeCounts,localEnvironment}=await import(pathToFileURL(helper));
    const neutral={PATH:'keep',GITLAB_CI:'true',ci_server_host:'marker',TF_BUILD:'true',System_JobId:'marker',Build_Repository_Id:'marker',CIRCLECI:'true',circle_sha1:'marker',Bitbucket_Repo_UUID:'marker',GH_TOKEN:'marker',node_path:'marker'};
    assert.deepEqual(localEnvironment(neutral),{PATH:'keep'});
    assert.equal(neutral.GH_TOKEN,'marker');
    const {parseJUnit}=await import(pathToFileURL(cliDir+'/junit.js'));
    for (const [name,expected] of [['complete',{tests:6,pass:6,fail:0,skipped:0}],['regression',{tests:6,pass:5,fail:1,skipped:0}]]) {
      const actual=readFileSync(out+'/'+name+'.junit.xml','utf8');
      const noFooter=actual.replace(/<!--[^]*?-->/g,'');
      assert.ok(!noFooter.includes('<!--'));
      assert.deepEqual(nativeCounts(parseJUnit(actual)),expected);
      assert.deepEqual(nativeCounts(parseJUnit(noFooter)),expected);
    }
  `,join(root,'examples','enterprise-rollout','run-support.mjs'),join(root,'dist','src'),out],{cwd:root,encoding:'utf8',timeout:15_000});
  assert.ifError(reportProbe.error);
  assert.equal(reportProbe.status,0,reportProbe.stdout+reportProbe.stderr);
});
