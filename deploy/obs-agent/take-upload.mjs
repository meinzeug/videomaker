const idPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const hashPattern=/^[0-9a-f]{64}$/;
const tokenPattern=/^[A-Za-z0-9_-]{43,128}$/;
const localHost=new Set(['127.0.0.1','[::1]','localhost']);
const containers=new Set(['video/mp4','video/webm']);
const maxBytes=1024**3;

/** Transport for a verified private take. Never scans files or follows redirects. */
export async function uploadSealedTake({server,token,projectId,takeId,source,request=fetch}){
 const base=new URL(server);
 if((base.protocol!=='https:'&&!(base.protocol==='http:'&&localHost.has(base.hostname)))||
  base.username||base.password||base.pathname!=='/'||base.search||base.hash||
  !tokenPattern.test(token||'')||!idPattern.test(projectId||'')||!idPattern.test(takeId||''))throw Error('Aufnahmeziel nicht zulässig.');
 const {mime,sizeBytes,sha256}=source?.seal||{};
 if(!containers.has(mime)||!Number.isSafeInteger(sizeBytes)||sizeBytes<1||sizeBytes>maxBytes||
  !hashPattern.test(sha256||'')||typeof source?.openBody!=='function')throw Error('Aufnahmenachweis nicht zulässig.');
 const url=new URL('/api/projects/'+projectId+'/recordings',base);
 const body=await source.openBody();
 try{
  const res=await request(url,{method:'POST',redirect:'error',duplex:'half',signal:AbortSignal.timeout(300000),
   headers:{Authorization:'Bearer '+token,'X-Videomaker-Obs-Take':'1','X-Recording-Id':takeId,
    'X-Content-Sha256':sha256,'Content-Type':mime,'Content-Length':String(sizeBytes)},body});
  if(!(res.status===200||res.status===201)){
   await res.body?.cancel().catch(()=>{});
   throw Error('Aufnahme nicht bestätigt (HTTP '+res.status+').');
  }
  // The actual server uses a small JSON receipt; bound any unexpected body.
  const reader=res.body?.getReader();
  if(!reader)throw Error('Aufnahmebeleg fehlt.');
  let count=0;const parts=[];
  try{
   for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    count+=value.byteLength;
    if(count>4096){await reader.cancel();throw Error('Aufnahmebeleg zu groß.');}
    parts.push(value);
   }
  }finally{reader.releaseLock();}
  const receipt=JSON.parse(Buffer.concat(parts).toString('utf8'));
  if(receipt?.id!==takeId||receipt.projectId!==projectId||receipt.sizeBytes!==sizeBytes||receipt.sha256!==sha256)
   throw Error('Aufnahmebeleg stimmt nicht überein.');
  return {id:takeId,projectId,sizeBytes,sha256};
 }finally{body?.destroy?.();}
}
