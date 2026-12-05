import {randomUUID} from 'node:crypto';
import {lstat,rename,unlink,writeFile} from 'node:fs/promises';
import {isAbsolute,join,normalize} from 'node:path';

export const statusFilename='videomaker-obs-status.json';

// Optional status for the desktop tray, not an IPC or authorization mechanism.
export function makeStatusReporter(dir,now=Date.now,uid=process.getuid?.()){
 let last=null;
 return async function report(serverReachable,obsConnected){
  if(typeof dir!=='string'||!isAbsolute(dir)||normalize(dir)!==dir||uid===undefined||
    typeof serverReachable!=='boolean'||typeof obsConnected!=='boolean')return;
  const updatedAt=now();
  if(last?.serverReachable===serverReachable&&last?.obsConnected===obsConnected&&updatedAt-last.updatedAt<4000)return;
  let temp;
  try{
   const runtime=await lstat(dir);
   if(!runtime.isDirectory()||runtime.uid!==uid||(runtime.mode&0o077)!==0)return;
   temp=join(dir,'.vm-obs-status-'+randomUUID());
   const value={updatedAt,serverReachable,obsConnected};
   await writeFile(temp,JSON.stringify(value)+'\n',{mode:0o600,flag:'wx'});
   await rename(temp,join(dir,statusFilename));
   last=value;
  }catch{
   // No usable XDG runtime directory must not stop or change OBS control.
  }finally{if(temp)await unlink(temp).catch(()=>{});}
 };
}
