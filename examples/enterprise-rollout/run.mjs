import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { localEnvironment,nativeCounts } from './run-support.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
function option(name){const n=args.indexOf(name);return n<0?undefined:args[n+1];}
const cliArg=option('--cli'), outArg=option('--out');
if(!cliArg||!outArg||args.length!==4)throw new Error('Usage: node run.mjs --cli /path/to/okproof/dist/src/cli.js --out /path/to/output');
const cli=resolve(cliArg), output=resolve(outArg);
mkdirSync(output,{recursive:true});
const env=localEnvironment(process.env);
const {parseJUnit}=await import(pathToFileURL(join(dirname(cli),'junit.js')));
function run(command,cwd,extra={}){
  const result=spawnSync(process.execPath,command,{cwd,env:{...env,...extra},encoding:'utf8',timeout:30_000,maxBuffer:4*1024*1024});
  assert.ifError(result.error);assert.notEqual(result.status,null);return result;
}
const versionResult=run([cli,'--version'],here);assert.equal(versionResult.status,0);
const version=versionResult.stdout.trim();
const cases=[
  {name:'missing',omitted:true,runner:0,gate:1,met:5,blocked:'701.emergency-kill',verdict:'untested'},
  {name:'complete',runner:0,gate:0,met:6},
  {name:'regression',mutate:true,runner:1,gate:1,met:5,blocked:'701.emergency-kill',verdict:'failed'},
  {name:'strict',strict:true,runner:0,gate:1,met:0},
  {name:'baseline',omitted:true,baseline:true,runner:0,gate:1,met:5,blocked:'701.emergency-kill',verdict:'partial'}
];
const observations=[];
for(const scenario of cases){
  const cwd=mkdtempSync(join(tmpdir(),'enterprise-rollout-'));
  try{
    for(const file of ['service.mjs','rollout.test.mjs','.okproof'])cpSync(join(here,file),join(cwd,file),{recursive:true});
    if(scenario.mutate){
      const target=join(cwd,'service.mjs'),src=readFileSync(target,'utf8');
      const latch="if(state.killed)return reject(409,'emergency kill is latched');";
      assert.equal(src.split(latch).length,2);
      // Only the temporary copy is mutated; user source never contains a bypass option.
      writeFileSync(target,src.replace(latch,'/* deliberate regression: emergency latch removed */'));
    }
    const runnerArgs=['--test','--test-reporter=junit','rollout.test.mjs'];
    const runner=run(runnerArgs,cwd,scenario.omitted?{DEMO_OMIT_EMERGENCY:'1'}:{});
    assert.equal(runner.status,scenario.runner,runner.stdout+runner.stderr);
    const report=join(cwd,'results.xml');writeFileSync(report,runner.stdout);
    writeFileSync(join(output,scenario.name+'.junit.xml'),runner.stdout);
    writeFileSync(join(output,scenario.name+'.runner.stderr.txt'),runner.stderr);
    const runnerCounts=nativeCounts(parseJUnit(runner.stdout));
    assert.deepEqual(runnerCounts,{tests:scenario.omitted?5:6,pass:scenario.mutate?5:scenario.omitted?5:6,fail:scenario.mutate?1:0,skipped:0});
    const gateArgs=['gate','--format','junit','--results','results.xml','--json',...(scenario.strict?['--strict-assertions']:[]),...(scenario.baseline?['--baseline','6']:[])];
    const gate=run([cli,...gateArgs],cwd);
    assert.equal(gate.status,scenario.gate,gate.stdout+gate.stderr);
    writeFileSync(join(output,scenario.name+'.gate.json'),gate.stdout);
    writeFileSync(join(output,scenario.name+'.gate.stderr.txt'),gate.stderr);
    const data=JSON.parse(gate.stdout);
    const rows=data.dirs.flatMap(dir=>dir.ledgers.flatMap(ledger=>ledger.criteria));
    assert.equal(rows.length,6);assert.equal(rows.filter(row=>row.verdict==='met').length,scenario.met);
    if(scenario.blocked)assert.equal(rows.find(row=>row.id===scenario.blocked)?.verdict,scenario.verdict);
    if(scenario.strict)assert.ok(rows.every(row=>row.verdict==='unproven'));
    const textGate=run([cli,...gateArgs.filter(v=>v!=='--json')],cwd);
    assert.equal(textGate.status,scenario.gate);
    writeFileSync(join(output,scenario.name+'.gate.txt'),textGate.stdout+textGate.stderr);
    observations.push({name:scenario.name,runnerCommand:(scenario.omitted?'DEMO_OMIT_EMERGENCY=1 ':'')+'node '+runnerArgs.join(' '),runnerExit:runner.status,runnerCounts,gateCommand:'okproof '+gateArgs.filter(v=>v!=='--json').join(' '),gateExit:gate.status,criteria:rows.map(({id,verdict,level,required})=>({id,verdict,level,required})),gateOutput:textGate.stdout+textGate.stderr,evidence:scenario.name+'.junit.xml'});
  }finally{rmSync(cwd,{recursive:true,force:true});}
}
const transcript={version,nodeVersion:process.version,policy:'default compatibility; strict unknown assertions control run separately',scenarios:observations};
writeFileSync(join(output,'transcript.json'),JSON.stringify(transcript,null,2)+'\n');
for(const o of observations)console.log(o.name+': runner '+o.runnerExit+' ('+o.runnerCounts.pass+'/'+o.runnerCounts.tests+' passed), gate '+o.gateExit+' ('+o.criteria.filter(r=>r.verdict==='met').length+'/6 met)');
