import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import Database from 'better-sqlite3';
import {ensureObsTakeSchema,reserveObsTake,claimObsTakeStart,confirmObsTakeStart,requestObsTakeStop,
 claimObsTakeStop,fenceUncertainObsTake,sealObsTake,authorizeObsTakeBytes,confirmObsTakeImport,obsTakeState} from '../lib/obs-takes.ts';

const now=123_000;
const approve=()=>true;
const reject=()=>false;
const seal={mime:'video/mp4',sha256:'f'.repeat(64),sizeBytes:199};
const fixture=t=>{
 const db=new Database(':memory:');
 t.after(()=>db.close());
 db.exec("CREATE TABLE projects(id TEXT PRIMARY KEY);INSERT INTO projects VALUES('script-a'),('script-b'); CREATE TABLE project_recordings(id TEXT PRIMARY KEY,project_id TEXT,size INTEGER,mime TEXT);");
 ensureObsTakeSchema(db);
 return db;
};
const ownerOf=scope=>({...scope,generation:randomUUID()});
function throughStop(db){
 const take=reserveObsTake(db,'script-a',approve,now);
 const owner=ownerOf(take);
 assert.ok(claimObsTakeStart(db,owner,now));
 assert.ok(confirmObsTakeStart(db,owner,now));
 assert.ok(requestObsTakeStop(db,take,approve,now));
 assert.ok(claimObsTakeStop(db,owner,now));
 return owner;
}

test('reserves one explicitly authorized existing project; undelivered expiry may release the slot',t=>{
 const db=fixture(t);
 assert.equal(reserveObsTake(db,'missing',approve,now),null);
 assert.equal(reserveObsTake(db,'script-a',reject,now),null);
 const take=reserveObsTake(db,'script-a',approve,now);
 assert.ok(take);
 assert.equal(reserveObsTake(db,'script-b',approve,now+1),null);
 assert.equal(claimObsTakeStart(db,ownerOf(take),now+30_000),false);
 assert.equal(obsTakeState(db,take,now+30_000),'expired');
 assert.ok(reserveObsTake(db,'script-b',approve,now+30_001));
});

test('one start delivery and one stop delivery; same project and observer generation required',t=>{
 const db=fixture(t);
 const take=reserveObsTake(db,'script-a',approve,now);
 const owner=ownerOf(take);
 assert.equal(requestObsTakeStop(db,take,approve,now),false);
 assert.ok(claimObsTakeStart(db,owner,now+1));
 assert.equal(claimObsTakeStart(db,owner,now+2),false);
 const foreign={...owner,generation:randomUUID()};
 assert.equal(confirmObsTakeStart(db,foreign,now+3),false);
 assert.ok(confirmObsTakeStart(db,owner,now+3));
 assert.equal(requestObsTakeStop(db,{...take,projectId:'script-b'},approve,now+4),false);
 assert.equal(requestObsTakeStop(db,take,reject,now+4),false);
 assert.ok(requestObsTakeStop(db,take,approve,now+5));
 assert.equal(claimObsTakeStop(db,foreign,now+6),false);
 assert.ok(claimObsTakeStop(db,owner,now+6));
 assert.equal(claimObsTakeStop(db,owner,now+7),false);
});

test('spent start and stop never replay after ambiguous timeout or lost OBS continuity',t=>{
 const db=fixture(t);
 const take=reserveObsTake(db,'script-a',approve,now);
 const owner=ownerOf(take);
 assert.ok(claimObsTakeStart(db,owner,now));
 assert.equal(confirmObsTakeStart(db,owner,now+30_000),false);
 assert.equal(obsTakeState(db,take,now+30_000),'uncertain');
 assert.equal(claimObsTakeStart(db,owner,now+30_001),false);
 assert.equal(reserveObsTake(db,'script-b',approve,now+30_001),null);
 const second=fixture(t);
 const stopped=throughStop(second);
 assert.equal(fenceUncertainObsTake(second,{...stopped,generation:randomUUID()}),false);
 assert.ok(fenceUncertainObsTake(second,stopped));
 assert.equal(sealObsTake(second,stopped,seal,now+1),false);
 assert.equal(claimObsTakeStop(second,stopped,now+1),false);
 assert.equal(obsTakeState(second,stopped,now+1),'uncertain');
});

test('verified receipt is pinned to single recording ID, selected script and exact sealed bytes',t=>{
 const db=fixture(t);
 const owner=throughStop(db);
 assert.equal(sealObsTake(db,owner,{...seal,mime:'video/x-matroska'},now+1),false);
 assert.equal(sealObsTake(db,owner,{...seal,sizeBytes:2**40},now+1),false);
 assert.equal(sealObsTake(db,{...owner,generation:randomUUID()},seal,now+1),false);
 assert.ok(sealObsTake(db,owner,seal,now+1));
 assert.ok(sealObsTake(db,owner,seal,now+2));
 assert.equal(sealObsTake(db,owner,{...seal,sizeBytes:1},now+2),false);
 assert.ok(authorizeObsTakeBytes(db,owner,owner.id,seal));
 assert.equal(authorizeObsTakeBytes(db,owner,randomUUID(),seal),false);
 assert.equal(authorizeObsTakeBytes(db,{...owner,projectId:'script-b'},owner.id,seal),false);
 assert.equal(authorizeObsTakeBytes(db,owner,owner.id,{...seal,sha256:'0'.repeat(64)}),false);
 const receipt={...owner,recordingId:owner.id,sha256:seal.sha256,sizeBytes:seal.sizeBytes};
 assert.equal(confirmObsTakeImport(db,receipt,seal.mime),false);
 db.prepare('INSERT INTO project_recordings VALUES(?,?,?,?)').run(owner.id,owner.projectId,seal.sizeBytes,seal.mime);
 assert.ok(confirmObsTakeImport(db,receipt,seal.mime));
 assert.ok(confirmObsTakeImport(db,receipt,seal.mime));
 assert.equal(obsTakeState(db,owner,now+3),'imported');
 db.prepare('DELETE FROM projects WHERE id=?').run(owner.projectId);
 assert.equal(authorizeObsTakeBytes(db,owner,owner.id,seal),false);
});
