/** Integration against isolated local Next.js/SQLite plus a fake Google provider. */
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {spawn}=require('node:child_process');
const net=require('node:net');
const {mkdtempSync,writeFileSync,mkdirSync,rmSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {tmpdir}=require('node:os');
const {setTimeout:delay}=require('node:timers/promises');
const Database=require('better-sqlite3');
const data=mkdtempSync(join(tmpdir(),'vm-youtube-upload-test-'));
let server;
(async()=>{
 const port=await new Promise((ok,no)=>{const s=net.createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});});
 const origin='http://127.0.0.1:'+port,password=randomBytes(18).toString('hex'),read='https://www.googleapis.com/auth/youtube.readonly',upload='https://www.googleapis.com/auth/youtube.upload';
 const channelId='UC'+'a'.repeat(22),video='aB1CD-e_Fg9';
 const fixture=join(data,'fake-google.cjs');
 writeFileSync(fixture,`
 const original=globalThis.fetch;
 globalThis.fetch=async (input,init)=>{
  const u=new URL(String(input)),h=new Headers(init?.headers);
  if(u.href==='https://oauth2.googleapis.com/token'){
   const expanded=init.body.get('code')==='auth-code-upload-fixture'||init.body.get('refresh_token')==='upload-refresh-fixture';
   return Response.json({scope:expanded?${JSON.stringify(read+' '+upload)}:${JSON.stringify(read)},access_token:expanded?'fake-upload-access-token-123':'fake-read-access-token-1234',refresh_token:expanded?'upload-refresh-fixture':'read-refresh-fixture'});
  }
  if(u.host==='www.googleapis.com'&&u.pathname==='/youtube/v3/channels')return Response.json({items:[{id:${JSON.stringify(channelId)},snippet:{title:'Synthetic Channel',customUrl:'@upload-test'}}]});
  if(u.host==='www.googleapis.com'&&u.pathname==='/upload/youtube/v3/videos'){
   if(h.get('Authorization')!=='Bearer fake-upload-access-token-123')throw Error('wrong scope');
   if(init.method==='POST'&&u.searchParams.get('uploadType')==='resumable'&&JSON.parse(init.body).status.privacyStatus==='public')return new Response(null,{status:200,headers:{Location:'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=test'}});
   if(init.method==='PUT'&&u.searchParams.get('upload_id')==='test'&&h.get('Content-Range')==='bytes 0-19/20')return Response.json({id:${JSON.stringify(video)},status:{privacyStatus:'public'}});
  }
  if(u.hostname.endsWith('googleapis.com')||u.hostname.endsWith('google.com'))throw Error('non-mocked Google access blocked');
  return original(input,init);
 };
 `);
 server=spawn(process.execPath,['--require',fixture,'node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{cwd:resolve(__dirname,'..'),env:{...process.env,VIDEOMAKER_PUBLIC_ORIGIN:origin,ADMIN_PASSWORD:password,SESSION_SECRET:randomBytes(32).toString('hex'),DATA_DIR:data,YOUTUBE_CLIENT_ID:'sandbox.apps.googleusercontent.com',YOUTUBE_CLIENT_SECRET:'fixture-secret',YOUTUBE_CREDENTIAL_KEY:randomBytes(32).toString('hex'),VIDEOMAKER_YOUTUBE_UPLOAD:'1'},stdio:['ignore','ignore','inherit']});
 for(let i=0;i<80;i++){if(await fetch(origin+'/api/health').then(r=>r.ok).catch(()=>false))break;await delay(200);}
 let cookie='';
 const req=(url,body,method='POST',host=origin,auth=true)=>fetch(origin+url,{method,headers:{Origin:host,'Content-Type':'application/json',...(auth&&cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 const login=await req('/api/login',{password});
 assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';',1)[0];
 const ch=await req('/api/channels',{name:'Kontrakurs synthetic',platform:'youtube',handle:'@upload-test'});
 assert.equal(ch.status,201);const {id}=await ch.json();
 async function consent(purpose,code){
  const res=await req('/api/channels/youtube/start',{channelId:id,purpose});assert.equal(res.status,200);
  const u=new URL((await res.json()).url);
  assert.equal(u.searchParams.get('scope'),purpose==='upload'?read+' '+upload:read);
  const end=await req('/api/channels/youtube/finish',{state:u.searchParams.get('state'),code});
  assert.equal(end.status,200);assert.equal((await end.json()).connection.youtubeId,channelId);
 }
 await consent('read','auth-code-read-fixture');
 const p=randomUUID(),rec=randomUUID(),post=randomUUID(),now=new Date().toISOString();
 const store=new Database(join(data,'videomaker.sqlite'),{fileMustExist:true});
 store.prepare('INSERT INTO projects(id,created_at,title,sources,content) VALUES (?,?,?,?,?)').run(p,now,'Synthetic','[]','{}');
 store.prepare('INSERT INTO project_channels(project_id,channel_id) VALUES (?,?)').run(p,id);
 store.prepare('INSERT INTO project_recordings (id,project_id,created_at,mime,size) VALUES (?,?,?,?,?)').run(rec,p,now,'video/mp4',20);
 store.close();
 mkdirSync(join(data,'recordings'),{recursive:true});
 writeFileSync(join(data,'recordings',rec+'.mp4'),Buffer.alloc(20,1));
 const social=await req('/api/social',{id:post,version:0,projectId:p,channelId:id,recordingId:rec,title:'Synthetic title',caption:'Synthetic caption',plannedDay:'',state:'ready'});
 assert.equal(social.status,201);
 const route='/api/social/'+post+'/youtube',payload={version:1,confirm:true,privacy:'public',madeForKids:false,syntheticMedia:true};
 assert.equal((await req(route,payload,'POST',origin,false)).status,401);
 assert.equal((await req(route,payload,'POST','https://other.invalid')).status,403);
 assert.equal((await req(route,payload)).status,409);
 await consent('upload','auth-code-upload-fixture');
 const states=await req('/api/channels/'+id+'/youtube',undefined,'GET');
 assert.equal((await states.json()).uploadGranted,true);
 assert.equal((await req(route,{...payload,confirm:false})).status,400);
 assert.equal((await req(route,{...payload,version:2})).status,409);
 const sent=await req(route,payload);assert.equal(sent.status,200,await sent.clone().text());
 assert.deepEqual((await sent.json()).upload,{status:'uploaded',videoId:video,privacy:'public'});
 assert.equal((await req(route,payload)).status,409);
 assert.equal((await req('/api/channels/'+id+'/youtube',undefined)).status,200);
 console.log('Mock HTTP upload: exact channel, separate grant, auth, origin, consent, version, public receipt, duplicate rejection and preserved read access passed.');
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>{server?.kill();rmSync(data,{force:true,recursive:true});});
