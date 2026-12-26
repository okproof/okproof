// Fictional, in-memory control-plane reference fixture. Not production auth/storage.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

const actors = new Map([
  ['demo-a-operator',{tenant:'alpha',write:true,id:'alpha/operator'}],
  ['demo-a-viewer',{tenant:'alpha',write:false,id:'alpha/viewer'}],
  ['demo-b-operator',{tenant:'beta',write:true,id:'beta/operator'}],
]);
const keyPattern=/^[a-zA-Z0-9_-]{1,64}$/;
const integer=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const MAX_BODY=4096;
async function jsonBody(request) {
  if (request.headers['content-type']!=='application/json') throw new Error('expected JSON');
  let bytes=0;const chunks=[];
  for await (const chunk of request) {
    bytes+=chunk.length;if(bytes>MAX_BODY) throw new Error('body too large');chunks.push(chunk);
  }
  const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!value || typeof value!=='object'||Array.isArray(value))throw new Error('invalid JSON body');
  return value;
}
function bucket(tenant, flag, subject) {
  return createHash('sha256').update(JSON.stringify([tenant,flag,subject])).digest().readUInt32BE(0)%100;
}
function newFlag(){return {revision:0,percent:0,killed:false,events:[],requests:new Map()};}
export async function startControlPlane() {
  const flags=new Map([['alpha',newFlag()],['beta',newFlag()]]);
  const server=createServer(async (req,res)=>{
    const send=(status,body)=>{if(!res.destroyed){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));}};
    const reject=(status,reason)=>send(status,{error:reason});
    try{
      const raw=req.headers.authorization??'';
      const token=raw.startsWith('Bearer ')?raw.slice(7):'';
      const actor=actors.get(token);
      if(!actor)return reject(401,'authentication required');
      const url=new URL(req.url??'/', 'http://localhost');
      const match=/^\/tenants\/([a-z]+)\/flags\/search(?:\/(evaluate|kill|audit))?$/.exec(url.pathname);
      if(!match)return reject(404,'not found');
      const [,tenant,operation]=match;
      if(actor.tenant!==tenant)return reject(403,'tenant boundary');
      const state=flags.get(tenant);
      if(!state)return reject(404,'not found');
      const view=()=>({revision:state.revision,percent:state.percent,killed:state.killed});
      if(req.method==='GET'){
        if(operation==='audit')return send(200,{events:state.events});
        if(operation==='evaluate'){
          const subject=url.searchParams.get('subject');
          if(!subject||!keyPattern.test(subject))return reject(400,'invalid subject');
          return send(200,{revision:state.revision,enabled:!state.killed && bucket(tenant,'search',subject)<state.percent});
        }
        if(!operation)return send(200,view());
        return reject(405,'method not allowed');
      }
      const action=req.method==='PUT'&&!operation?'rollout':req.method==='POST'&&operation==='kill'?'kill':null;
      if(!action)return reject(405,'method not allowed');
      if(!actor.write)return reject(403,'operator required');
      const idempotencyKey=req.headers['idempotency-key'];
      if(typeof idempotencyKey!=='string'||!keyPattern.test(idempotencyKey))return reject(400,'invalid idempotency key');
      let body;
      try{body=await jsonBody(req);}catch{return reject(400,'invalid request');}
      const fields=Object.keys(body).sort().join(',');
      if(!integer(body.revision,0,Number.MAX_SAFE_INTEGER) || (action==='rollout'?(fields!=='percent,revision'||!integer(body.percent,0,100)):fields!=='revision'))return reject(400,'invalid mutation');
      // No await after validation: within this process the compare-and-commit is atomic.
      const fingerprint=JSON.stringify([actor.id,action,body.revision,body.percent??null]);
      const prior=state.requests.get(idempotencyKey);
      if(prior)return prior.fingerprint===fingerprint?send(200,prior.result):reject(409,'idempotency conflict');
      if(state.killed)return reject(409,'emergency kill is latched');
      // An emergency may overtake a competing rollout that has just committed.
      // Ordinary writes require exact revision; an emergency rejects only a future revision.
      if(action==='rollout'?body.revision!==state.revision:body.revision>state.revision)return reject(409,'revision conflict');
      if(state.revision>=10000)return reject(409,'demo revision capacity reached');
      state.revision++;
      state.percent=action==='kill'?0:body.percent;
      state.killed=action==='kill';
      const result=view();
      state.events.push({revision:state.revision,action,actor:actor.id,percent:state.percent});
      state.requests.set(idempotencyKey,{fingerprint,result});
      return send(200,result);
    }catch{return reject(400,'invalid request');}
  });
  server.requestTimeout=5000;server.headersTimeout=5000;server.keepAliveTimeout=1000;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const address=server.address();
  return {url:'http://127.0.0.1:'+address.port,close:()=>new Promise((resolve,reject)=>{server.close(error=>error?reject(error):resolve());server.closeAllConnections();})};
}
