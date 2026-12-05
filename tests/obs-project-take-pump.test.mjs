import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setImmediate as flush} from 'node:timers/promises';
import {createObsTakePump} from '../deploy/obs-agent/project-take-pump.mjs';

const scope={id:randomUUID(),projectId:randomUUID()};
const seal={mime:'video/mp4',sha256:'c'.repeat(64),sizeBytes:37};
const start={type:'start',...scope},stop={type:'stop',...scope};
function setup(next){
 const seen=[];
 const counts={start:0,stop:0,abort:0,upload:0,closed:0};
 let clock=0;
 const source={seal,openBody:()=>null,close:async()=>{counts.closed++;}};
 const recorder={isolated:true,ready:()=>true,start:async()=>{counts.start++;return {
  stop:async()=>{counts.stop++;return source;},
  abort:async()=>{counts.abort++;}
 };}};
 const pump=createObsTakePump({server:'https://example.test',token:'a'.repeat(43),recorder,
  now:()=>clock,request:async(url,params)=>{
   assert.equal(url.pathname,'/api/obs/agent/project-take');
   const body=JSON.parse(params.body);seen.push(body);
   const payload=next(seen.length,body);
   if(payload instanceof Error)throw payload;
   return new Response(JSON.stringify({accepted:true,next:payload}));
  },
  transfer:async o=>{counts.upload++;assert.equal(o.projectId,scope.projectId);assert.equal(o.takeId,scope.id);assert.equal(o.source,source);}
 });
 return {pump,seen,counts,advance:n=>{clock+=n;}};
}
test('uses only the exclusive process, exact project stop, one seal and one upload',async()=>{
 const x=setup(i=>({1:start,2:{...stop,projectId:randomUUID()},3:stop,4:stop})[i]||null);
 for(let i=0;i<5;i++){await x.pump.tick();await flush();}
 assert.deepEqual(x.counts,{start:1,stop:1,abort:0,upload:1,closed:1});
 assert.deepEqual(x.seen[1].report,{type:'started',...scope});
 assert.deepEqual(x.seen[3].report,{type:'sealed',...scope,seal});
 assert.equal(x.seen[4].isolatedReady,true);
 await x.pump.close();
});

test('a network interruption fails closed and never stops another take or restarts',async()=>{
 const x=setup(i=>i===1?start:i===2?new Error('gone'):stop);
 await x.pump.tick();await flush();
 x.advance(13000);
 await x.pump.tick();
 await x.pump.tick();await flush();
 assert.deepEqual(x.counts,{start:1,stop:0,abort:1,upload:0,closed:0});
 assert.deepEqual(x.seen[2].report,{type:'uncertain',...scope});
 await x.pump.close();
});

test('a generic desktop OBS controller cannot satisfy an isolated factory',()=>{
 assert.throws(()=>createObsTakePump({server:'https://example.test',token:'a'.repeat(43),recorder:{ready:()=>true,start:async()=>{}}}),/exklusiver/);
});
