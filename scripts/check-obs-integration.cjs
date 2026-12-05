const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {randomBytes,randomUUID,createHash}=require('node:crypto');
const {setTimeout:wait}=require('node:timers/promises');
const {mkdirSync,mkdtempSync,rmSync,writeFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const root=resolve(__dirname,'..');
const dataDir=mkdtempSync(join(tmpdir(),'videomaker-obs-integration-'));
const {WebSocketServer}=require('next/dist/compiled/ws');
const origin='http://127.0.0.1:3167', token=randomBytes(32).toString('hex'), automation=randomBytes(32).toString('hex'), pass=randomBytes(20).toString('hex');
const h=(s)=>createHash('sha256').update(s).digest('base64');
const auth=h(h(pass+'salt')+'challenge');
const wss=new WebSocketServer({host:'127.0.0.1',port:4466}); let scene='Intro',record=false,stream=false,streamStarts=0;
const collection='Videomaker Studio · Hochformat';
const scenes=['Intro','Studio'].map(sceneName=>({sceneName,sceneUuid:randomUUID()}));
const inputs=[];
const agentHome=join(dataDir,'agent-home');
mkdirSync(join(agentHome,'.config','videomaker-obs'),{recursive:true,mode:0o700});
writeFileSync(join(agentHome,'.config','videomaker-obs','layout-ownership.json'),JSON.stringify([collection]));
wss.on('connection',w=>{
 w.send(JSON.stringify({op:0,d:{authentication:{salt:'salt',challenge:'challenge'}}}));
 w.on('message',buffer=>{
  const {op,d}=JSON.parse(buffer);
  if(op===1){assert.equal(d.authentication,auth); w.send(JSON.stringify({op:2,d:{negotiatedRpcVersion:1}}));return;}
  assert.equal(op,6);let responseData={};
  if(d.requestType==='GetSceneList') responseData={currentProgramSceneName:scene,scenes};
  else if(d.requestType==='GetVirtualCamStatus')responseData={outputActive:false};
  else if(d.requestType==='GetInputKindList')responseData={inputKinds:['text_ft2_source_v2']};
  else if(d.requestType==='GetInputList')responseData={inputs};
  else if(d.requestType==='GetGroupList')responseData={groups:[]};
  else if(d.requestType==='GetVideoSettings')responseData={baseWidth:1080,baseHeight:1920};
  else if(d.requestType==='CreateScene'){
   const created={sceneName:d.requestData.sceneName,sceneUuid:randomUUID()};
   scenes.push(created);responseData={sceneUuid:created.sceneUuid};
  }else if(d.requestType==='CreateInput'){
   const v={...d.requestData,inputUuid:randomUUID(),sceneItemId:inputs.length+1};
   inputs.push(v);responseData={inputUuid:v.inputUuid,sceneItemId:v.sceneItemId};
  }else if(d.requestType==='GetSceneItemList')responseData={sceneItems:inputs.filter(x=>x.sceneUuid===d.requestData.sceneUuid).map(x=>({sourceUuid:x.inputUuid,sceneItemId:x.sceneItemId}))};
  else if(d.requestType==='SetSceneItemTransform'){}
  else if(d.requestType==='GetInputSettings'){
   const v=inputs.find(x=>x.inputUuid===d.requestData.inputUuid);
   responseData={inputKind:v.inputKind,inputSettings:v.inputSettings};
  }else if(d.requestType==='SetInputSettings'){
   const v=inputs.find(x=>x.inputUuid===d.requestData.inputUuid);
   Object.assign(v.inputSettings,d.requestData.inputSettings);
  }else if(d.requestType==='GetRecordStatus') responseData={outputActive:record};
  else if(d.requestType==='GetStreamStatus')responseData={outputActive:stream};
  else if(d.requestType==='GetCurrentProgramScene')responseData={currentProgramSceneName:scene};
  else if(d.requestType==='GetSceneCollectionList')responseData={currentSceneCollectionName:collection};
  else if(d.requestType==='StartStream'){streamStarts++;stream=true;}
  else if(d.requestType==='StopStream')stream=false;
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
 proc(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3167'],{VIDEOMAKER_PUBLIC_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString('hex'),ADMIN_PASSWORD:'test-only-password',DATA_DIR:dataDir,OBS_AGENT_TOKEN:token,OBS_AUTOMATION_TOKEN:automation,OBS_ALLOW_STREAM:'1'});
 await until(async()=> (await fetch(origin+'/api/health')).ok);
 assert.equal((await post('/api/obs/agent',{state:{connected:false}})).status,401);
 const login=await post('/api/login',{password:'test-only-password'},{origin});assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const get=async()=>await (await fetch(origin+'/api/obs',{headers:{cookie}})).json();
 const initial=await get();assert.equal(initial.enabled,true);assert.equal(initial.online,false);
 proc(process.execPath,['deploy/obs-agent/agent.mjs'],{OBS_AGENT_SERVER:origin,OBS_AGENT_TOKEN:token,OBS_AGENT_OBS_URL:'ws://127.0.0.1:4466',OBS_AGENT_OBS_PASSWORD:pass,OBS_ALLOW_STREAM:'1',OBS_SCENE_EDITOR:'1',HOME:agentHome});
 const first=await until(async()=>{const v=await get();return v.state?.connected&&v;});assert.equal(first.state.scene,'Intro');
 assert.equal((await post('/api/obs',{type:'record',active:true},{cookie,origin:'https://invalid.test'})).status,403);
 assert.equal((await post('/api/obs',{type:'scene',scene:'Studio'},{cookie,origin})).status,202);
 await until(async()=>{const v=await get();return v.state?.scene==='Studio'&&v.command?.outcome==='applied';});
 const header={authorization:'Bearer '+automation};
 const create={type:'sceneEdit',action:'createScene',collection,name:'Interview'};
 assert.equal((await post('/api/obs/automation',create,header)).status,400);
 assert.equal((await post('/api/obs',create,{cookie,origin})).status,202);
 const owned=await until(async()=>{const v=await get();return v.state?.sceneEditor?.scenes?.find(x=>x.name==='Interview');});
 assert.equal(scene,'Studio'); // Creation never selects the new scene.
 const overlay={type:'sceneEdit',action:'setText',collection,sceneId:owned.id,name:'Bauchbinde',text:'Renate im Gespräch'};
 assert.equal((await post('/api/obs',overlay,{cookie,origin})).status,202);
 await until(async()=>{const v=await get();return v.state?.sceneEditor?.scenes?.[0]?.overlays.includes('Bauchbinde')&&v.command?.outcome==='applied';});
 assert.equal(inputs[0].inputSettings.text,overlay.text);
 assert.equal((await post('/api/obs',{...overlay,text:'Neuer Text'},{cookie,origin})).status,202);
 await until(async()=>inputs[0].inputSettings.text==='Neuer Text');
 await until(async()=> (await get()).command?.outcome==='applied');
 assert.equal(inputs.length,1);
 const reviewed={type:'stream',active:true,confirmLive:true,scene:'Studio',collection};
 assert.equal((await post('/api/obs/automation',reviewed,header)).status,400);
 assert.equal((await post('/api/obs',{type:'stream',active:true},{cookie,origin})).status,400);
 assert.equal((await post('/api/obs',{...reviewed,scene:'Intro'},{cookie,origin})).status,409);
 assert.equal(streamStarts,0);
 assert.equal((await post('/api/obs',reviewed,{cookie,origin})).status,202);
 await until(async()=>{const v=await get();return v.state?.streaming===true&&v.command?.outcome==='applied';});
 assert.equal(streamStarts,1);
 assert.equal((await post('/api/obs',{type:'stream',active:false},{cookie,origin})).status,202);
 await until(async()=>{const v=await get();return v.state?.streaming===false&&v.command?.outcome==='applied';});
 assert.equal((await post('/api/obs/automation',{type:'record',active:true},header)).status,202);
 await until(async()=>{const v=await get();return v.state?.recording&&v.command?.outcome==='applied';});
 assert.equal((await post('/api/obs/automation',{type:'record',active:false},header)).status,202);
 await until(async()=>{const v=await get();return v.state?.recording===false&&v.command?.outcome==='applied';});
 console.log('E2E: Anmeldung, CSRF, Agenten-Authenticator, OBS WebSocket 5, Szene, eigene Szene und Text-Overlay anlegen/bearbeiten, Aufnahme Start/Stop, bestätigter Start/Stopp nur im angemeldeten Dashboard bestanden (simuliertes OBS).');
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>{for(const child of children)child.kill();for(const sock of wss.clients)sock.terminate();wss.close();rmSync(dataDir,{recursive:true,force:true});});
