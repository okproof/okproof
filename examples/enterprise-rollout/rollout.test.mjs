import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Agent, request } from 'node:http';
import { startControlPlane } from './service.mjs';

const tenantA = 'demo-a-operator', tenantB = 'demo-b-operator', viewer = 'demo-a-viewer';
async function fixture(t) {
  const running = await startControlPlane();
  // Explicit direct agent: never use an environment-configured global proxy for loopback.
  const agent=new Agent({keepAlive:true});
  t.after(async () => {agent.destroy();await running.close();});
  const call = (path, { token = tenantA, method = 'GET', body, key } = {}) => new Promise((resolve,reject)=>{
    const req=request(running.url+path,{method,agent,headers:{authorization:'Bearer '+token,...(body===undefined?{}:{'content-type':'application/json'}),...(key?{'idempotency-key':key}:{})},signal:AbortSignal.timeout(3000)},res=>{
      const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);
      res.on('end',()=>{try{resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))});}catch(error){reject(error);}});
    });
    req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
  });
  const path = '/tenants/alpha/flags/search';
  const update = (revision, percent, key, token = tenantA) => call(path,{method:'PUT',token,key,body:{revision,percent}});
  const kill = (revision,key) => call(path+'/kill',{method:'POST',key,body:{revision}});
  const audit = () => call(path+'/audit');
  return {call,path,update,kill,audit};
}
test('tenant boundary rejects cross-tenant reads and writes [okproof:701.tenant-boundary]', async t => {
  const {call,path,update,audit}=await fixture(t);
  assert.equal((await call(path,{token:tenantB})).status,403);
  assert.equal((await update(0,40,'cross',tenantB)).status,403);
  assert.equal((await update(0,40,'viewer',viewer)).status,403);
  assert.equal((await call(path,{token:'invalid'})).status,401);
  assert.equal((await call(path)).body.revision,0);
  assert.deepEqual((await audit()).body.events,[]);
});
test('deterministic tenant allocation expands monotonically [okproof:701.deterministic-allocation]', async t => {
  const {call,path,update}=await fixture(t);
  assert.equal((await update(0,25,'rollout25')).status,200);
  const users=Array.from({length:32},(_,i)=>'member-'+i);
  const evaluate=async()=>Promise.all(users.map(async user=>{
    const result=await call(path+'/evaluate?subject='+user); assert.equal(result.status,200);
    assert.equal(typeof result.body.enabled,'boolean'); return result.body.enabled;
  }));
  const first=await evaluate(); assert.deepEqual(await evaluate(),first);
  assert.ok(first.includes(true)&&first.includes(false));
  assert.equal((await update(1,60,'rollout60')).status,200);
  const expanded=await evaluate();
  assert.ok(first.every((enabled,index)=>!enabled||expanded[index]));
  assert.equal((await update(2,100,'rollout100')).status,200);
  assert.ok((await evaluate()).every(Boolean));
});
test('duplicate idempotency keys replay exact result without additional commits [okproof:701.idempotency]', async t => {
  const {call,path,update,audit}=await fixture(t);
  const concurrent=await Promise.all([update(0,35,'same'),update(0,35,'same')]);
  const a=concurrent[0]; assert.equal(a.status,200);
  assert.deepEqual(concurrent[1],a);
  assert.equal((await update(1,80,'new')).status,200);
  assert.deepEqual(await update(0,35,'same'),a);
  assert.equal((await update(2,90,'same')).status,409);
  assert.equal((await call(path)).body.revision,2);
  assert.equal((await call(path)).body.percent,80);
  assert.equal((await audit()).body.events.length,2);
  const independent=await call('/tenants/beta/flags/search',{method:'PUT',token:tenantB,key:'same',body:{revision:0,percent:10}});
  assert.equal(independent.status,200);
  assert.equal((await call(path)).body.percent,80);
});
test('optimistic concurrency commits exactly one competing revision [okproof:701.optimistic-revision]', async t => {
  const {call,path,update,audit}=await fixture(t);
  const competing=await Promise.all([update(0,20,'write-a'),update(0,80,'write-b')]);
  assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);
  const committed=await call(path);
  assert.equal(committed.body.revision,1);
  assert.equal(committed.body.percent,competing.find(r=>r.status===200).body.percent);
  assert.equal((await audit()).body.events.length,1);
});
if (process.env.DEMO_OMIT_EMERGENCY !== '1') test('emergency kill dominates stale and later rollout writes [okproof:701.emergency-kill]', async t => {
  const {call,path,update,kill,audit}=await fixture(t);
  assert.equal((await update(0,100,'open-all')).status,200);
  assert.equal((await call(path+'/evaluate?subject=member-1')).body.enabled,true);
  assert.equal((await kill(1,'emergency')).status,200);
  assert.equal((await update(1,80,'stale')).status,409);
  assert.equal((await update(2,100,'reopen')).status,409);
  const current=await call(path);assert.equal(current.body.revision,2);assert.equal(current.body.killed,true);
  assert.equal((await call(path+'/evaluate?subject=member-1')).body.enabled,false);
  assert.equal((await audit()).body.events.length,2);
  const race=await fixture(t);
  const outcomes=await Promise.all([race.update(0,100,'race-rollout'),race.kill(0,'race-kill')]);
  assert.equal(outcomes[1].status,200);
  assert.ok([200,409].includes(outcomes[0].status));
  const final=await race.call(race.path);
  assert.equal(final.body.killed,true);
  assert.equal((await race.call(race.path+'/evaluate?subject=member-1')).body.enabled,false);
  const history=(await race.audit()).body.events;
  assert.equal(history.at(-1).action,'kill');
  assert.equal(history.length,final.body.revision);
});
test('audit history is ordered tenant-scoped and excludes rejected writes [okproof:701.audit-history]', async t => {
  const {call,path,update,kill,audit}=await fixture(t);
  await update(0,20,'one');await update(0,80,'stale');await update(1,60,'two');await kill(2,'three');
  const events=(await audit()).body.events;
  assert.deepEqual(events.map(e=>[e.revision,e.action,e.actor,e.percent]),[[1,'rollout','alpha/operator',20],[2,'rollout','alpha/operator',60],[3,'kill','alpha/operator',0]]);
  assert.equal((await call(path+'/audit',{token:tenantB})).status,403);
  assert.deepEqual((await call('/tenants/beta/flags/search/audit',{token:tenantB})).body.events,[]);
});
