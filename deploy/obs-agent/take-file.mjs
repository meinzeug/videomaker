import {constants} from 'node:fs';
import {open,realpath} from 'node:fs/promises';
import {basename,dirname,extname,isAbsolute,join,normalize} from 'node:path';

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const maxRecordingBytes=1024n*1024n*1024n;
const containers=new Set(['.mkv','.mp4','.webm']);
const invalid=()=>new Error('OBS-Take-Datei nicht eindeutig oder nicht zulässig.');

function canonicalAbsolute(value) {
 return typeof value==='string' && isAbsolute(value) && normalize(value)===value &&
  value.length<=4096 && !value.includes('\0') && !value.endsWith('/');
}

export function takeDirectory(root,takeId) {
 if(!canonicalAbsolute(root)||typeof takeId!=='string'||!uuid.test(takeId))throw invalid();
 return join(root,takeId);
}

// Only use with a locally generated, exclusively owned take and this take's StopRecord response.
// A path by itself is not proof of OBS recording ownership. No guessing, scanning or uploading.
export async function inspectStoppedTake(root,takeId,outputPath,{maxBytes=maxRecordingBytes}={}) {
 const expected=takeDirectory(root,takeId);
 if(process.platform!=='linux'||typeof maxBytes!=='bigint'||maxBytes<1n||maxBytes>maxRecordingBytes||
  !canonicalAbsolute(outputPath)||dirname(outputPath)!==expected||
  !containers.has(extname(outputPath).toLowerCase()))throw invalid();

 let directory;
 let recording;
 try {
  if(await realpath(expected)!==expected)throw invalid();
  directory=await open(expected,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
  const fdPath='/proc/self/fd/'+directory.fd;
  const dirStat=await directory.stat({bigint:true});
  if(await realpath(fdPath)!==expected || dirStat.uid!==BigInt(process.getuid()) || (dirStat.mode&0o077n)!==0n)throw invalid();
  const entry=fdPath+'/'+basename(outputPath);
  recording=await open(entry,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const stats=await recording.stat({bigint:true});
  if(!stats.isFile()||stats.uid!==dirStat.uid||stats.nlink!==1n||stats.size<1n||stats.size>maxBytes||
   await realpath('/proc/self/fd/'+recording.fd)!==outputPath)throw invalid();
  const result={container:extname(outputPath).slice(1).toLowerCase(),size:Number(stats.size),handle:recording};
  recording=undefined; // Caller owns this exact descriptor and must close it.
  return result;
 } catch {
  throw invalid(); // Do not leak local paths into agent acknowledgements or logs.
 } finally {
  try {await recording?.close();} finally {await directory?.close();}
 }
}
