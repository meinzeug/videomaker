import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {randomUUID} from 'node:crypto';
import {beatObsProjectRecorder,ensureObsTakeControlSchema,parseObsTakeBeat,startObsProjectTake,stopObsProjectTake,viewObsProjectTake} from '../lib/obs-take-control.ts';
import {authorizeObsTakeBytes} from '../lib/obs-takes.ts';

const a=randomUUID(),b=randomUUID(),generation=randomUUID(),other=randomUUID(),approve=()=>true;
const seal={mime:'video/mp4',sha256:'c'.repeat(64),sizeBytes:37};
function database(t){
 const db=new Database(':memory:');
 t.after(()=>db.close());
 db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY)');
 for(const id of [a,b])db.prepare('INSERT INTO projects VALUES(?)').run(id);
 ensureObsTakeControlSchema(db);return db;
}
const status=(isolatedReady=true,report=null,g=generation)=>({generation:g,isolatedReady,report});
test('accepts exactly one fresh exclusive recorder and never repeats start or stop',t=>{
 const d=database(t);
 assert.equal(startObsProjectTake(d,a,approve,10),null);
 assert.deepEqual(beatObsProjectRecorder(d,status(false),20),{accepted:true,next:null});
 assert.equal(startObsProjectTake(d,a,approve,25),null);
 beatObsProjectRecorder(d,status(),30);
 assert.equal(startObsProjectTake(d,a,()=>false,31),null);
 const take=startObsProjectTake(d,a,approve,32);
 assert.equal(startObsProjectTake(d,b,approve,33),null);
 assert.equal(beatObsProjectRecorder(d,status(true,null,other),34).accepted,false);
 assert.deepEqual(beatObsProjectRecorder(d,status(),35).next,{type:'start',...take});
 assert.equal(beatObsProjectRecorder(d,status(),36).next,null);
 assert.equal(stopObsProjectTake(d,{...take,projectId:b},approve,37),null);
 assert.equal(stopObsProjectTake(d,take,approve,37),null);
 const ack={type:'started',...take};
 assert.equal(beatObsProjectRecorder(d,status(false,ack),38).accepted,true);
 assert.equal(beatObsProjectRecorder(d,status(false,ack),39).accepted,true);
 assert.equal(stopObsProjectTake(d,take,approve,40),'stop_pending');
 assert.deepEqual(beatObsProjectRecorder(d,status(false,ack),41).next,{type:'stop',...take});
 assert.equal(beatObsProjectRecorder(d,status(false),42).next,null);
 assert.equal(beatObsProjectRecorder(d,status(false,{type:'sealed',...take,seal}),43).accepted,true);
 assert.equal(viewObsProjectTake(d,a,44).take.phase,'ready');
 assert.ok(authorizeObsTakeBytes(d,take,take.id,seal));
 assert.equal(authorizeObsTakeBytes(d,{...take,projectId:b},take.id,seal),false);
});
test('an unclaimed pending start can be cancelled, and a lost generation fences an executed start',t=>{
 const d=database(t);
 beatObsProjectRecorder(d,status(),10);
 const pending=startObsProjectTake(d,a,approve,11);
 assert.equal(stopObsProjectTake(d,pending,approve,12),'expired');
 assert.equal(beatObsProjectRecorder(d,status(),13).next,null);
 const next=startObsProjectTake(d,b,approve,14);
 assert.equal(beatObsProjectRecorder(d,status(),15).next.id,next.id);
 assert.equal(beatObsProjectRecorder(d,status(true,null,other),15016).next,null);
 assert.equal(viewObsProjectTake(d,b,15017).take.phase,'uncertain');
 assert.equal(beatObsProjectRecorder(d,status(true,{type:'sealed',...next,seal},other),15018).accepted,false);
 assert.equal(startObsProjectTake(d,a,approve,15019),null);
});
test('strict beat grammar excludes arbitrary paths and rejects a malformed take seal',()=>{
 assert.equal(parseObsTakeBeat({generation:'bad',isolatedReady:true}),null);
 assert.equal(parseObsTakeBeat({generation,isolatedReady:true,report:{type:'sealed',id:randomUUID(),projectId:a,seal:{...seal,sha256:'bad'}}}),null);
 const value=parseObsTakeBeat({generation,isolatedReady:false,report:{type:'sealed',id:randomUUID(),projectId:a,seal,path:'/tmp/private'}});
 assert.equal(value.report.path,undefined);
 assert.deepEqual(value.report.seal,seal);
});
