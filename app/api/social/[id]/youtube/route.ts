import {authorized,sameOrigin,sessionAuthorized,sessionValue} from '@/lib/auth';
import db from '@/lib/db';
import {configuredYouTube,hasYouTubeUpload,readYouTube,uploadYouTubeAccess,youtubeUploadEnabled} from '@/lib/youtube-oauth';
import {SOCIAL_SCHEMA,socialId} from '@/lib/social-posts';
import {MAX_RECORDING_SIZE,recordingPath} from '@/lib/recordings';
import {uploadYouTubeFile,youtubeUploadInput} from '@/lib/youtube-upload-transfer';
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {NextResponse} from 'next/server';

export const runtime='nodejs';
export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
const SCHEMA=`CREATE TABLE IF NOT EXISTS youtube_social_uploads (
 post_id TEXT PRIMARY KEY, version INTEGER NOT NULL, recording_id TEXT NOT NULL, youtube_id TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('uploading','uploaded','uncertain')), started_at INTEGER NOT NULL,
 video_id TEXT, privacy TEXT, UNIQUE(youtube_id,recording_id)
)`;
const SELECT=`SELECT s.version,s.channel_id AS channelId,s.project_id AS projectId,s.recording_id AS recordingId,s.title,s.caption,r.size
 FROM social_posts s JOIN project_channels pc ON pc.project_id=s.project_id AND pc.channel_id=s.channel_id
 JOIN channels c ON c.id=s.channel_id AND c.platform='youtube'
 JOIN projects p ON p.id=s.project_id
 JOIN project_recordings r ON r.id=s.recording_id AND r.project_id=s.project_id AND r.mime='video/mp4'
 WHERE s.id=? AND s.platform='youtube' AND s.state='ready'`;
type Entry={version:number;channelId:string;projectId:string;recordingId:string;title:string;caption:string;size:number};
function current(database:ReturnType<typeof db>,id:string){return database.prepare(SELECT).get(id) as Entry|undefined;}
function uploadView(database:ReturnType<typeof db>,id:string){return database.prepare('SELECT status,video_id AS videoId,privacy FROM youtube_social_uploads WHERE post_id=?').get(id)??null;}
async function payload(req:Request){
 const reader=req.body?.getReader();
 if(!reader)throw Error('Bestätigung fehlt.');
 let count=0,s='';const dec=new TextDecoder();
 try{for(;;){const x=await reader.read();if(x.done)break;if((count+=x.value.byteLength)>2048){void reader.cancel().catch(()=>{});throw Error('Ungültige Bestätigung.');}s+=dec.decode(x.value,{stream:true});}return JSON.parse(s+dec.decode());}
 finally{reader.releaseLock();}
}
export async function GET(_req:Request,{params}:Context){
 if(!await authorized())return json({error:'Nicht angemeldet.'},401);
 const {id}=await params;if(!socialId(id))return json({error:'Ungültiger Beitrag.'},400);
 const d=db();d.exec(SOCIAL_SCHEMA);d.exec(SCHEMA);
 const post=current(d,id),existing=uploadView(d,id),enabled=youtubeUploadEnabled()&&!!configuredYouTube();
 return json({enabled,upload:existing,granted:!!post&&hasYouTubeUpload(d,post.channelId)});
}
export async function POST(req:Request,{params}:Context){
 if(!await sameOrigin(req))return json({error:'Nicht erlaubt.'},403);
 if(!await authorized())return json({error:'Nicht angemeldet.'},401);
 const conf=configuredYouTube();
 if(!youtubeUploadEnabled()||!conf)return json({error:'YouTube-Upload ist nicht aktiviert.'},503);
 const {id}=await params;if(!socialId(id))return json({error:'Ungültiger Beitrag.'},400);
 let raw;try{raw=await payload(req);}catch{return json({error:'Ungültige Upload-Bestätigung.'},400);}
 const d=db(),session=await sessionValue(),authed=()=>sessionAuthorized(d,session);
 d.exec(SOCIAL_SCHEMA);d.exec(SCHEMA);
 const post=current(d,id);
 if(!post||!socialId(post.recordingId)||post.version!==raw?.version||!Number.isSafeInteger(post.size)||post.size<1||post.size>MAX_RECORDING_SIZE)return json({error:'Der Beitrag, seine Freigabe oder die zugeordnete MP4 ist nicht mehr aktuell.'},409);
 if(uploadView(d,id))return json({error:'Für diesen Beitrag wurde bereits ein Upload begonnen. Prüfe den Status, um Duplikate zu vermeiden.'},409);
 let meta;try{meta=youtubeUploadInput(raw,post.title,post.caption);}catch(e){return json({error:e instanceof Error?e.message:'Ungültiger Upload.'},400);}
 let access;try{access=await uploadYouTubeAccess(d,post.channelId,conf,authed);}catch{return json({error:'YouTube konnte die Upload-Freigabe für diesen Kanal nicht bestätigen.'},409);}
 const uid=access.identity.youtubeId;
 let file;try{file=await open(recordingPath(post.recordingId,'video/mp4'),constants.O_RDONLY|constants.O_NOFOLLOW);}
 catch{return json({error:'Die MP4 ist nicht verfügbar.'},409);}
 let claimed=false;
 const same=()=>{const p=current(d,id);return authed()&&!!p&&p.version===post.version&&p.recordingId===post.recordingId&&p.channelId===post.channelId&&readYouTube(d,post.channelId)?.youtubeId===uid&&hasYouTubeUpload(d,post.channelId);};
 try{
  const stat=await file.stat();
  if(!stat.isFile()||stat.size!==post.size)return json({error:'Die MP4 wurde geändert.'},409);
  claimed=d.transaction(()=>{
   if(!same()||d.prepare("SELECT 1 FROM youtube_social_uploads WHERE status='uploading' AND started_at>? LIMIT 1").get(Date.now()-3600000))return false;
   return d.prepare("INSERT OR IGNORE INTO youtube_social_uploads (post_id,version,recording_id,youtube_id,status,started_at) VALUES (?,?,?,?,'uploading',?)").run(id,post.version,post.recordingId,uid,Date.now()).changes===1;
  }).immediate();
  if(!claimed)return json({error:'Der Beitrag wurde geändert, ein Upload läuft oder dieselbe Datei war schon zugeordnet.'},409);
  const result=await uploadYouTubeFile(file,stat.size,meta,access.bearer,same);
  d.prepare("UPDATE youtube_social_uploads SET status='uploaded',video_id=?,privacy=? WHERE post_id=? AND status='uploading'").run(result.id,result.privacy,id);
  return json({upload:uploadView(d,id)});
 }catch{
  if(claimed)d.prepare("UPDATE youtube_social_uploads SET status='uncertain' WHERE post_id=? AND status='uploading'").run(id);
  return json({error:claimed?'Der Upload ist nicht eindeutig bestätigt. Prüfe YouTube Studio, bevor du es erneut versuchst.':'Der Upload konnte nicht vorbereitet werden.'},502);
 }finally{await file.close().catch(()=>{});}
}
