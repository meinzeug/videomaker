/** Build first; this fixture needs an explicitly supplied safe Chromium binary and playwright-core. */
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {spawn}=require('node:child_process');
const {createServer}=require('node:net');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {resolve,join}=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.OBS_TEST_BROWSER_MODULE||'playwright-core');
const root=resolve(__dirname,'..'),data=mkdtempSync(join(tmpdir(),'vm-project-prompter-'));
const token=randomBytes(32).toString('hex'),password=randomBytes(18).toString('hex'),generation=randomUUID();
let server,browser;
async function until(fn){for(let i=0;i<60;i++){try{const x=await fn();if(x)return x;}catch{}await delay(200);}throw Error('Zeitlimit im Teleprompter-Test');}
(async()=>{
 const port=await new Promise((ok,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});});
 const origin='http://127.0.0.1:'+port;
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{
  cwd:root,env:{...process.env,VIDEOMAKER_PUBLIC_ORIGIN:origin,ADMIN_PASSWORD:password,SESSION_SECRET:randomBytes(32).toString('hex'),
   DATA_DIR:data,OBS_AGENT_TOKEN:token,OBS_PROJECT_UPLOAD_ENABLED:'1',OBS_PROJECT_CAPTURE_ENABLED:'1'},stdio:['ignore','ignore','inherit']});
 await until(async()=> (await fetch(origin+'/api/health')).ok);
 let cookie;
 async function call(path,body,headers={}){
  const res=await fetch(origin+path,{method:body===undefined?'GET':'POST',
   headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},
   body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(4500)});
  assert.ok(res.ok,'HTTP '+res.status);
  return res;
 }
 const login=await call('/api/login',{password});
 cookie=login.headers.get('set-cookie').split(';',1)[0];
 const project=await(await call('/api/projects',{title:'Probedreh im Teleprompter',script:'Nur Testbild und Testton.',thumbnail:'',broll:[],sources:[]})).json();
 const beat=(isolatedReady,report=null)=>call('/api/obs/agent/project-take',{generation,isolatedReady,report},{Authorization:'Bearer '+token}).then(r=>r.json());
 await beat(true);
 browser=await chromium.launch({executablePath:process.env.OBS_TEST_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1180,height:820}});
 const pivot=cookie.indexOf('=');
 await page.context().addCookies([{url:origin,name:cookie.slice(0,pivot),value:cookie.slice(pivot+1)}]);
 await page.goto(origin);
 await page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('button',{name:'Meine Skripte'}).click();
 await page.getByRole('button',{name:/Probedreh im Teleprompter/}).click();
 await page.getByRole('button',{name:'Teleprompter öffnen'}).click();
 const controls=page.getByRole('region',{name:'OBS-Projektaufnahme'});
 await controls.getByRole('button',{name:'Projektaufnahme starten'}).click();
 const started=(await beat(true)).next;
 assert.equal(started.type,'start');assert.equal(started.projectId,project.id);
 assert.equal(await page.getByText('Jetzt sprechen',{exact:true}).count(),0);
 await beat(false,{type:'started',id:started.id,projectId:project.id});
 await page.getByText('Jetzt sprechen',{exact:true}).waitFor();
 await controls.getByRole('button',{name:'Projektaufnahme stoppen'}).click();
 assert.deepEqual((await beat(false)).next,{type:'stop',id:started.id,projectId:project.id});
 await page.getByText('Jetzt sprechen',{exact:true}).waitFor({state:'hidden'});
 console.log('Browser: Skript gewählt, exklusiver OBS-Auftrag, Sprechsignal erst nach Bestätigung, gezielter Stopp.');
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.kill();rmSync(data,{force:true,recursive:true});});
