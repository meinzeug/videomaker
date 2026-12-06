export const SOCIAL_SCHEMA=`
CREATE TABLE IF NOT EXISTS social_posts (
 id TEXT PRIMARY KEY, version INTEGER NOT NULL, project_id TEXT NOT NULL, channel_id TEXT NOT NULL,
 recording_id TEXT, platform TEXT NOT NULL, title TEXT NOT NULL, caption TEXT NOT NULL,
 planned_day TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('draft','ready','archived')),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS social_posts_schedule ON social_posts(state,planned_day,updated_at);
`;
export const SOCIAL_PLATFORMS={youtube:'YouTube',tiktok:'TikTok',instagram:'Instagram',facebook:'Facebook'} as const;
export type SocialPlatform=keyof typeof SOCIAL_PLATFORMS;
export function isSocialPlatform(value:unknown):value is SocialPlatform{
 return typeof value==='string'&&Object.hasOwn(SOCIAL_PLATFORMS,value);
}
export const socialId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
export type SocialDraftInput={id:string;version:number;projectId:string;channelId:string;recordingId:string|null;title:string;caption:string;plannedDay:string;state:'draft'|'ready'};
export type SocialEntry={id:string;version:number;projectId:string;channelId:string;recordingId:string|null;platform:SocialPlatform;title:string;caption:string;plannedDay:string;state:SocialDraftInput['state']|'archived';updatedAt:string;projectTitle:string|null;channelName:string|null;channelHandle:string|null;targetAvailable:0|1;mediaAvailable:0|1};
export function parseSocialAction(raw:unknown):SocialDraftInput|{id:string;version:number;archive:true}{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Ungültiger Beitrag.');
 const item=raw as Record<string,unknown>,{id,version,projectId,channelId,recordingId,state}=item;
 if(!socialId(id)||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)throw Error('Ungültige Beitragsversion.');
 if(item.archive===true&&version>0)return {id,version,archive:true};
 if(!socialId(projectId)||!socialId(channelId)||(recordingId!==null&&!socialId(recordingId)))throw Error('Skript, Kanal oder Videodatei sind ungültig.');
 if(typeof item.title!=='string'||!item.title.trim()||item.title.length>150||/[\u0000-\u001F]/.test(item.title))throw Error('Der Titel muss 1 bis 150 Zeichen haben.');
 if(typeof item.caption!=='string'||item.caption.length>5000||item.caption.includes('\0'))throw Error('Die Beschreibung darf höchstens 5.000 Zeichen haben.');
 const day=item.plannedDay;
 if(typeof day!=='string'||(day!==''&&(!/^20\d\d-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day+'T00:00:00Z'))||new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day)))throw Error('Ungültiger Planungstag.');
 if(state!=='draft'&&state!=='ready')throw Error('Ungültiger Beitragsstatus.');
 if(state==='ready'&&(!recordingId||!item.caption.trim()))throw Error('Für die Übergabe brauchst du ein Video und eine Beschreibung.');
 return {id,version,projectId,channelId,recordingId,title:item.title.trim(),caption:item.caption.trim(),plannedDay:day,state};
}
