const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {randomBytes,createHash}=require('node:crypto');
const {setTimeout:wait}=require('node:timers/promises');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const root=resolve(__dirname,'..');
const dataDir=mkdtempSync(join(tmpdir(),'videomaker-obs-integration-'));
const {WebSocketServer}=require('next/dist/compiled/ws');
const origin='http://127.0.0.1:3167', token=randomBytes(32).toString('hex'), automation=randomBytes(32).toString('hex'), pass=randomBytes(20).toString('hex');
const h=(s)=>createHash('sha256').update(s).digest('base64');
const auth=h(h(pass+'salt')+'challenge');
const wss=new WebSocketServer({host:'127.0.0.1',port:4466}); let scene='Intro',record=false;
wss.on('connection',w=>{
 w.send(JSON.stringify({op:0,d:{authentication:{salt:'salt',challenge:'challenge'}}}));
 w.on('message',buffer=>{
  const {op,d}=JSON.parse(buffer);
  if(op===1){assert.equal(d.authentication,auth); w.send(JSON.stringify({op:2,d:{negotiatedRpcVersion:1}}));return;}
  assert.equal(op,6);let responseData={};
  if(d.requestType==='GetSceneList') responseData={currentProgramSceneName:scene,scenes:[{sceneName:'Intro'},{sceneName:'Studio'}]};
  else if(d.requestType==='GetRecordStatus') responseData={outputActive:record};
  else if(d.requestType==='GetStreamStatus')responseData={outputActive:false};
  else if(d.requestType==='SetCurrentProgramScene')scene=d.requestData.sceneName;
  else if(d.requestType==='StartRecord')record=true;
  else if(d.requestType==='StopRecord')record=false;
  else assert.fail(d.requestType);
  w.send(JSON.stringify({op:7,d:{requestId:d.requestId,requestStatus:{result:true,code:100},responseData}}));
 });
});
const children=[];
function proc(cmd,args,env){const child=spawn(cmd,args,{cwd:root,env:{...process.env,...env},stdio:['ignore','ignore','inherit']});children.push(child);return child;}
const until=async(fn)=>{for(let i=0;i<60;i++){try{const v=await fn();if(v)return v;}catch{}await wait(300);}throw Error('integration timeout');};
const post=(path,payload,headers={})=>fetch(origin+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(payload)});
(async()=>{
 proc(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3167'],{VIDEOMAKER_PUBLIC_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString('hex'),ADMIN_PASSWORD:'test-only-password',DATA_DIR:dataDir,OBS_AGENT_TOKEN:token,OBS_AUTOMATION_TOKEN:automation,OBS_ALLOW_STREAM:'0'});
 await until(async()=> (await fetch(origin+'/api/health')).ok);
 assert.equal((await post('/api/obs/agent',{state:{connected:false}})).status,401);
 const login=await post('/api/login',{password:'test-only-password'},{origin});assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const get=async()=>await (await fetch(origin+'/api/obs',{headers:{cookie}})).json();
 const initial=await get();assert.equal(initial.enabled,true);assert.equal(initial.online,false);
 proc(process.execPath,['deploy/obs-agent/agent.mjs'],{OBS_AGENT_SERVER:origin,OBS_AGENT_TOKEN:token,OBS_AGENT_OBS_URL:'ws://127.0.0.1:4466',OBS_AGENT_OBS_PASSWORD:pass,OBS_ALLOW_STREAM:'0'});
 const first=await until(async()=>{const v=await get();return v.state?.connected&&v;});assert.equal(first.state.scene,'Intro');
 assert.equal((await post('/api/obs',{type:'record',active:true},{cookie,origin:'https://invalid.test'})).status,403);
 assert.equal((await post('/api/obs',{type:'scene',scene:'Studio'},{cookie,origin})).status,202);
 await until(async()=>{const v=await get();return v.state?.scene==='Studio'&&v.command?.outcome==='applied';});
 const header={authorization:'Bearer '+automation};
 assert.equal((await post('/api/obs/automation',{type:'stream',active:true},header)).status,400);
 assert.equal((await post('/api/obs/automation',{type:'record',active:true},header)).status,202);
 await until(async()=>{const v=await get();return v.state?.recording&&v.command?.outcome==='applied';});
 assert.equal((await post('/api/obs/automation',{type:'record',active:false},header)).status,202);
 await until(async()=>{const v=await get();return v.state?.recording===false&&v.command?.outcome==='applied';});
 console.log('E2E: Anmeldung, CSRF, Agenten-Authenticator, OBS WebSocket 5, Szene, Aufnahme Start/Stop, Stream-Sperre bestanden.');
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>{for(const child of children)child.kill();for(const sock of wss.clients)sock.terminate();wss.close();rmSync(dataDir,{recursive:true,force:true});});
