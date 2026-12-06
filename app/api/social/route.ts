import {authorized,sameOrigin,sessionAuthorized,sessionValue} from '@/lib/auth';
import db from '@/lib/db';
import {isSocialPlatform,parseSocialAction,SOCIAL_SCHEMA,type SocialEntry} from '@/lib/social-posts';
import {NextResponse} from 'next/server';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const SELECT=`SELECT s.id,s.version,s.project_id AS projectId,s.channel_id AS channelId,s.recording_id AS recordingId,s.platform,
 s.title,s.caption,s.planned_day AS plannedDay,s.state,s.updated_at AS updatedAt,p.title AS projectTitle,c.name AS channelName,c.handle AS channelHandle,
 CASE WHEN pc.channel_id IS NOT NULL AND p.id IS NOT NULL AND c.platform=s.platform THEN 1 ELSE 0 END AS targetAvailable,
 CASE WHEN r.id IS NULL THEN 0 ELSE 1 END AS mediaAvailable
 FROM social_posts s LEFT JOIN projects p ON p.id=s.project_id LEFT JOIN channels c ON c.id=s.channel_id
 LEFT JOIN project_channels pc ON pc.project_id=s.project_id AND pc.channel_id=s.channel_id
 LEFT JOIN project_recordings r ON r.id=s.recording_id AND r.project_id=s.project_id AND r.mime='video/mp4'`;

async function payload(req:Request){
 const limit=40_000;
 const reader=req.body?.getReader();
 if(!reader)throw Error('Ungültiger Beitrag.');
 let text='',bytes=0;const decoder=new TextDecoder();
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   bytes+=value.byteLength;
   if(bytes>limit){void reader.cancel().catch(()=>{});throw Error('Beitrag ist zu groß.');}
   text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
 }finally{reader.releaseLock();}
}

export async function GET(req:Request){
 if(!await authorized())return json({error:'Nicht angemeldet.'},401);
 const archive=new URL(req.url).searchParams.get('archive')==='1';
 const database=db();database.exec(SOCIAL_SCHEMA);
 const entries=database.prepare(SELECT+` WHERE (s.state='archived')=? ORDER BY CASE WHEN s.planned_day='' THEN 1 ELSE 0 END,s.planned_day,s.updated_at DESC, s.id LIMIT 201`).all(Number(archive)) as SocialEntry[];
 return json({entries:entries.slice(0,200),truncated:entries.length>200});
}

export async function POST(req:Request){
 if(!await sameOrigin(req))return json({error:'Nicht erlaubt.'},403);
 if(!await authorized())return json({error:'Nicht angemeldet.'},401);
 const credential=await sessionValue();
 let item;try{item=parseSocialAction(await payload(req));}catch(e){return json({error:e instanceof SyntaxError?'Ungültiger Beitrag.':e instanceof Error?e.message:'Ungültiger Beitrag.'},400);}
 const database=db();database.exec(SOCIAL_SCHEMA);
 return database.transaction(()=>{
  if(!sessionAuthorized(database,credential))return json({error:'Sitzung abgelaufen.'},401);
  const old=database.prepare(SELECT+' WHERE s.id=?').get(item.id) as SocialEntry|undefined;
  const now=new Date().toISOString();
  if('archive' in item){
   if(!old||old.version!==item.version)return json({error:'Beitrag wurde inzwischen geändert. Bitte neu laden.'},409);
   database.prepare("UPDATE social_posts SET state='archived',updated_at=?,version=version+1 WHERE id=?").run(now,item.id);
   return json({id:item.id,state:'archived'});
  }
  const channel=database.prepare(
   'SELECT c.platform FROM project_channels pc JOIN channels c ON c.id=pc.channel_id JOIN projects p ON p.id=pc.project_id WHERE pc.project_id=? AND pc.channel_id=?',
  ).get(item.projectId,item.channelId) as {platform:string}|undefined;
  if(!isSocialPlatform(channel?.platform))return json({error:'Weise dem Skript zuerst einen passenden Social-Media-Kanal zu.'},422);
  if(item.recordingId&&!database.prepare("SELECT 1 FROM project_recordings WHERE id=? AND project_id=? AND mime='video/mp4'").get(item.recordingId,item.projectId))
   return json({error:'Die MP4-Datei gehört nicht zum gewählten Skript oder ist nicht verfügbar.'},422);
  if(old&&old.version!==item.version){
   if(item.version===0&&old.version===1&&old.platform===channel.platform&&(['projectId','channelId','recordingId','title','caption','plannedDay','state'] as const).every(k=>old[k]===item[k]))return json(old);
   return json({error:'Beitrag wurde inzwischen geändert. Bitte neu laden.'},409);
  }
  if(old&&old.channelId===item.channelId&&old.platform!==channel.platform)return json({error:'Die Plattform des Kanals wurde geändert. Lege für diese Plattform einen neuen Beitrag an.'},409);
  if(!old&&item.version!==0)return json({error:'Beitrag nicht gefunden.'},404);
  if(!old&&database.prepare("SELECT id FROM social_posts WHERE state<>'archived' LIMIT 1 OFFSET 199").get())return json({error:'Die Liste ist voll. Archiviere zuerst einen Beitrag.'},409);
  if(old&&old.state==='archived')return json({error:'Dieser Beitrag ist archiviert.'},409);
  const v={...item,platform:channel.platform,now};
  if(old)database.prepare(`UPDATE social_posts SET project_id=@projectId,channel_id=@channelId,recording_id=@recordingId,platform=@platform,title=@title,caption=@caption,planned_day=@plannedDay,state=@state,updated_at=@now,version=version+1 WHERE id=@id`).run(v);
  else database.prepare(`INSERT INTO social_posts(id,version,project_id,channel_id,recording_id,platform,title,caption,planned_day,state,created_at,updated_at) VALUES(@id,1,@projectId,@channelId,@recordingId,@platform,@title,@caption,@plannedDay,@state,@now,@now)`).run(v);
  return json(database.prepare(SELECT+' WHERE s.id=?').get(item.id),old?200:201);
 }).immediate();
}
