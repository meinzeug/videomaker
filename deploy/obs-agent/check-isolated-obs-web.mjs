import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {writeFile,readFile,mkdir,access} from 'node:fs/promises';
import {createServer} from 'node:net';
import {request} from 'node:http';
import Database from 'better-sqlite3';
import {Readable} from 'node:stream';
import {uploadSealedTake} from './take-upload.mjs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const root=process.env.FIXTURE_ROOT;
let take=process.env.FIXTURE_TAKE;
assert.ok(root&&take);
const repo=fileURLToPath(new URL('../..',import.meta.url));
await access(join(repo,'.next','BUILD_ID'));
const media=await readFile(join(root,'confirmed.mp4'));
const otherMedia=await readFile(join(root,'takes',take,'neighbor.mp4'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const expectedDigest=hash(media);
assert.notEqual(expectedDigest,hash(otherMedia));
const port=await new Promise((ok,no)=>{
 const s=createServer();
 s.once('error',no);s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>ok(port));});
});
const agent=process.env.FIXTURE_AGENT_UPLOAD==='1',agentToken=randomBytes(32).toString('hex');
const base='http://127.0.0.1:'+port,password=randomBytes(18).toString('hex'),data=join(root,'web-data');
await mkdir(data,{mode:0o700});
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],
 {cwd:repo,env:{PATH:process.env.PATH,HOME:process.env.HOME,VIDEOMAKER_PUBLIC_ORIGIN:base,SESSION_SECRET:randomBytes(32).toString('hex'),ADMIN_PASSWORD:password,DATA_DIR:data,OBS_AGENT_TOKEN:agentToken,OBS_PROJECT_UPLOAD_ENABLED:agent?'1':'0',OBS_PROJECT_CAPTURE_ENABLED:agent?'1':'0'},detached:true,stdio:['ignore','inherit','inherit']});
const stopServer=()=>{
 if(server.pid)try{process.kill(-server.pid,'SIGTERM');}catch{}
};
for(const [sig,status] of [['SIGINT',130],['SIGTERM',143]])process.once(sig,()=>{
 stopServer();process.exit(status);
});
let cookie;
// A work environment may proxy global fetch; the test service is local only.
process.env.NO_PROXY=[process.env.NO_PROXY,'127.0.0.1','localhost'].filter(Boolean).join(',');
process.env.no_proxy=process.env.NO_PROXY;
const call=(path,body,headers={},ms=10500)=>fetch(base+path,{method:body===undefined?'GET':'POST',
 headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},
 body:body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body),signal:AbortSignal.timeout(ms)});
async function json(response,status){if(response.status!==status)throw Error('HTTP '+response.status+': '+await response.text());return response.json();}
try{
 let ready=false,lastError;
 const deadline=Date.now()+15000;
 while(Date.now()<deadline){
  try{const response=await call('/api/health',undefined,{},1200);ready=response.ok;lastError='HTTP '+response.status;}
  catch(e){lastError=String(e.cause||e);}
  if(ready||server.exitCode!==null)break;
  await delay(250);
 }
 assert.ok(ready,'Isolierter Videomaker nicht erreichbar: '+lastError+' (exit '+server.exitCode+')');
 const login=await call('/api/login',{password});
 assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';',1)[0];
 const create=title=>call('/api/projects',{title,script:'Synthetischer OBS-Probedreh',thumbnail:'',broll:[],sources:[]}).then(r=>json(r,201));
 const a=await create('Testskript Ziel'), b=await create('Testskript Nachbar');
 const capture=id=>'/api/projects/'+id+'/obs-take';
 const generation=crypto.randomUUID();
 const beat=(isolatedReady,report=null)=>call('/api/obs/agent/project-take',{generation,isolatedReady,report},{Authorization:'Bearer '+agentToken});
 if(agent){
  assert.equal((await call(capture(a.id),{type:'start'})).status,409);
  assert.deepEqual(await json(await beat(true),200),{accepted:true,next:null});
  const reserved=await json(await call(capture(a.id),{type:'start'}),202);
  assert.equal(reserved.phase,'reserved');
  take=reserved.id;
  const scope={id:take,projectId:a.id};
  assert.deepEqual((await json(await beat(true),200)).next,{type:'start',...scope});
  assert.equal((await json(await beat(false),200)).next,null);
  assert.equal((await call(capture(b.id),{type:'stop',id:take})).status,409);
  assert.equal((await call(capture(a.id),{type:'stop',id:take})).status,409);
  assert.equal((await json(await beat(false,{type:'started',...scope}),200)).accepted,true);
  assert.equal((await json(await call(capture(a.id),{type:'stop',id:take}),202)).phase,'stop_pending');
  assert.deepEqual((await json(await beat(false),200)).next,{type:'stop',...scope});
  assert.equal((await json(await beat(false),200)).next,null);
 }else{
  assert.deepEqual(await json(await call(capture(a.id)),200),{enabled:false});
  assert.equal((await beat(true)).status,404);
 }
 const path=id=>'/api/projects/'+id+'/recordings';
 const list=id=>call(path(id)).then(r=>json(r,200)).then(j=>j.recordings);
 const receipt={id:take,projectId:a.id,sizeBytes:media.length,sha256:expectedDigest};
 const ordinary=(id,blob=media)=>call(path(id),blob,{'Content-Type':'video/mp4','X-Recording-Id':take,'X-Content-Sha256':expectedDigest});
 const agentHeaders={'X-Videomaker-Obs-Take':'1',Authorization:'Bearer '+agentToken};
 const upload=agent?(id,blob=media,overrides={})=>fetch(base+path(id),{method:'POST',
  headers:{...agentHeaders,'Content-Type':'video/mp4','X-Recording-Id':take,'X-Content-Sha256':expectedDigest,...overrides},
  body:blob,signal:AbortSignal.timeout(10500)}):ordinary;
 if(agent){
  assert.equal((await upload(a.id)).status,403); // authenticated but not sealed
  assert.equal((await json(await beat(false,{type:'sealed',id:take,projectId:b.id,seal:{sha256:expectedDigest,sizeBytes:media.length,mime:'video/mp4'}}),200)).accepted,false);
  assert.equal((await json(await beat(false,{type:'sealed',id:take,projectId:a.id,seal:{sha256:expectedDigest,sizeBytes:media.length,mime:'video/mp4'}}),200)).accepted,true);
  assert.equal((await ordinary(a.id)).status,403);
  assert.equal((await upload(a.id,media,{Authorization:'Bearer '+'0'.repeat(64)})).status,403);
  assert.equal((await upload(a.id,media,{'X-Content-Sha256':'0'.repeat(64)})).status,403);
  assert.equal((await upload(b.id)).status,403);
 }else{
  assert.equal((await call(path(a.id),media,{...agentHeaders,'Content-Type':'video/mp4','X-Recording-Id':take,'X-Content-Sha256':expectedDigest})).status,403);
 }
 // Abort a real request after writing half a file. No artifact may be listed.
 await new Promise(resolve=>{
  const partial=request(base+path(a.id),{method:'POST',headers:{...(agent?agentHeaders:{Origin:base,Cookie:cookie}),
   'Content-Type':'video/mp4','Content-Length':media.length,'X-Recording-Id':take,'X-Content-Sha256':expectedDigest}});
  partial.once('error',()=>resolve());
  partial.write(media.subarray(0,Math.floor(media.length/2)));
  setTimeout(()=>{partial.destroy();resolve();},250);
 });
 assert.deepEqual(await list(a.id),[]);
 // A changed file must not create data.
 const wrong=Buffer.from(media);wrong[wrong.length-1]^=1;
 assert.equal((await upload(a.id,wrong)).status,422);
 assert.deepEqual(await list(a.id),[]);
 if(agent){
  const options={server:base,token:agentToken,projectId:a.id,takeId:take,
   source:{seal:{mime:'video/mp4',sizeBytes:media.length,sha256:expectedDigest},openBody:()=>Readable.from([media])}};
  assert.deepEqual(await uploadSealedTake(options),receipt);
  assert.deepEqual(await uploadSealedTake(options),receipt);
 }else{
  const first=await upload(a.id);assert.ok(first.ok);assert.deepEqual(await first.json(),receipt);
  const again=await upload(a.id);assert.ok(again.ok);assert.deepEqual(await again.json(),receipt);
 }
 assert.equal((await upload(b.id)).status,agent?403:409);
 if(agent){const db=new Database(join(data,'videomaker.sqlite'),{readonly:true});try{assert.equal(db.prepare('SELECT phase FROM obs_project_takes WHERE id=?').get(take).phase,'imported');}finally{db.close();}}
 assert.deepEqual(await list(b.id),[]);
 assert.deepEqual((await list(a.id)).map(x=>x.id),[take]);
 const recording=path(a.id)+'/'+take;
 const before=Buffer.from(await (await call(recording)).arrayBuffer());assert.equal(hash(before),expectedDigest);
 const {id:exportId}=await json(await call(recording+'/trim',{start:.15,end:.65,preset:'vertical'}),201);
 const file=Buffer.from(await (await call(path(a.id)+'/'+exportId)).arrayBuffer());
 const exported=join(root,'portrait-export.mp4');
 await writeFile(exported,file,{mode:0o600,flag:'wx'});
 const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name,codec_type,width,height','-of','json',exported],{encoding:'utf8'}));
 assert.ok(probe.streams.some(x=>x.codec_type==='video'&&x.codec_name==='h264'&&x.width===1080&&x.height===1920));
 assert.ok(probe.streams.some(x=>x.codec_type==='audio'&&x.codec_name==='aac'));
 assert.equal(hash(Buffer.from(await (await call(recording)).arrayBuffer())),expectedDigest);
 console.log((agent?'Agent, exakt versiegelter Take: ':'Browser, Agentenzugriff deaktiviert: ')+'Isolierter Videomaker: genau ein Treffer am Zielskript; Retry mit gleicher Quittung, Nachbarprojekt leer; vertikaler Schnitt 1080×1920 mit AAC exportiert.');
}finally{
 if(cookie)await call('/api/logout',{}).catch(()=>{});
 stopServer();
}
