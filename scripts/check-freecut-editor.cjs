/** Run against a staged Next build and pinned FreeCut assets. No production data. */
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {spawn,execFileSync}=require('node:child_process');
const {createServer}=require('node:net');
const {mkdtempSync,readFileSync,rmSync,writeFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {resolve,join}=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.EDITOR_TEST_BROWSER_MODULE||'playwright-core');
const root=resolve(__dirname,'..'),data=mkdtempSync(join(tmpdir(),'vm-editor-test-'));
const password=randomBytes(18).toString('hex');
let server,browser;
async function until(fn){for(let i=0;i<80;i++){try{const x=await fn();if(x)return x;}catch{}await delay(200);}throw Error('Studio-Testserver konnte nicht gestartet werden');}
(async()=>{
 const port=await new Promise((ok,no)=>{const s=createServer();s.once('error',no);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});});
 const origin='http://127.0.0.1:'+port;
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{cwd:root,env:{...process.env,VIDEOMAKER_PUBLIC_ORIGIN:origin,ADMIN_PASSWORD:password,SESSION_SECRET:randomBytes(32).toString('hex'),DATA_DIR:data},stdio:['ignore','ignore','inherit']});
 await until(async()=> (await fetch(origin+'/api/health')).ok);
 let cookie;
 async function call(path,body,headers={}){
  const res=await fetch(origin+path,{method:body===undefined?'GET':'POST',
   headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},
   body:body===undefined||Buffer.isBuffer(body)?body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
  assert.ok(res.ok,'HTTP '+res.status+' '+await res.clone().text());return res;
 }
 const login=await call('/api/login',{password});cookie=login.headers.get('set-cookie').split(';',1)[0];
 const project=await(await call('/api/projects',{title:'FreeCut Kontrollskript',script:'Nur Testbild und Testton.',thumbnail:'',broll:[],sources:[]})).json();
 const fixture=join(data,'blue.mp4');
 execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=blue:s=360x640:r=30','-f','lavfi','-i','sine=frequency=440','-t','1.5','-threads','1','-c:v','libx264','-c:a','aac','-movflags','+faststart',fixture]);
 const source=readFileSync(fixture), recording=randomUUID();
 const endpoint='/api/projects/'+project.id+'/recordings';
 await call(endpoint,source,{'Content-Type':'video/mp4','X-Recording-Id':recording});
 browser=await chromium.launch({executablePath:process.env.EDITOR_TEST_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 console.log('Chromium gestartet.');
 const page=await browser.newPage({viewport:{width:1500,height:1010}});
 const bad=[];
 page.on('pageerror',err=>{bad.push(err.message);console.error(err.message);});
 page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text());});
 const pivot=cookie.indexOf('=');
 await page.context().addCookies([{url:origin,name:cookie.slice(0,pivot),value:cookie.slice(pivot+1)}]);
 await page.goto(origin);
 const nav=page.getByRole('navigation',{name:'Hauptnavigation'});
 await nav.getByRole('button',{name:'Videoeditor'}).click(); console.log((await page.locator('main').ariaSnapshot()).slice(0,2000));
 await page.locator('.vm-editor select').first().selectOption(project.id);
 await page.getByRole('button',{name:'Schnitt öffnen'}).click();
 const edit=page.locator('.vm-freecut-scope [role=application]');
 await edit.waitFor({timeout:20000});
 assert.ok(await nav.isVisible());
 assert.equal(await page.locator('.vm-editor iframe').count(),0);
 assert.equal(page.context().pages().length,1);
 assert.equal(new URL(page.url()).origin,origin);
 await page.getByRole('button',{name:'In Medien übernehmen'}).click();
 await page.getByText('Aufnahme im Medienbereich. Ziehe sie auf die Timeline.').waitFor({timeout:20000});
 await edit.getByText('Aufnahme-'+recording+'.mp4',{exact:true}).first().waitFor({timeout:10000});
 const media=edit.locator('[draggable=true]').filter({hasText:'Aufnahme-'+recording+'.mp4'}).first();
 const track=edit.locator('[data-track-section-scroll="video"] [data-track-id][data-timeline-drop-target=true]').first();
 const bounds=await track.boundingBox();
 assert.ok(bounds?.width>80 && bounds?.height>10,JSON.stringify(bounds));
 const drag=await page.evaluateHandle(()=>new DataTransfer());
 await media.dispatchEvent('dragstart',{dataTransfer:drag});
 const mouse={dataTransfer:drag,clientX:bounds.x+12,clientY:bounds.y+bounds.height/2};
 await track.dispatchEvent('dragenter',mouse);
 await track.dispatchEvent('dragover',mouse);
 await track.dispatchEvent('drop',mouse);
 await media.dispatchEvent('dragend',{dataTransfer:drag});
 console.log((await edit.locator('[role=toolbar]').first().ariaSnapshot()).slice(0,1200));
 await edit.locator('[role=toolbar]').first().getByText(/[1-9][0-9]* Clip/).waitFor({timeout:10000});
 await edit.getByRole('button',{name:'Exportieren',exact:true}).click();
 await page.getByRole('menuitem',{name:/Video exportieren/i}).click();
 const dialog=page.getByRole('dialog');
 await dialog.waitFor();
 await dialog.getByRole('button',{name:'Video exportieren',exact:true}).click();
 const saved=dialog.getByRole('button',{name:'Beim Skript speichern',exact:true});
 await saved.waitFor({timeout:30000}).catch(async error=>{
  console.error(await dialog.ariaSnapshot());
  throw error;
 });
 await saved.click();
 await dialog.getByText('Beim Skript gespeichert.',{exact:true}).waitFor({timeout:15000});
 await saved.click(); // same artifact must not create another recording
 const list=await(await call(endpoint)).json();
 assert.equal(list.recordings.length,2);
 const final=list.recordings.find(r=>r.id!==recording);
 assert.equal(final.mime,'video/mp4');
 const resultBytes=Buffer.from(await(await call(endpoint+'/'+final.id)).arrayBuffer());
 const target=join(data,'export.mp4');writeFileSync(target,resultBytes);
 const streams=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',target])).streams;
 assert.ok(streams.some(s=>s.codec_type==='video'&&s.width===1080&&s.height===1920));
 assert.ok(streams.some(s=>s.codec_type==='audio'));
 assert.deepEqual(Buffer.from(await(await call(endpoint+'/'+recording)).arrayBuffer()),source);
 await dialog.getByRole('button',{name:'Schließen',exact:true}).first().click();
 assert.deepEqual(bad,[]);
 await nav.getByRole('button',{name:'Übersicht'}).click();
 await edit.waitFor({state:'detached'});
 assert.ok(await nav.isVisible());
 console.log('FreeCut: echtes Projektmedium in nativer Timeline-Arbeitsfläche; gleiches Fenster, keine iframe-Seite.');
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.kill();rmSync(data,{force:true,recursive:true});});
