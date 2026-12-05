import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {inspectStoppedTake} from './take-file.mjs';

const invalid=()=>new Error('OBS-Take ist nicht stabil oder nicht im unterstützten Format.');
function uploadMime(container,prefix){
 // Only an early rejection filter. A full decode is not implied by the header.
 if(container==='mp4'&&prefix.length>=12&&prefix.toString('ascii',4,8)==='ftyp'&&prefix.readUInt32BE(0)>=16)return 'video/mp4';
 if(container==='webm'&&prefix.length>=36&&prefix.readUInt32BE(0)===0x1a45dfa3&&prefix.includes(Buffer.from([0x42,0x82,0x84,...Buffer.from('webm')])))return 'video/webm';
 throw invalid();
}
const sameFile=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.nlink===b.nlink&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
async function* chunks(handle,size){
 for(let offset=0;offset<size;){
  const chunk=Buffer.allocUnsafe(Math.min(64*1024,size-offset));
  const {bytesRead}=await handle.read(chunk,0,chunk.length,offset);
  if(!bytesRead)throw invalid();
  offset+=bytesRead;
  yield chunk.subarray(0,bytesRead);
 }
}

/**
 * Opens and seals a managed StopRecord result, without scanning or modifying files.
 * The caller must independently verify take ownership and pass this take's returned path.
 */
export async function sealStoppedTake(root,takeId,outputPath){
 const {container,size,handle}=await inspectStoppedTake(root,takeId,outputPath);
 try{
  const snapshot=await handle.stat({bigint:true});
  if(snapshot.size!==BigInt(size)||snapshot.nlink!==1n)throw invalid();
  const prefix=Buffer.alloc(Math.min(size,4096));
  const {bytesRead}=await handle.read(prefix,0,prefix.length,0);
  const mime=uploadMime(container,prefix.subarray(0,bytesRead));
  const digest=createHash('sha256');
  let seen=0;
  for await(const chunk of chunks(handle,size)){
   seen+=chunk.length;
   digest.update(chunk);
  }
  if(seen!==size||!sameFile(snapshot,await handle.stat({bigint:true})))throw invalid();
  return {
   seal:{mime,sha256:digest.digest('hex'),sizeBytes:size},
   async openBody(){
    // Same exact open handle; never follow a path on retry. The upload
    // service must also verify size and digest of every received retry.
    if(!sameFile(snapshot,await handle.stat({bigint:true})))throw invalid();
    return Readable.from(chunks(handle,size));
   },
   close:()=>handle.close(),
  };
 }catch{
  await handle.close();
  throw invalid();
 }
}
