/** Browser and Studio integration with fake Google responses; no external credentials or requests. */
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {spawn}=require('node:child_process');
const {createServer}=require('node:net');
const {mkdtempSync,writeFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {resolve,join}=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.CREATOR_TEST_BROWSER_MODULE||'playwright-core');
const root=resolve(__dirname,'..'),data=mkdtempSync(join(tmpdir(),'vm-youtube-test-'));
let server,browser;
(async()=>{
 const port=await new Promise((ok,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});});
 const origin='http://127.0.0.1:'+port,password=randomBytes(18).toString('hex'),scope='https://www.googleapis.com/auth/youtube.readonly';
 const fixture=join(data,'google-mock.cjs');
 writeFileSync(fixture,[
  "const original=globalThis.fetch;",
  "globalThis.fetch=(input,init)=>{const url=String(input);",
  "if(url==='https://oauth2.googleapis.com/token')return Promise.resolve(Response.json({access_token:'access-fixture-not-a-production-token',refresh_token:'refresh-fixture-never-returned-to-client',scope:"+JSON.stringify(scope)+"}));",
  "if(url.startsWith('https://www.googleapis.com/youtube/v3/channels?'))return Promise.resolve(Response.json({items:[{id:'UC'+'a'.repeat(22),snippet:{title:'Bestätigter Testkanal',customUrl:'@studio-test'}}]}));",
  "return original(input,init);};"
 ].join('\n'));
 server=spawn(process.execPath,['--require',fixture,'node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{cwd:root,env:{...process.env,VIDEOMAKER_PUBLIC_ORIGIN:origin,ADMIN_PASSWORD:password,SESSION_SECRET:randomBytes(32).toString('hex'),DATA_DIR:data,YOUTUBE_CLIENT_ID:'test-app.apps.googleusercontent.com',YOUTUBE_CLIENT_SECRET:'fixture-secret',YOUTUBE_CREDENTIAL_KEY:randomBytes(32).toString('hex')},stdio:['ignore','ignore','inherit']});
 let ok=false;
 for(let i=0;i<80;i++){if(await fetch(origin+'/api/health').then(r=>r.ok).catch(()=>false)){ok=true;break;}await delay(200);}
 assert.ok(ok);
 async function api(route,body,cookie,method='POST',host=origin){
  return fetch(origin+route,{method,headers:{Origin:host,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 }
 const anonymous=await api('/api/channels/youtube/start',{});
 assert.equal(anonymous.status,401);
 const login=await api('/api/login',{password});
 assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';',1)[0], idx=cookie.indexOf('=');
 const channel=await api('/api/channels',{name:'Kontrakurs Test',platform:'youtube',handle:'@studio-test'},cookie);
 assert.equal(channel.status,201);const {id}=await channel.json();
 assert.equal((await api('/api/channels/youtube/start',{channelId:id},cookie,'POST','https://other.invalid')).status,403);
 browser=await chromium.launch({executablePath:process.env.CREATOR_TEST_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1420,height:900}});
 await context.addCookies([{url:origin,name:cookie.slice(0,idx),value:cookie.slice(idx+1),httpOnly:true,sameSite:'Strict'}]);
 const page=await context.newPage();let oauthState='';
 await page.route('https://accounts.google.com/o/oauth2/v2/auth?*',async route=>{
  const provider=new URL(route.request().url()),callback=new URL(provider.searchParams.get('redirect_uri'));
  assert.equal(provider.searchParams.get('scope'),scope);
  assert.equal(provider.searchParams.get('code_challenge_method'),'S256');
  oauthState=provider.searchParams.get('state');
  callback.searchParams.set('state',oauthState);
  callback.searchParams.set('code','fictional-google-code');
  await route.fulfill({status:200,contentType:'text/html',body:'<a href="'+callback.toString().replaceAll('&','&amp;')+'">Fake Google consent</a>'});
 });
 await page.goto(origin+'/#channels');
 await page.getByRole('button',{name:'YouTube verbinden',exact:true}).click();
 await page.getByRole('link',{name:'Fake Google consent',exact:true}).click();
 await page.getByText('YouTube-Kanal verbunden.',{exact:true}).waitFor();
 await page.getByText('Bestätigter Testkanal · @studio-test',{exact:true}).waitFor();
 assert.equal(new URL(page.url()).hash,'#channels');
 assert.equal((await api('/api/channels/youtube/finish',{state:oauthState,code:'fictional-google-code'},cookie)).status,409);
 await page.getByRole('button',{name:'Verbindung prüfen',exact:true}).click();
 await page.getByRole('status').getByText('Google hat den verbundenen Kanal bestätigt.').waitFor();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Aus Videomaker trennen'}).click();
 await page.getByText('Verbindung aus dem Studio entfernt.',{exact:true}).waitFor();
 const status=await api('/api/channels/'+id+'/youtube',undefined,cookie,'GET');
 assert.deepEqual(await status.json(),{configured:true,connection:null,uploadEnabled:false,uploadGranted:false});
 console.log('Read-only consent return through Strict cookie, exact channel identity, replay block, refresh and disconnect verified with mock Google.');
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.kill();rmSync(data,{force:true,recursive:true});});
