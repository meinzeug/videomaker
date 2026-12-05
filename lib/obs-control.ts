import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type Database from 'better-sqlite3';
import {parseSceneEdit,parseSceneEditorState,type SceneEdit,type SceneEditorState} from '../deploy/obs-agent/scene-edit-contract.mjs';

export type ObsCommand = SceneEdit | { type: 'scene'; scene: string } | { type: 'record'; active: boolean } | { type:'stream'; active:false } | { type:'stream'; active:true; scene:string; collection:string; confirmLive:true } | { type:'layout'; format:'vertical'|'landscape'; brand?:string; title?:string; byline?:string };
type AgentState = { connected: false } | { connected: true; scene: string; scenes: string[]; layoutEnabled?:boolean; streamCollection?:string; sceneEditor?:SceneEditorState; recording: boolean; streaming: boolean };
type CommandRow = { id: string; payload: string; phase: string; result: string | null };
const nowWindow = 12_000;
const own = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const name = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\x00-\x1f]/.test(value);
export const obsEnabled = () => /^[A-Za-z0-9_-]{43,128}$/.test(process.env.OBS_AGENT_TOKEN || '');
export const obsStreamEnabled = () => process.env.OBS_ALLOW_STREAM === '1';
const digest = (s:string) => createHash('sha256').update(s).digest();
export function obsAgentAuthorized(value:string|null) {
 const token = value?.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1];
 return !!token && obsEnabled() && timingSafeEqual(digest(token),digest(process.env.OBS_AGENT_TOKEN!));
}
export function parseObsCommand(value:unknown, stream:boolean): ObsCommand | null {
 const v=own(value);
 if(v?.type==='sceneEdit') return parseSceneEdit(v);
 if(v?.type==='scene' && name(v.scene)) return {type:'scene',scene:v.scene};
 if(v?.type==='layout'&&(v.format==='vertical'||v.format==='landscape')){
  const limits={brand:32,title:78,byline:60}, result:Extract<ObsCommand,{type:'layout'}>={type:'layout',format:v.format};
  for(const key of Object.keys(limits) as Array<keyof typeof limits>){
   const value=v[key];if(value===undefined||value==='')continue;
   if(typeof value!=='string'||Array.from(value).length>limits[key]||!name(value))return null;
   result[key]=value;
  }
  return result;
 }
 if(v?.type==='record'&&typeof v.active==='boolean') return {type:'record',active:v.active};
 if(stream&&v?.type==='stream'){
  if(v.active===false)return {type:'stream',active:false};
  if(v.active===true&&v.confirmLive===true&&name(v.scene)&&name(v.collection))
   return {type:'stream',active:true,scene:v.scene,collection:v.collection,confirmLive:true};
 }
 return null;
}
export function parseObsBeat(value:unknown) {
 const v=own(value),s=own(v?.state),a=own(v?.ack);
 if(!s || typeof s.connected!=='boolean') return null;
 let state:AgentState={connected:false};
 if(s.connected) {
  if(!name(s.scene)||!Array.isArray(s.scenes)||s.scenes.length>150||!s.scenes.every(name)||typeof s.recording!=='boolean'||typeof s.streaming!=='boolean') return null;
  const sceneEditor=parseSceneEditorState(s.sceneEditor);
  state={connected:true,...(sceneEditor?{sceneEditor}:{}),scene:s.scene,scenes:[...new Set(s.scenes)],recording:s.recording,streaming:s.streaming,...(s.layoutEnabled===true?{layoutEnabled:true}:{}),...(name(s.streamCollection)?{streamCollection:s.streamCollection}:{})};
 }
 const outcome=a?.outcome;
 if(v?.ack!=null && (!a || typeof a.id!=='string' || !/^[0-9a-f-]{36}$/.test(a.id) || (outcome!=='applied'&&outcome!=='rejected'&&outcome!=='uncertain'))) return null;
 return {state,ack:a?{id:a.id as string,outcome:outcome as 'applied'|'rejected'|'uncertain'}:null};
}
export function ensureObsSchema(db:Database.Database) {
 db.exec(`
 CREATE TABLE IF NOT EXISTS obs_agent_state (id INTEGER PRIMARY KEY CHECK(id=1), updated INTEGER NOT NULL, state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS obs_agent_commands (id TEXT PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL, payload TEXT NOT NULL, phase TEXT NOT NULL, result TEXT);
 CREATE INDEX IF NOT EXISTS obs_agent_commands_created ON obs_agent_commands(created);
 `);
}
function expire(db:Database.Database, now:number) {
 db.prepare("UPDATE obs_agent_commands SET phase='expired' WHERE phase='queued' AND expires<=?").run(now);
 db.prepare("UPDATE obs_agent_commands SET phase='uncertain' WHERE phase='delivered' AND expires<=?").run(now);
 db.prepare('DELETE FROM obs_agent_commands WHERE created<?').run(now-86_400_000);
}
export function obsView(db:Database.Database, now=Date.now()) {
 const row=db.prepare('SELECT updated,state FROM obs_agent_state WHERE id=1').get() as {updated:number;state:string}|undefined;
 const online=!!row&&row.updated>now-nowWindow;
 const command=db.prepare('SELECT id,payload,phase,result,expires FROM obs_agent_commands ORDER BY rowid DESC LIMIT 1').get() as (CommandRow & {expires:number})|undefined;
 const phase=command&&command.expires<=now?(command.phase==='queued'?'expired':command.phase==='delivered'?'uncertain':command.phase):command?.phase;
 return {online,state:online&&row?JSON.parse(row.state) as AgentState:null,command:command?{id:command.id,phase,outcome:command.result}:null};
}
function sceneEditAvailable(command:SceneEdit,state:Extract<AgentState,{connected:true}>){
 const editor=state.sceneEditor;
 return editor?.collection===command.collection&&!state.recording&&!state.streaming&&
  (command.action==='createScene'||editor.scenes.some(scene=>scene.id===command.sceneId));
}
export function obsEnqueue(db:Database.Database, command:ObsCommand, valid:()=>boolean, now=Date.now()) {
 return db.transaction(()=>{
  if(!valid()) return {status:403,error:'Nicht erlaubt.'} as const;
  expire(db,now);
  const view=obsView(db,now);
  if(!view.state?.connected) return {status:409,error:'OBS ist nicht verbunden.'} as const;
  if(command.type==='layout'&&(!view.state.layoutEnabled||view.state.recording||view.state.streaming)) return {status:409,error:'Layoutwechsel benötigt einen aktuellen OBS-Agenten ohne laufende Aufnahme oder Stream.'} as const;
  if(command.type==='stream'&&!canDeliverStream(command,view.state)) return {status:409,error:'Streamsteuerung nicht verfügbar oder die bestätigte Szene hat sich geändert.'} as const;
  if(command.type==='sceneEdit'&&!sceneEditAvailable(command,view.state))return {status:409,error:'Szenenbearbeitung benötigt die passende aktive Videomaker-Szenensammlung ohne laufende Aufnahme oder Stream.'} as const;
  if(command.type==='scene'&&!view.state.scenes.includes(command.scene)) return {status:400,error:'Szene nicht verfügbar.'} as const;
  if(view.command?.phase==='queued'||view.command?.phase==='delivered') return {status:409,error:'Ein OBS-Befehl ist noch offen.'} as const;
  const id=randomUUID();
  db.prepare("INSERT INTO obs_agent_commands VALUES(?,?,?,?, 'queued',NULL)").run(id,now,now+15_000,JSON.stringify(command));
  return {status:202,id} as const;
 }).immediate();
}
function canDeliverStream(command:Extract<ObsCommand,{type:'stream'}>,state:Extract<AgentState,{connected:true}>) {
 return !!state.streamCollection && (!command.active ||
  (!state.streaming && command.scene===state.scene && command.collection===state.streamCollection));
}
export function obsBeat(db:Database.Database, beat:NonNullable<ReturnType<typeof parseObsBeat>>, stream:boolean, now=Date.now()) {
 return db.transaction(()=>{
  expire(db,now);
  db.prepare('INSERT INTO obs_agent_state VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,state=excluded.state').run(now,JSON.stringify(beat.state));
  if(beat.ack) db.prepare("UPDATE obs_agent_commands SET phase='done',result=? WHERE id=? AND phase IN ('delivered','uncertain')").run(beat.ack.outcome,beat.ack.id);
  if(!beat.state.connected) return null;
  const row=db.prepare("SELECT id,payload,phase,result FROM obs_agent_commands WHERE phase='queued' ORDER BY rowid LIMIT 1").get() as CommandRow|undefined;
  if(!row) return null;
  const command=parseObsCommand(JSON.parse(row.payload),stream);
  if(!command||(command.type==='layout'&&!beat.state.layoutEnabled)||(command.type==='stream'&&!canDeliverStream(command,beat.state))||(command.type==='sceneEdit'&&!sceneEditAvailable(command,beat.state))) {
   db.prepare("UPDATE obs_agent_commands SET phase='done',result='rejected' WHERE id=?").run(row.id);
   return null;
  }
  db.prepare("UPDATE obs_agent_commands SET phase='delivered',expires=? WHERE id=?").run(now+30_000,row.id);
  return {id:row.id,command};
 }).immediate();
}
export async function readObsJson(request:Request, limit:number) {
 if(!request.body || !/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||'')) return null;
 const reader=request.body.getReader(), chunks:Uint8Array[]=[];
 let size=0;
 try {
  for (;;) {
   const {done,value}=await reader.read();
   if(done) break;
   size+=value.length;
   if(size>limit) { void reader.cancel().catch(()=>{}); return null; }
   chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
 } catch { return null; }
}
