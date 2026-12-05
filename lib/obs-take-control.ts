import type Database from 'better-sqlite3';
import {claimObsTakeStart,claimObsTakeStop,confirmObsTakeStart,ensureObsTakeSchema,fenceUncertainObsTake,
 obsTakeOwnerPhase,obsTakeState,requestObsTakeStop,reserveObsTake,sealObsTake,type TakeOwner,type TakeScope,type TakeSeal} from './obs-takes.ts';

const id=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const uuid=(value:unknown):value is string=>typeof value==='string'&&id.test(value);
const own=(x:unknown)=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
const heartbeatWindow=15_000;
type Report=TakeScope&({type:'started'|'uncertain'}|{type:'sealed';seal:TakeSeal});
type Beat={generation:string;isolatedReady:boolean;report:Report|null};
type Recorder={generation:string;fresh_at:number;ready:number};
type Job=TakeScope&{phase:string};

export const obsProjectCaptureEnabled=()=>process.env.OBS_PROJECT_CAPTURE_ENABLED==='1'&&process.env.OBS_PROJECT_UPLOAD_ENABLED==='1';
export function ensureObsTakeControlSchema(db:Database.Database){
 ensureObsTakeSchema(db);
 db.exec('CREATE TABLE IF NOT EXISTS obs_project_recorder (id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT NOT NULL,fresh_at INTEGER NOT NULL,ready INTEGER NOT NULL)');
}
export function parseObsTakeBeat(raw:unknown):Beat|null{
 const v=own(raw);if(!v||!uuid(v.generation)||typeof v.isolatedReady!=='boolean')return null;
 let report:Report|null=null;
 if(v.report!=null){
  const r=own(v.report);
  if(!r||!uuid(r.id)||!uuid(r.projectId))return null;
  if(r.type==='started'||r.type==='uncertain')report={id:r.id,projectId:r.projectId,type:r.type};
  else if(r.type==='sealed'){
   const s=own(r.seal);
   if(!s||typeof s.sha256!=='string'||!/^[a-f0-9]{64}$/.test(s.sha256)||
    typeof s.sizeBytes!=='number'||!Number.isSafeInteger(s.sizeBytes)||s.sizeBytes<=0||
    (s.mime!=='video/mp4'&&s.mime!=='video/webm'))return null;
   report={id:r.id,projectId:r.projectId,type:'sealed',seal:{mime:s.mime,sha256:s.sha256,sizeBytes:s.sizeBytes}};
  }else return null;
 }
 return {generation:v.generation,isolatedReady:v.isolatedReady,report};
}
export function parseObsTakeUserCommand(raw:unknown):{type:'start'}|{type:'stop';id:string}|null{
 const v=own(raw);
 if(v?.type==='start')return {type:'start'};
 if(v?.type==='stop'&&uuid(v.id))return {type:'stop',id:v.id};
 return null;
}
function recorder(db:Database.Database,now:number){
 const r=db.prepare('SELECT generation,fresh_at,ready FROM obs_project_recorder WHERE id=1').get() as Recorder|undefined;
 return r&&r.fresh_at>now-heartbeatWindow?r:null;
}
export function viewObsProjectTake(db:Database.Database,projectId:string,now=Date.now()){
 const take=db.prepare('SELECT id,project_id AS projectId,phase FROM obs_project_takes WHERE project_id=? ORDER BY rowid DESC LIMIT 1').get(projectId) as Job|undefined;
 return {online:!!recorder(db,now),isolatedReady:recorder(db,now)?.ready===1,
  take:take?{id:take.id,phase:obsTakeState(db,take,now)}:null};
}
export function startObsProjectTake(db:Database.Database,projectId:string,approved:()=>boolean,now=Date.now()){
 return reserveObsTake(db,projectId,()=>approved()&&recorder(db,now)?.ready===1,now);
}
export function stopObsProjectTake(db:Database.Database,scope:TakeScope,approved:()=>boolean,now=Date.now()){
 return db.transaction(()=>{
  if(!approved())return null;
  const phase=obsTakeState(db,scope,now);
  if(phase==='reserved'){
   // An unclaimed start and cancellation serialize on the same writer. Never queue a late start.
   db.prepare("UPDATE obs_project_takes SET phase='expired',deadline=NULL WHERE id=? AND project_id=? AND phase='reserved'").run(scope.id,scope.projectId);
   return 'expired' as const;
  }
  if(requestObsTakeStop(db,scope,()=>!!recorder(db,now),now))return 'stop_pending' as const;
  return null;
 }).immediate();
}
/** The active generation owns a recorder process, not the general OBS desktop. */
export function beatObsProjectRecorder(db:Database.Database,beat:Beat,now=Date.now()){
 return db.transaction(()=>{
  const prev=recorder(db,now);
  if(prev&&prev.generation!==beat.generation)return {accepted:false,next:null};
  // A new or reconnected generation cannot acquire ownership of an older take.
  const lingering=db.prepare("SELECT id,project_id AS projectId,generation FROM obs_project_takes WHERE phase IN ('starting','recording','stop_pending','stopping') AND generation IS NOT NULL").get() as TakeOwner|undefined;
  if(lingering&&(!prev||lingering.generation!==beat.generation))fenceUncertainObsTake(db,lingering);
  db.prepare('INSERT INTO obs_project_recorder VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET generation=excluded.generation,fresh_at=excluded.fresh_at,ready=excluded.ready').run(beat.generation,now,beat.isolatedReady?1:0);
  let accepted=true;
  const r=beat.report;
  if(r){
   const owner={id:r.id,projectId:r.projectId,generation:beat.generation};
   if(r.type==='started')accepted=confirmObsTakeStart(db,owner,now)||['recording','stop_pending','stopping','ready','imported'].includes(obsTakeOwnerPhase(db,owner)??'');
   else if(r.type==='uncertain')accepted=fenceUncertainObsTake(db,owner)||obsTakeOwnerPhase(db,owner)==='uncertain';
   else if(r.type==='sealed')accepted=sealObsTake(db,owner,r.seal,now);
  }
  if(!accepted)return {accepted:false,next:null};
  const pending=db.prepare("SELECT id,project_id AS projectId,phase FROM obs_project_takes WHERE phase IN ('stop_pending','reserved') ORDER BY rowid LIMIT 1").get() as Job|undefined;
  if(!pending)return {accepted:true,next:null};
  const scope={id:pending.id,projectId:pending.projectId};
  const owner={...scope,generation:beat.generation};
  if(pending.phase==='stop_pending'&&claimObsTakeStop(db,owner,now))return {accepted:true,next:{type:'stop' as const,...scope}};
  if(pending.phase==='reserved'&&beat.isolatedReady&&claimObsTakeStart(db,owner,now))return {accepted:true,next:{type:'start' as const,...scope}};
  return {accepted:true,next:null};
 }).immediate();
}
