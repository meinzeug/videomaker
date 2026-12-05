/** Uses an explicitly temporary, loopback-only Videomaker with synthetic OBS. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request} from 'node:http';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createLocalSyntheticTakePump} from './synthetic-obs-recorder.mjs';
import {uploadSealedTake} from './take-upload.mjs';

const url=new URL(process.env.FIXTURE_LOCAL_BASE);
assert.equal(url.hostname,'127.0.0.1');
assert.equal(url.protocol,'http:');
const token=process.env.FIXTURE_AGENT_TOKEN,password=process.env.FIXTURE_ADMIN_PASSWORD;
assert.match(token||'',/^[A-Za-z0-9_-]{43,128}$/);
assert.match(password||'',/^[a-f0-9]{36}$/);
const base=url.origin,root=await mkdtemp(join(tmpdir(),'vm-real-take-flow-'));
let cookie,steps=0,uploaded,interval;
const hash=b=>createHash('sha256').update(b).digest('hex');
const call=(path,payload)=>fetch(base+path,{method:payload===undefined?'GET':'POST',
 headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(payload===undefined?{}:{'Content-Type':'application/json'})},
 body:payload===undefined?undefined:JSON.stringify(payload),signal:AbortSignal.timeout(6000)});
async function json(response,status){
 if(response.status!==status)throw Error('HTTP '+response.status+': '+await response.text());
 return response.json();
}
async function waitFor(fn,ms=20000){
 const deadline=Date.now()+ms;while(Date.now()<deadline){const v=await fn();if(v)return v;await delay(200);}
 throw Error('Zeitlimit im isolierten Ablauf.');
}
const pump=createLocalSyntheticTakePump({server:base,token,workspace:root,
 async transfer(options){
  steps++;
  if(steps===1){
   const {id,projectId}= {id:options.takeId,projectId:options.projectId};
   const {sizeBytes,sha256,mime}=options.source.seal;
   const body=await options.source.openBody();
   await new Promise((resolve,reject)=>{
    const notComplete=request(base+'/api/projects/'+projectId+'/recordings',{method:'POST',headers:{
     Authorization:'Bearer '+token,'X-Videomaker-Obs-Take':'1','X-Recording-Id':id,'X-Content-Sha256':sha256,
     'Content-Type':mime,'Content-Length':sizeBytes
    }});
    notComplete.once('error',resolve);
    body.once('error',reject);
    body.once('data',chunk=>{
     notComplete.write(chunk.subarray(0,Math.max(1,Math.floor(chunk.length/2))));
     body.destroy();
     setTimeout(()=>{notComplete.destroy();resolve();},250);
    });
   });
   throw Error('Synthetische Unterbrechung.');
  }
  uploaded=await uploadSealedTake(options);
  return uploaded;
 }
});
try{
 const login=await call('/api/login',{password});
 assert.equal(login.status,200);
 cookie=login.headers.get('set-cookie').split(';',1)[0];
 const create=title=>call('/api/projects',{title,script:'Synthetische Probe.',thumbnail:'',broll:[],sources:[]}).then(x=>json(x,201));
 const a=await create('Isolierter Ziel-Take'),b=await create('Unbeteiligtes Skript');
 const control=id=>'/api/projects/'+id+'/obs-take';
 const records=id=>'/api/projects/'+id+'/recordings';
 interval=setInterval(()=>{void pump.tick();},300);
 const state=()=>call(control(a.id)).then(x=>json(x,200));
 await waitFor(async()=> (await state()).isolatedReady);
 const take=await json(await call(control(a.id),{type:'start'}),202);
 await waitFor(async()=> (await state()).take?.phase==='recording',28000);
 await delay(1200);
 assert.equal((await call(control(b.id),{type:'stop',id:take.id})).status,409);
 await json(await call(control(a.id),{type:'stop',id:take.id}),202);
 await waitFor(async()=> (await state()).take?.phase==='imported',26000);
 await waitFor(()=>uploaded,5000);
 assert.equal(steps,2);
 assert.equal(uploaded.id,take.id);
 const list=id=>call(records(id)).then(x=>json(x,200)).then(x=>x.recordings);
 assert.deepEqual((await list(a.id)).map(x=>x.id),[take.id]);
 assert.deepEqual(await list(b.id),[]);
 const original=Buffer.from(await (await call(records(a.id)+'/'+take.id)).arrayBuffer());
 assert.equal(hash(original),uploaded.sha256);
 const {id}=await json(await call(records(a.id)+'/'+take.id+'/trim',{start:.2,end:.8,preset:'vertical'}),201);
 const result=await call(records(a.id)+'/'+id);assert.equal(result.status,200);
 const out=join(root,'vertical.mp4');
 await writeFile(out,Buffer.from(await result.arrayBuffer()),{flag:'wx',mode:0o600});
 const {streams}=JSON.parse(execFileSync('/usr/bin/ffprobe',['-v','error','-show_entries','stream=codec_name,codec_type,width,height','-of','json',out],{encoding:'utf8'}));
 assert.ok(streams.some(x=>x.codec_type==='video'&&x.codec_name==='h264'&&x.width===1080&&x.height===1920));
 assert.ok(streams.some(x=>x.codec_type==='audio'&&x.codec_name==='aac'));
 assert.equal(hash(Buffer.from(await (await call(records(a.id)+'/'+take.id)).arrayBuffer())),uploaded.sha256);
 console.log('Echtes isoliertes OBS → richtiges Skript → abgebrochener Upload und genau eine Quittung → 1080×1920 MP4 mit AAC.');
}finally{
 clearInterval(interval);
 await pump.close();
 if(cookie)await call('/api/logout',{}).catch(()=>{});
 await rm(root,{force:true,recursive:true});
}
