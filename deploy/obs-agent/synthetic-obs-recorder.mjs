/** Synthetic-only fixture. Does not read the user's OBS config or external sources. */
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {access,lstat,mkdir,mkdtemp,realpath,readlink,writeFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {networkInterfaces} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {createInterface} from 'node:readline';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {Obs} from './agent.mjs';
import {takeDirectory} from './take-file.mjs';
import {sealStoppedTake} from './take-seal.mjs';
import {createObsTakePump} from './project-take-pump.mjs';

const script=fileURLToPath(import.meta.url);
const programs=['/usr/bin/unshare','/usr/bin/obs','/usr/bin/xvfb-run','/usr/sbin/ip','/usr/bin/ffmpeg'];
const fail=()=>Error('Isolierter OBS-Testrecorder nicht bestätigt.');
const timeout=(promise,ms)=>{
 let t;
 return Promise.race([promise,new Promise((_,no)=>{t=setTimeout(()=>no(fail()),ms);})]).finally(()=>clearTimeout(t));
};

async function prepare(workspace,takeId){
 const cfg=join(workspace,'config'),home=join(workspace,'home'),runtime=join(workspace,'runtime');
 const data=join(cfg,'obs-studio'),takes=join(workspace,'takes'),take=takeDirectory(takes,takeId);
 const profile=join(data,'basic/profiles/Fixture'),scenes=join(data,'basic/scenes'),ws=join(data,'plugin_config/obs-websocket');
 await Promise.all([profile,scenes,ws,home,runtime,take].map(v=>mkdir(v,{recursive:true,mode:0o700})));
 const ini='[General]\nFirstRun=true\n[Basic]\nProfile=Fixture\nProfileDir=Fixture\nSceneCollection=Fixture\nSceneCollectionFile=Fixture\n';
 const pass=randomBytes(24).toString('base64url');
 const put=(name,data)=>writeFile(name,data,{flag:'wx',mode:0o600});
 await Promise.all([
  put(join(cfg,'obs-studio','user.ini'),ini),put(join(cfg,'obs-studio','global.ini'),ini),
  put(join(profile,'basic.ini'),'[General]\nName=Fixture\n[Output]\nMode=Simple\n[SimpleOutput]\nFilePath='+take+'\nRecQuality=Small\nRecFormat2=hybrid_mp4\nRecEncoder=x264\n[Video]\nBaseCX=360\nBaseCY=640\nOutputCX=360\nOutputCY=640\nFPSType=0\nFPSCommon=30\n'),
  put(join(scenes,'Fixture.json'),JSON.stringify({name:'Fixture',current_scene:'Fixture',current_program_scene:'Fixture',scene_order:[{name:'Fixture'}],sources:[{name:'Fixture',id:'scene',versioned_id:'scene',settings:{items:[]},enabled:true}],groups:[],transitions:[]})),
  put(join(ws,'config.json'),JSON.stringify({server_enabled:true,server_port:4455,auth_required:true,server_password:pass,first_load:false}))
 ]);
 return {takes,env:{PATH:'/usr/bin:/usr/sbin:/bin:/sbin',HOME:home,XDG_CONFIG_HOME:cfg,XDG_RUNTIME_DIR:runtime,XDG_DATA_HOME:home,XDG_CACHE_HOME:home,XDG_STATE_HOME:home,
  PULSE_SERVER:'unix:'+join(workspace,'no-pulse'),PIPEWIRE_REMOTE:'no-pipewire',DBUS_SESSION_BUS_ADDRESS:'unix:path='+join(workspace,'no-bus'),
  LIBGL_ALWAYS_SOFTWARE:'1',VM_TEST_OBS_PASSWORD:pass,VM_TEST_OBS_WORK:workspace,VM_TEST_OUTER_NET:await readlink('/proc/self/ns/net')}};
}

async function makeTone(workspace,env,signal){
 await timeout(new Promise((resolve,reject)=>{
  const p=spawn('/usr/bin/ffmpeg',['-nostdin','-v','error','-n','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','3','-c:a','pcm_s16le',join(workspace,'tone.wav')],
   {env,signal,stdio:'ignore'});
  p.on('error',reject);p.on('close',code=>code===0?resolve():reject(fail()));
 }),4000);
}

export function createSyntheticObsRecorder(root){
 async function check(){
  try{
   if(process.platform!=='linux'||!isAbsolute(root)||await realpath(root)!==root)return false;
   const d=await lstat(root);
   if(!d.isDirectory()||d.uid!==process.getuid()||(d.mode&0o077)!==0)return false;
   await Promise.all(programs.map(p=>access(p)));
   return true;
  }catch{return false;}
 }
 return {isolated:true,ready:check,async start(scope,{signal}={}){
  if(!await check()||signal?.aborted)throw fail();
  const id=scope?.id;
  takeDirectory(root,id); // validate UUID before any file creation
  const workspace=await mkdtemp(join(root,'fixture-'));
  const {takes,env}=await prepare(workspace,id);
  await makeTone(workspace,env,signal);
  if(signal?.aborted)throw fail();
  const launch='ip link set lo up; test "$(ip -o link show | wc -l)" = 1; test -z "$(ip route show)"; exec xvfb-run -a "$@"';
  const child=spawn('/usr/bin/unshare',['--user','--map-root-user','--net','--fork','--kill-child','/bin/bash','-euc',launch,'fixture',process.execPath,script,'--synthetic-worker'],
   {env,detached:true,stdio:['pipe','pipe','ignore']});
  let childFault=false,ended=false,stopped=false;
  child.on('error',()=>{childFault=true;});
  child.stdin.on('error',()=>{childFault=true;});
  child.on('close',()=>{ended=true;});
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
  const log=lines[Symbol.asyncIterator]();
  const kill=sig=>{if(child.pid&&!ended)try{process.kill(-child.pid,sig);}catch{}};
  const abort=async()=>{
   signal?.removeEventListener('abort',cancel);
   kill('SIGTERM');
   await delay(350);
   kill('SIGKILL');
   lines.close();
  };
  const cancel=()=>{void abort();};
  signal?.addEventListener('abort',cancel,{once:true});
  async function message(ms){
   const {value,done}=await timeout(log.next(),ms);
   if(done||childFault||typeof value!=='string'||value.length>8192)throw fail();
   return JSON.parse(value);
  }
  try{
   if(signal?.aborted)throw fail();
   const result=await message(18000);
   if(result?.type!=='recording')throw fail();
   return {abort,async stop(){
    if(stopped||ended||signal?.aborted)throw fail();
    stopped=true;
    try{
     child.stdin.end('stop\n');
     const done=await message(10000);
     if(done?.type!=='stopped'||typeof done.path!=='string')throw fail();
     return await sealStoppedTake(takes,id,done.path);
    }finally{await abort();}
   }};
  }catch(e){await abort();throw e;}
 }};
}

export function createLocalSyntheticTakePump(options){
 const base=new URL(options.server);
 if(base.protocol!=='http:'||base.hostname!=='127.0.0.1'||base.username||base.password)throw Error('Synthetischer OBS-Recorder ist nur für lokale Tests.');
 return createObsTakePump({...options,recorder:createSyntheticObsRecorder(options.workspace)});
}

async function worker(){
 const workspace=process.env.VM_TEST_OBS_WORK,pass=process.env.VM_TEST_OBS_PASSWORD;
 if(!workspace||!isAbsolute(workspace)||await realpath(workspace)!==workspace||
  !/^[A-Za-z0-9_-]{32}$/.test(pass||'')||process.env.XDG_CONFIG_HOME!==join(workspace,'config')||
  process.env.XDG_RUNTIME_DIR!==join(workspace,'runtime')||!/^:\d+$/.test(process.env.DISPLAY||'')||
  !process.env.VM_TEST_OUTER_NET||await readlink('/proc/self/ns/net')===process.env.VM_TEST_OUTER_NET||
  Object.keys(networkInterfaces()).some(name=>name!=='lo'))throw fail();
 const logfile=createWriteStream(join(workspace,'test-obs.log'),{flags:'wx',mode:0o600});
 const obsProc=spawn('/usr/bin/obs',['--multi','--disable-shutdown-check','--profile','Fixture','--collection','Fixture','--scene','Fixture'],
  {stdio:['ignore','pipe','pipe']});
 obsProc.on('error',()=>{});
 obsProc.stdout.pipe(logfile,{end:false});obsProc.stderr.pipe(logfile,{end:false});
 const finish=()=>{obsProc.kill();logfile.end();};
 process.once('SIGTERM',()=>{finish();process.exit(143);});
 let obs;
 try{
  for(let i=0;i<30;i++){
   obs=new Obs('ws://127.0.0.1:4455',pass,1200);
   try{const state=await obs.snapshot();if(state.scene!=='Fixture'||state.recording||state.streaming)throw fail();break;}
   catch(e){obs.close();obs=null;if(i===29)throw e;await delay(400);}
  }
  if((await obs.request('GetProfileList')).currentProfileName!=='Fixture')throw fail();
  await obs.request('CreateInput',{sceneName:'Fixture',inputName:'Synthetic blue',inputKind:'color_source_v3',inputSettings:{color:0xffe86e1e,width:360,height:640},sceneItemEnabled:true});
  await obs.request('CreateInput',{sceneName:'Fixture',inputName:'Synthetic audio',inputKind:'ffmpeg_source',inputSettings:{is_local_file:true,local_file:join(workspace,'tone.wav'),looping:true},sceneItemEnabled:true});
  const waitState=async want=>{for(let i=0;i<30;i++){if((await obs.request('GetRecordStatus')).outputActive===want)return;await delay(120);}throw fail();};
  await obs.request('StartRecord');await waitState(true);
  console.log(JSON.stringify({type:'recording'}));
  const input=createInterface({input:process.stdin,crlfDelay:Infinity});
  try{
   const cmd=await timeout(input[Symbol.asyncIterator]().next(),90000);
   if(cmd.done||cmd.value!=='stop')throw fail();
   const result=await obs.request('StopRecord');await waitState(false);
   if(typeof result.outputPath!=='string'||(await obs.request('GetStreamStatus')).outputActive!==false)throw fail();
   console.log(JSON.stringify({type:'stopped',path:result.outputPath}));
  }finally{input.close();}
 }finally{obs?.close();finish();}
}

if(process.argv[2]==='--synthetic-worker'&&process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 worker().catch(()=>{process.exitCode=1;});
