import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import type Database from 'better-sqlite3';

export const YOUTUBE_SCOPE='https://www.googleapis.com/auth/youtube.readonly', YOUTUBE_CALLBACK='/api/channels/youtube/callback';
export const YOUTUBE_UPLOAD_SCOPE='https://www.googleapis.com/auth/youtube.upload';
export const youtubeUploadEnabled=(env=process.env)=>env.VIDEOMAKER_YOUTUBE_UPLOAD==='1';
const AUTH='https://accounts.google.com/o/oauth2/v2/auth',TOKEN='https://oauth2.googleapis.com/token';
const CHANNELS='https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true&maxResults=50&fields=nextPageToken,items(id,snippet(title,customUrl))';
const TTL=10*60*1000, STATE=/^[A-Za-z0-9_-]{43}$/, YT_ID=/^UC[A-Za-z0-9_-]{22}$/;
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export const validStudioId=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
export type YtCode='connected'|'cancelled'|'expired'|'channel_mismatch'|'channel_missing'|'already_linked'|'not_configured'|'failed';
export class YouTubeError extends Error {readonly code:YtCode;constructor(code:YtCode){super(code);this.code=code;}}
export type Config={id:string;secret:string;key:Buffer;origin:string;redirect:string};
type Identity={youtubeId:string;title:string;handle:string;connectedAt:string};
type Pending={id:string;handle:string;verifier:string;key:string;purpose?:'read'|'upload'};
const SCHEMA=[
 'CREATE TABLE IF NOT EXISTS youtube_oauth_pending (state_hash TEXT PRIMARY KEY, studio_id TEXT NOT NULL UNIQUE, session_hash TEXT NOT NULL, studio_handle TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL);',
 'CREATE TABLE IF NOT EXISTS youtube_connections (studio_id TEXT PRIMARY KEY, youtube_id TEXT NOT NULL UNIQUE, title TEXT NOT NULL, handle TEXT NOT NULL, channel_handle TEXT NOT NULL, credential TEXT NOT NULL, connected_at TEXT NOT NULL);',
 'CREATE TABLE IF NOT EXISTS youtube_oauth_upload_intents (state_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);',
 'CREATE TABLE IF NOT EXISTS youtube_upload_connections (studio_id TEXT PRIMARY KEY, youtube_id TEXT NOT NULL, credential TEXT NOT NULL);',
].join('\n');
export function configuredYouTube(env=process.env):Config|null{
 const id=env.YOUTUBE_CLIENT_ID?.trim(),secret=env.YOUTUBE_CLIENT_SECRET?.trim(),key=env.YOUTUBE_CREDENTIAL_KEY?.trim(),raw=env.VIDEOMAKER_PUBLIC_ORIGIN?.trim();
 if(!id||!id.endsWith('.apps.googleusercontent.com')||!secret||!key||!/^[a-f0-9]{64}$/i.test(key)||!raw)return null;
 try{const u=new URL(raw);if(u.origin!==raw&&u.origin+'/'!==raw)return null;if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))return null;return {id,secret,key:Buffer.from(key,'hex'),origin:u.origin,redirect:u.origin+YOUTUBE_CALLBACK};}catch{return null;}
}
export function normalizeYouTubeHandle(text:string){
 const value=text.trim();
 try{
  const u=new URL(value);
  if(u.protocol==='https:'&&['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)&&!u.username&&!u.password){
   const part=decodeURIComponent(u.pathname.split('/')[1]??'');
   return part.startsWith('@')?part.normalize('NFKC').toLowerCase():'';
  }
 }catch{}
 return /^@[^\s\/?#]{1,100}$/u.test(value)?value.normalize('NFKC').toLowerCase():'';
}
function studioRow(db:Database.Database,id:string){
 return (db.prepare("SELECT handle FROM channels WHERE id=? AND platform='youtube'").get(id) as {handle:string}|undefined)??null;
}
function hasTable(db:Database.Database,name:string){return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name=? AND type='table'").get(name);}
export function beginYouTube(db:Database.Database,id:unknown,session:string,config:Config,now:number,authorize:()=>boolean,purpose:'read'|'upload'='read'){
 if(purpose==='upload'&&!youtubeUploadEnabled())throw new YouTubeError('not_configured');
 if(!validStudioId(id))throw new YouTubeError('channel_missing');
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');
 db.transaction(()=>{
  if(!authorize())throw new YouTubeError('expired');
  const studio=studioRow(db,id);if(!studio)throw new YouTubeError('channel_missing');
  if(purpose==='upload'&&!readYouTube(db,id))throw new YouTubeError('channel_missing');
  db.exec(SCHEMA);
  db.prepare('DELETE FROM youtube_oauth_upload_intents WHERE expires<=?').run(now);
  db.prepare('DELETE FROM youtube_oauth_pending WHERE expires<=? OR studio_id=?').run(now,id);
  if((db.prepare('SELECT count(*) AS n FROM youtube_oauth_pending').get() as {n:number}).n>=30)throw new YouTubeError('failed');
  db.prepare('INSERT INTO youtube_oauth_pending(state_hash,studio_id,session_hash,studio_handle,verifier,expires) VALUES(?,?,?,?,?,?)').run(hash(state),id,hash(session),studio.handle,verifier,now+TTL);
  if(purpose==='upload')db.prepare('INSERT INTO youtube_oauth_upload_intents VALUES (?,?)').run(hash(state),now+TTL);
 }).immediate();
 const destination=new URL(AUTH);
 destination.search=new URLSearchParams({response_type:'code',client_id:config.id,redirect_uri:config.redirect,scope:purpose==='upload'?YOUTUBE_SCOPE+' '+YOUTUBE_UPLOAD_SCOPE:YOUTUBE_SCOPE,access_type:'offline',prompt:'consent select_account',include_granted_scopes:'false',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
 return destination.toString();
}
export function consumeYouTube(db:Database.Database,state:unknown,session:string,now:number,authorize:()=>boolean):Pending{
 if(typeof state!=='string'||!STATE.test(state))throw new YouTubeError('expired');
 return db.transaction(():Pending=>{
  if(!authorize()||!hasTable(db,'youtube_oauth_pending'))throw new YouTubeError('expired');
  const pending=db.prepare("SELECT studio_id AS id, studio_handle AS handle,verifier,state_hash AS key FROM youtube_oauth_pending WHERE state_hash=? AND session_hash=? AND expires>? AND verifier<>''").get(hash(state),hash(session),now) as Pending|undefined;
  if(!pending)throw new YouTubeError('expired');
  const studio=studioRow(db,pending.id);if(!studio||studio.handle!==pending.handle)throw new YouTubeError('channel_mismatch');
  db.prepare("UPDATE youtube_oauth_pending SET verifier='' WHERE state_hash=?").run(pending.key);
  const upload=hasTable(db,'youtube_oauth_upload_intents')&&!!db.prepare('SELECT 1 FROM youtube_oauth_upload_intents WHERE state_hash=? AND expires>?').get(pending.key,now);
  return {...pending,purpose:upload?'upload':'read'};
 }).immediate();
}
async function providerJson(fetcher:typeof fetch,url:string,init:RequestInit){
 const response=await fetcher(url,{...init,signal:AbortSignal.timeout(12000),redirect:'error',cache:'no-store'});
 if(!response.ok){void response.body?.cancel().catch(()=>{});throw new YouTubeError(response.status===401?'expired':'failed');}
 const body=await response.json();
 if(!body||typeof body!=='object'||Array.isArray(body))throw new YouTubeError('failed');
 return body as Record<string,unknown>;
}
function validScope(value:unknown,upload:boolean){
 if(typeof value!=='string')return false;
 const got=new Set(value.trim().split(/\s+/));
 return got.size===(upload?2:1)&&got.has(YOUTUBE_SCOPE)&&(!upload||got.has(YOUTUBE_UPLOAD_SCOPE));
}
function accessToken(raw:Record<string,unknown>,upload=false){
 if(typeof raw.access_token!=='string'||!/^[!-~]{20,4000}$/.test(raw.access_token))throw new YouTubeError('failed');
 if(typeof raw.scope==='string'&&!validScope(raw.scope,upload))throw new YouTubeError('failed');
 return raw.access_token;
}
function chooseIdentity(body:Record<string,unknown>,expected:string):Omit<Identity,'connectedAt'>{
 const handle=normalizeYouTubeHandle(expected),expectedId=YT_ID.test(expected.trim())?expected.trim():'';
 if(body.nextPageToken||!Array.isArray(body.items))throw new YouTubeError('channel_mismatch');
 const rows=body.items.slice(0,51).flatMap((raw:unknown)=>{
  if(!raw||typeof raw!=='object')return [];
  const row=raw as Record<string,unknown>,sn=row.snippet;
  if(typeof row.id!=='string'||!YT_ID.test(row.id)||!sn||typeof sn!=='object')return [];
  const {title,customUrl}=sn as Record<string,unknown>;
  return typeof title==='string'&&title.trim()?[{youtubeId:row.id,title:title.trim().slice(0,150),handle:typeof customUrl==='string'&&customUrl.startsWith('@')?normalizeYouTubeHandle(customUrl):''}]:[];
 });
 if(!rows.length)throw new YouTubeError('channel_missing');
 const matches=expectedId?rows.filter(row=>row.youtubeId===expectedId):handle?rows.filter(row=>row.handle===handle):rows;
 if(matches.length!==1)throw new YouTubeError('channel_mismatch');
 return matches[0];
}
function seal(key:Buffer,id:string,youtubeId:string,token:string){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('videomaker-youtube-v1:'+id+':'+youtubeId));
 const buf=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),buf]).toString('base64url');
}
function unseal(key:Buffer,id:string,youtubeId:string,ciphertext:string){
 const data=Buffer.from(ciphertext,'base64url'),dec=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
 dec.setAAD(Buffer.from('videomaker-youtube-v1:'+id+':'+youtubeId));dec.setAuthTag(data.subarray(12,28));
 return Buffer.concat([dec.update(data.subarray(28)),dec.final()]).toString('utf8');
}
export async function connectYouTube(db:Database.Database,pending:Pending,code:unknown,config:Config,authorize:()=>boolean,fetcher:typeof fetch=fetch):Promise<Identity>{
 if(!authorize())throw new YouTubeError('expired');
 if(typeof code!=='string'||!/^[!-~]{10,2048}$/.test(code))throw new YouTubeError('failed');
 const result=await providerJson(fetcher,TOKEN,{method:'POST',body:new URLSearchParams({grant_type:'authorization_code',code,client_id:config.id,client_secret:config.secret,redirect_uri:config.redirect,code_verifier:pending.verifier})});
 const upload=pending.purpose==='upload';
 if(upload&&!youtubeUploadEnabled())throw new YouTubeError('not_configured');
 const bearer=accessToken(result,upload);
 if(!validScope(result.scope,upload)||typeof result.refresh_token!=='string'||!/^[!-~]{15,4000}$/.test(result.refresh_token))throw new YouTubeError('failed');
 if(!authorize())throw new YouTubeError('expired');
 const channel=chooseIdentity(await providerJson(fetcher,CHANNELS,{headers:{Authorization:'Bearer '+bearer}}),pending.handle);
 const identity={...channel,connectedAt:new Date().toISOString()};
 const credential=seal(config.key,pending.id,identity.youtubeId,result.refresh_token);
 db.transaction(()=>{
  if(!authorize())throw new YouTubeError('expired');
  const studio=studioRow(db,pending.id);if(!studio||studio.handle!==pending.handle)throw new YouTubeError('channel_mismatch');
  if(!db.prepare("SELECT 1 FROM youtube_oauth_pending WHERE studio_id=? AND state_hash=? AND verifier='' AND expires>?").get(pending.id,pending.key,Date.now()))throw new YouTubeError('expired');
  const exists=db.prepare('SELECT studio_id AS id FROM youtube_connections WHERE youtube_id=?').get(identity.youtubeId) as {id:string}|undefined;
  if(exists&&exists.id!==pending.id)throw new YouTubeError('already_linked');
  const current=db.prepare('SELECT youtube_id AS id FROM youtube_connections WHERE studio_id=?').get(pending.id) as {id:string}|undefined;
  if(current&&current.id!==identity.youtubeId)throw new YouTubeError('channel_mismatch');
  if(upload){
   if(!current||current.id!==identity.youtubeId)throw new YouTubeError('channel_mismatch');
   db.prepare('INSERT INTO youtube_upload_connections VALUES (?,?,?) ON CONFLICT(studio_id) DO UPDATE SET youtube_id=excluded.youtube_id,credential=excluded.credential').run(pending.id,identity.youtubeId,seal(config.key,'upload:'+pending.id,identity.youtubeId,result.refresh_token as string));
   db.prepare('DELETE FROM youtube_oauth_upload_intents WHERE state_hash=?').run(pending.key);
  }else db.prepare('INSERT INTO youtube_connections(studio_id,youtube_id,title,handle,channel_handle,credential,connected_at) VALUES(@studioId,@youtubeId,@title,@handle,@configuredHandle,@credential,@connectedAt) ON CONFLICT(studio_id) DO UPDATE SET title=excluded.title,handle=excluded.handle,channel_handle=excluded.channel_handle,credential=excluded.credential,connected_at=excluded.connected_at').run({studioId:pending.id,...identity,configuredHandle:pending.handle,credential});
  db.prepare('DELETE FROM youtube_oauth_pending WHERE state_hash=?').run(pending.key);
 }).immediate();
 return identity;
}
export function readYouTube(db:Database.Database,id:string):Identity|null{
 const studio=studioRow(db,id);if(!studio)throw new YouTubeError('channel_missing');
 if(!hasTable(db,'youtube_connections'))return null;
 return (db.prepare('SELECT youtube_id AS youtubeId,title,handle,connected_at AS connectedAt FROM youtube_connections WHERE studio_id=? AND channel_handle=?').get(id,studio.handle) as Identity|undefined)??null;
}
export function clearYouTube(db:Database.Database,id:string){
 for(const table of ['youtube_upload_connections','youtube_connections','youtube_oauth_pending'])if(hasTable(db,table))db.prepare('DELETE FROM '+table+' WHERE studio_id=?').run(id);
}
export async function checkYouTube(db:Database.Database,id:string,config:Config,authorize:()=>boolean,fetcher:typeof fetch=fetch){
 if(!authorize())throw new YouTubeError('expired');
 const identity=readYouTube(db,id);if(!identity)throw new YouTubeError('channel_missing');
 const row=db.prepare('SELECT credential FROM youtube_connections WHERE studio_id=?').get(id) as {credential:string};
 let refresh:string;try{refresh=unseal(config.key,id,identity.youtubeId,row.credential);}catch{throw new YouTubeError('failed');}
 const reply=await providerJson(fetcher,TOKEN,{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',client_id:config.id,client_secret:config.secret,refresh_token:refresh})});
 if(!authorize())throw new YouTubeError('expired');
 const current=chooseIdentity(await providerJson(fetcher,CHANNELS,{headers:{Authorization:'Bearer '+accessToken(reply)}}),identity.youtubeId);
 if(!authorize()||readYouTube(db,id)?.youtubeId!==current.youtubeId)throw new YouTubeError('expired');
 return {...identity,...current};
}

export function hasYouTubeUpload(db:Database.Database,id:string){
 const identity=readYouTube(db,id);
 return !!identity&&hasTable(db,'youtube_upload_connections')&&!!db.prepare('SELECT 1 FROM youtube_upload_connections WHERE studio_id=? AND youtube_id=?').get(id,identity.youtubeId);
}
export async function uploadYouTubeAccess(db:Database.Database,id:string,config:Config,authorize:()=>boolean,fetcher:typeof fetch=fetch){
 if(!youtubeUploadEnabled()||!authorize())throw new YouTubeError('expired');
 const identity=readYouTube(db,id);if(!identity||!hasYouTubeUpload(db,id))throw new YouTubeError('channel_missing');
 const row=db.prepare('SELECT credential FROM youtube_upload_connections WHERE studio_id=? AND youtube_id=?').get(id,identity.youtubeId) as {credential:string};
 let refresh:string;try{refresh=unseal(config.key,'upload:'+id,identity.youtubeId,row.credential);}catch{throw new YouTubeError('failed');}
 const reply=await providerJson(fetcher,TOKEN,{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',client_id:config.id,client_secret:config.secret,refresh_token:refresh})});
 const bearer=accessToken(reply,true);
 if(!authorize())throw new YouTubeError('expired');
 const actual=chooseIdentity(await providerJson(fetcher,CHANNELS,{headers:{Authorization:'Bearer '+bearer}}),identity.youtubeId);
 if(!authorize()||!hasYouTubeUpload(db,id)||actual.youtubeId!==readYouTube(db,id)?.youtubeId)throw new YouTubeError('expired');
 return {identity,bearer};
}
