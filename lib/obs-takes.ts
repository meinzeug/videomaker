import {randomUUID} from 'node:crypto';
import type Database from 'better-sqlite3';
import {MAX_RECORDING_SIZE} from './recordings.ts';

const idPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const uuid=(value:unknown):value is string=>typeof value==='string'&&idPattern.test(value);
const hash=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const handoffLimit=30_000;

type Phase='reserved'|'starting'|'recording'|'stop_pending'|'stopping'|'ready'|'imported'|'expired'|'uncertain';
type Row={id:string;project_id:string;generation:string|null;phase:Phase;deadline:number|null;sha256:string|null;size:number|null;mime:string|null};
export type TakeScope={id:string;projectId:string};
export type TakeOwner=TakeScope&{generation:string};
export type TakeSeal={sha256:string;sizeBytes:number;mime:'video/mp4'|'video/webm'};
type Receipt=TakeScope&{recordingId:string;sha256:string;sizeBytes:number};

export function ensureObsTakeSchema(db:Database.Database){
 db.exec(`
 CREATE TABLE IF NOT EXISTS obs_project_takes(
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, generation TEXT, phase TEXT NOT NULL,
  deadline INTEGER, sha256 TEXT, size INTEGER, mime TEXT
 );
 CREATE UNIQUE INDEX IF NOT EXISTS obs_project_take_one_active ON obs_project_takes ((1))
  WHERE phase IN ('reserved','starting','recording','stop_pending','stopping','uncertain');
 `);
}
function row(db:Database.Database,{id,projectId}:TakeScope){
 return db.prepare('SELECT * FROM obs_project_takes WHERE id=? AND project_id=?').get(id,projectId) as Row|undefined;
}
const currentProject=(db:Database.Database,id:string)=>!!db.prepare('SELECT 1 FROM projects WHERE id=?').get(id);
function age(db:Database.Database,now:number) {
 db.prepare("UPDATE obs_project_takes SET phase='expired',deadline=NULL WHERE phase='reserved' AND deadline<=?").run(now);
 db.prepare("UPDATE obs_project_takes SET phase='uncertain',deadline=NULL WHERE phase IN ('starting','stop_pending','stopping') AND deadline<=?").run(now);
}
function transition(db:Database.Database,scope:TakeScope,from:Phase,to:Phase,now:number,opts:{owner?:string;check?:()=>boolean;deadline?:number|null}={}){
 return db.transaction(()=>{
  if(opts.check&&!opts.check())return false;
  age(db,now);
  const old=row(db,scope);
  if(!old||old.phase!==from||(opts.owner!==undefined&&old.generation!==opts.owner)||!currentProject(db,scope.projectId))return false;
  db.prepare('UPDATE obs_project_takes SET phase=?,deadline=? WHERE id=?').run(to,opts.deadline??null,scope.id);
  return true;
 }).immediate();
}

/** One isolated recorder. Persist a reservation before allowing any start. Callers must authenticate. */
export function reserveObsTake(db:Database.Database,projectId:string,approved:()=>boolean,now=Date.now()):TakeScope|null {
 return db.transaction(()=>{
  if(!approved()||!currentProject(db,projectId))return null;
  age(db,now);
  if(db.prepare("SELECT 1 FROM obs_project_takes WHERE phase IN ('reserved','starting','recording','stop_pending','stopping','uncertain')").get())return null;
  const id=randomUUID();
  db.prepare("INSERT INTO obs_project_takes(id,project_id,phase,deadline) VALUES(?,?,'reserved',?)").run(id,projectId,now+handoffLimit);
  return {id,projectId};
 }).immediate();
}

/** Delivery is spent at claim time. A lost reply never permits a duplicate StartRecord. */
export function claimObsTakeStart(db:Database.Database,owner:TakeOwner,now=Date.now()){
 if(!uuid(owner.generation))return false;
 return db.transaction(()=>{
  age(db,now);
  if(row(db,owner)?.phase!=='reserved'||!currentProject(db,owner.projectId))return false;
  db.prepare("UPDATE obs_project_takes SET phase='starting',generation=?,deadline=? WHERE id=?")
   .run(owner.generation,now+handoffLimit,owner.id);
  return true;
 }).immediate();
}
export const confirmObsTakeStart=(db:Database.Database,owner:TakeOwner,now=Date.now())=>
 transition(db,owner,'starting','recording',now,{owner:owner.generation});
export const requestObsTakeStop=(db:Database.Database,scope:TakeScope,approved:()=>boolean,now=Date.now())=>
 transition(db,scope,'recording','stop_pending',now,{check:approved,deadline:now+handoffLimit});
/** Generation must be the same continuously observed OBS session that owned start. */
export const claimObsTakeStop=(db:Database.Database,owner:TakeOwner,now=Date.now())=>
 transition(db,owner,'stop_pending','stopping',now,{owner:owner.generation,deadline:now+handoffLimit});

export function fenceUncertainObsTake(db:Database.Database,owner:TakeOwner){
 return db.prepare(`UPDATE obs_project_takes SET phase='uncertain',deadline=NULL
  WHERE id=? AND project_id=? AND generation=? AND phase IN ('starting','recording','stop_pending','stopping')`)
  .run(owner.id,owner.projectId,owner.generation).changes===1;
}

export function sealObsTake(db:Database.Database,owner:TakeOwner,seal:TakeSeal,now=Date.now()){
 if(!hash(seal.sha256)||!Number.isSafeInteger(seal.sizeBytes)||seal.sizeBytes<=0||seal.sizeBytes>MAX_RECORDING_SIZE||
 !['video/mp4','video/webm'].includes(seal.mime))return false;
 return db.transaction(()=>{
  age(db,now);
  const old=row(db,owner);
  if(!old||old.generation!==owner.generation||!currentProject(db,owner.projectId))return false;
  if(old.phase==='ready'||old.phase==='imported')return old.sha256===seal.sha256&&old.size===seal.sizeBytes&&old.mime===seal.mime;
  if(old.phase!=='stopping')return false;
  db.prepare("UPDATE obs_project_takes SET phase='ready',deadline=NULL,sha256=?,size=?,mime=? WHERE id=?")
   .run(seal.sha256,seal.sizeBytes,seal.mime,owner.id);
  return true;
 }).immediate();
}

/** Later upload entry point must check this inside its final durable write transaction as well. */
export function authorizeObsTakeBytes(db:Database.Database,scope:TakeScope,recordingId:string,seal:TakeSeal){
 const old=row(db,scope);
 return !!old&&(old.phase==='ready'||old.phase==='imported')&&currentProject(db,scope.projectId)&&
   recordingId===scope.id&&old.sha256===seal.sha256&&old.size===seal.sizeBytes&&old.mime===seal.mime;
}

/** Record only the verified receipt for these same bytes; retry does not create a new take. */
export function confirmObsTakeImport(db:Database.Database,receipt:Receipt,mime:TakeSeal['mime']){
 return db.transaction(()=>{
  if(!authorizeObsTakeBytes(db,receipt,receipt.recordingId,{sha256:receipt.sha256,sizeBytes:receipt.sizeBytes,mime}))return false;
  const item=db.prepare('SELECT 1 FROM project_recordings WHERE id=? AND project_id=? AND size=? AND mime=?').get(receipt.recordingId,receipt.projectId,receipt.sizeBytes,mime);
  if(!item)return false;
  db.prepare("UPDATE obs_project_takes SET phase='imported' WHERE id=? AND phase='ready'").run(receipt.id);
  return true;
 }).immediate();
}

export function obsTakeState(db:Database.Database,scope:TakeScope,now=Date.now()):Phase|null{
 return db.transaction(()=>{age(db,now);return row(db,scope)?.phase??null;}).immediate();
}

/** In a mixed upload path, ordinary clients cannot claim an ID reserved by OBS. */
export function isObsTakeId(db:Database.Database,id:string){
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='obs_project_takes'").get())return false;
 return !!db.prepare("SELECT 1 FROM obs_project_takes WHERE id=? AND phase<>'expired'").get(id);
}

export function obsTakeOwnerPhase(db:Database.Database,owner:TakeOwner){
 const existing=row(db,owner);
 return existing?.generation===owner.generation?existing.phase:null;
}
