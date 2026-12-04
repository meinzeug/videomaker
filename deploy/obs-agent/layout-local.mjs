import {randomUUID} from 'node:crypto';
import {closeSync,mkdirSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {provisionLayout} from './provision-layout.mjs';

export async function runLocalLayout(obs,options){
 const dir=join(homedir(),'.config','videomaker-obs'), ownership=join(dir,'layout-ownership.json'), lock=join(dir,'layout-provision.lock');
 mkdirSync(dir,{recursive:true,mode:0o700});
 const fd=openSync(lock,'wx',0o600);
 try{
  return await provisionLayout((name,data)=>obs.request(name,data),{
   ...options,
   loadOwnership:()=>{
    try{const data=JSON.parse(readFileSync(ownership,'utf8'));if(!Array.isArray(data)||!data.every(x=>typeof x==='string'))throw Error('Layout-Registrierung beschädigt.');return data;}
    catch(e){if(e.code==='ENOENT')return [];throw e;}
   },
   storeOwnership:names=>{
    const temp=join(dir,'.layout-'+randomUUID());
    try{writeFileSync(temp,JSON.stringify(names)+'\n',{mode:0o600,flag:'wx'});renameSync(temp,ownership);}
    finally{try{unlinkSync(temp);}catch{}}
   }
  });
 }finally{
  closeSync(fd);unlinkSync(lock);
 }
}
