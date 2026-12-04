import {homedir} from 'node:os';
import {join} from 'node:path';
import {Obs,configuration} from './agent.mjs';
import {runLocalLayout} from './layout-local.mjs';

const [verb,format,brand,title,byline]=process.argv.slice(2);
if(!['prepare','activate'].includes(verb)||!['vertical','landscape'].includes(format)){
 console.error('Nutzung: node layout-cli.mjs prepare|activate vertical|landscape [Kanal] [Titel] [Namenszeile]');
 process.exit(2);
}
let obs;
try{
 process.loadEnvFile(join(homedir(),'.config','videomaker-obs','agent.env'));
 const cfg=configuration();
 obs=new Obs(cfg.local,cfg.password);
 const result=await runLocalLayout(obs,{format,brand,title,byline,activate:verb==='activate'});
 console.log(JSON.stringify(result));
}catch(error){
 console.error(error.code==='EEXIST'?'Ein Layout-Vorgang läuft oder wurde unterbrochen.':'OBS-Layout: '+error.message);
 process.exitCode=1;
}finally{
 obs?.close();
}
