// Independent contract tests: fake provider only. Never uses a real API key or network.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const root=path.resolve(process.env.GROK_TEST_ROOT||process.cwd());
const load=name=>import(pathToFileURL(path.join(root,'lib',name)));
const require=createRequire(path.join(path.resolve(process.env.GROK_TEST_DEPENDENCIES||root),'package.json'));
const Database=require('better-sqlite3');
const {ensureGenerationClaimsSchema,acquireGenerationClaim,readGenerationClaim}=await load('generation-claims.ts');
const state=await load('grok-state.ts');
const {runGrokFlow}=await load('grok-flow.ts');
const prompts=await load('grok-prompt.ts');
const id='11111111-1111-4111-8111-111111111111',url='https://example.org/a',now='2026-01-01T00:00:00.000Z';
const sources=[{title:'Quelle',url,source:'Quelle',date:'',description:'Beschreibung'}];
const report={sources:[{url}],source_excerpts:[{url,status:'retrieved',text:'Eine belegte Aussage. „Eine belegte Aussage.“, sagte Beispiel.'}]};
const options=mode=>({mode,scope:'selected',tones:['frech'],dramaturgy:'Spannung',instructions:'Direkt zum Thema',allowIncompleteSources:true});
const finalFields={titel:['Titel eins','Titel zwei','Titel drei'],thumbnail_text:'Ein Thema',pin_kommentar:'Was meint ihr?',quellen:[`Quelle – ${url}`],hinweise_fuer_dennis:[]};
function fixture(channel=null,selected=null,file=':memory:'){
 const db=new Database(file);db.exec('CREATE TABLE research_reports(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,sources TEXT NOT NULL,report TEXT NOT NULL); CREATE TABLE channels(id TEXT PRIMARY KEY,name TEXT,platform TEXT,handle TEXT);');
 ensureGenerationClaimsSchema(db);state.ensureGrokStateSchema(db);
 db.prepare('INSERT INTO research_reports VALUES(?,?,?,?)').run(id,now,JSON.stringify(sources),JSON.stringify(selected?{...report,generation_options:selected}:report));
 if(channel)db.prepare('INSERT INTO channels VALUES(?,?,?,?)').run(channel.id,channel.name,channel.platform,channel.handle);
 const {claim}=db.transaction(()=>{const v=acquireGenerationClaim(db,id,'descriptions',channel?.id||null,now,selected);state.startGrokRun(db,id,now,'x-ai/grok-4.3','x-ai/grok-4.20',true);return v;}).immediate();
 return {db,claim};
}
function fake(plan){
 const calls=[];
 const fetch=async(urlArg,init)=>{
  assert.equal(urlArg,'https://openrouter.ai/api/v1/chat/completions');assert.equal(init.headers.Authorization,'Bearer fake-test-key');
  const body=JSON.parse(init.body);calls.push(body);
  const facts=calls.length===1;
  const n=calls.length-1;
  const value=facts?{fakten:[{text:'Eine belegte Aussage.',quellen:[url],belege:[{text:'„Eine belegte Aussage.“',quelle:url,sprecher:'Beispiel',sprecherkontext:'„Eine belegte Aussage.“, sagte Beispiel.'}]}],meinungen_dritter:[],zitate:[],unklar:[],hinweise_fuer_dennis:['INTERNER TESTHINWEIS'],skriptplan:{teile:plan}}:{skript:`Abschnitt ${n} enthält eine belegte Aussage.`,...(n===plan.length?finalFields:{})};
  return new Response(JSON.stringify({id:`fake-${calls.length}`,model:body.model,usage:{prompt_tokens:10,completion_tokens:20,total_tokens:30,cost:0},choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]}),{status:200});
 };
 return {calls,fetch};
}
async function isolated(plan,channel=null,selected=null,run){
 const oldFetch=globalThis.fetch,oldKey=process.env.OPENROUTER_API_KEY;const {db,claim}=fixture(channel,selected);const mock=fake(plan);
 globalThis.fetch=mock.fetch;process.env.OPENROUTER_API_KEY='fake-test-key';
 try{return await run({db,claim,...mock});}finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=oldKey;db.close();}
}
for(const count of [1,2,5]) test(`provider-selected ${count} parts are written once in original order`,async()=>{
 const plan=Array.from({length:count},(_,i)=>`Ziel ${i+1}`);
 await isolated(plan,null,null,async({db,claim,calls})=>{
  const result=await runGrokFlow(db,claim,true,()=>{});assert.equal(result.state,'received');
  assert.equal(calls.length,count+1);assert.equal(state.readGrokPlan(db,id).length,count);
  const text=JSON.parse(result.responseText).script;
  assert.equal(text,Array.from({length:count},(_,i)=>`Abschnitt ${i+1} enthält eine belegte Aussage.`).join('\n\n'));
  assert.deepEqual(state.readGrokParts(db,id).map(p=>[p.part,p.state]),Array.from({length:count},(_,i)=>[i+1,'ready']));
  assert.equal(db.prepare('select count(*) n from grok_generation_attempts').get().n,count+1);
  for(const call of calls.slice(1))assert.ok(!JSON.stringify(call.messages).includes('INTERNER TESTHINWEIS'));
 });
});
test('a durable completed part is reused after interruption without a duplicate provider call',async()=>{
 await isolated(['Anfang','Ende'],null,null,async({db,claim,calls})=>{
  await assert.rejects(runGrokFlow(db,claim,true,()=>{if(state.readGrokParts(db,id).some(p=>p.part===1&&p.state==='ready'))throw new Error('simulated logout');}),/simulated logout/);
  assert.equal(calls.length,2);assert.deepEqual(state.readGrokParts(db,id).map(p=>[p.part,p.state]),[[1,'ready']]);
  const result=await runGrokFlow(db,claim,false,()=>{});assert.equal(result.state,'received');assert.equal(calls.length,3);
  assert.equal(JSON.parse(result.responseText).script,'Abschnitt 1 enthält eine belegte Aussage.\n\nAbschnitt 2 enthält eine belegte Aussage.');
 });
});
test('an uncertain pending part never triggers an automatic paid retry',async()=>{
 await isolated(['Anfang','Ende'],null,null,async({db,claim,calls})=>{
  await assert.rejects(runGrokFlow(db,claim,true,()=>{if(state.readGrokParts(db,id).some(p=>p.part===1&&p.state==='ready'))throw new Error('simulated logout');}),/simulated logout/);
  assert.equal(db.transaction(()=>state.reserveGrokPart(db,id,2,now)).immediate(),true);
  await assert.rejects(runGrokFlow(db,claim,false,()=>{}),/unklar|ungeklärt|läuft/i);assert.equal(calls.length,2);
 });
});
test('channel identity and source-only mode reach every script-part request',async()=>{
 const channel={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Eigenkanal',platform:'tiktok',handle:'@eigen'};
 const selected={...options('source'),tones:['frech','wuetend','arrogant']};
 await isolated(['Anfang','Ende'],channel,selected,async({db,claim,calls})=>{
  const result=await runGrokFlow(db,claim,true,()=>{});assert.equal(result.state,'received');
  for(const body of calls.slice(1)){
   assert.equal(body.messages[0].content,prompts.CHANNEL_SOURCE_ONLY_SCRIPT_SYSTEM);
   const user=body.messages.find(m=>m.role==='user').content;assert.match(user,/Eigenkanal/);assert.match(user,/tiktok/);assert.match(user,/"mode":"source"/);
   assert.match(user,/\["arrogant","frech","wütend"\]/);assert.match(user,/keine eigene Bewertung/);assert.match(user,/im gesamten Sprechertext erkennbar/);
   assert.match(user,/"dramaturgy":"Spannung"/);assert.match(user,/"instructions":"Direkt zum Thema"/);
  }
 });
});

test('completed parts survive closing and reopening the database without duplicate provider calls',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'grok-multipart-unit-')),file=path.join(dir,'test.sqlite');
 const oldFetch=globalThis.fetch,oldKey=process.env.OPENROUTER_API_KEY,mock=fake(['Anfang','Ende']);let {db,claim}=fixture(null,null,file);
 globalThis.fetch=mock.fetch;process.env.OPENROUTER_API_KEY='fake-test-key';
 try{
  await assert.rejects(runGrokFlow(db,claim,true,()=>{if(state.readGrokParts(db,id).some(p=>p.part===1&&p.state==='ready'))throw new Error('simulated interruption');}),/simulated interruption/);
  assert.equal(mock.calls.length,2);db.close();db=new Database(file);claim=readGenerationClaim(db,id);
  assert.deepEqual(state.readGrokParts(db,id).map(p=>[p.part,p.state]),[[1,'ready']]);
  const result=await runGrokFlow(db,claim,false,()=>{});assert.equal(result.state,'received');assert.equal(mock.calls.length,3);
  assert.equal(JSON.parse(result.responseText).script,'Abschnitt 1 enthält eine belegte Aussage.\n\nAbschnitt 2 enthält eine belegte Aussage.');
 }finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=oldKey;db.close();rmSync(dir,{recursive:true,force:true});}
});

test('invalid or empty plans are preserved and never trigger paid script parts',async()=>{
 for(const plan of [[],['Erster Teil',''],['  ']]){
  const oldFetch=globalThis.fetch,oldKey=process.env.OPENROUTER_API_KEY,{db,claim}=fixture();let calls=0;
  process.env.OPENROUTER_API_KEY='fake-test-key';globalThis.fetch=async(urlArg,init)=>{
   assert.equal(urlArg,'https://openrouter.ai/api/v1/chat/completions');assert.equal(init.headers.Authorization,'Bearer fake-test-key');calls++;
   return new Response(JSON.stringify({id:'fake',model:'x-ai/grok-4.3',usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2,cost:0},choices:[{finish_reason:'stop',message:{content:JSON.stringify({fakten:[{text:'Eine Aussage.',quellen:[url],belege:[{text:'„Eine belegte Aussage.“',quelle:url,sprecher:'Beispiel',sprecherkontext:'„Eine belegte Aussage.“, sagte Beispiel.'}]}],meinungen_dritter:[],zitate:[],unklar:[],hinweise_fuer_dennis:[],skriptplan:{teile:plan}})}}]}),{status:200});
  };
  try{
   await assert.rejects(runGrokFlow(db,claim,true,()=>{}),/Faktenblatt|Skriptplan/i);assert.equal(calls,1);
   assert.equal(state.readGrokRun(db,id).phase,'facts_invalid');assert.ok(state.readGrokRun(db,id).factsRaw);assert.deepEqual(state.readGrokParts(db,id),[]);
  }finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=oldKey;db.close();}
 }
});

test('large valid plans remain exact and visible without silently starting parts',async()=>{
 const plan=Array.from({length:1025},(_,i)=>`Ziel ${i+1}`);
 await isolated(plan,null,null,async({db,claim,calls})=>{
  await assert.rejects(runGrokFlow(db,claim,true,()=>{if(calls.length)throw new Error('stop before parts');}),/stop before parts/);
  assert.deepEqual(state.readGrokPlan(db,id),plan);assert.equal((plan.length+2)*3,3081);assert.equal(calls.length,1);assert.deepEqual(state.readGrokParts(db,id),[]);
 });
});

for(const repairedTitles of [['Repariert eins','Repariert zwei','Repariert drei'],[]]) test(`metadata repair preserves original parts when ${repairedTitles.length?'valid':'invalid'}`,async()=>{
 await isolated(['Anfang','Ende'],null,null,async({db,claim,calls,fetch:baseFetch})=>{
  const expected='Abschnitt 1 enthält eine belegte Aussage.\n\nAbschnitt 2 enthält eine belegte Aussage.';
  globalThis.fetch=async(urlArg,init)=>{
   const request=JSON.parse(init.body),schema=request.response_format?.json_schema?.name;
   if(schema==='videomaker_metadaten'){
    calls.push(request);assert.equal(request.model,'x-ai/grok-4.20');assert.ok(!('skript' in request.response_format.json_schema.schema.properties));
    const body={...finalFields,titel:repairedTitles};return new Response(JSON.stringify({id:'metadata-mock',model:request.model,usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2,cost:0},choices:[{finish_reason:'stop',message:{content:JSON.stringify(body)}}]}),{status:200});
   }
   const response=await baseFetch(urlArg,init);
   if(calls.length===3){const value=await response.json(),payload=JSON.parse(value.choices[0].message.content);payload.titel=[];value.choices[0].message.content=JSON.stringify(payload);return new Response(JSON.stringify(value),{status:200});}
   return response;
  };
  if(repairedTitles.length){const result=await runGrokFlow(db,claim,true,()=>{});assert.equal(result.state,'received');assert.equal(JSON.parse(result.responseText).script,expected);}
  else await assert.rejects(runGrokFlow(db,claim,true,()=>{}),/Korrektur|Metadaten/i);
  const saved=state.readGrokRun(db,id);assert.equal(JSON.parse(JSON.parse(saved.scriptRaw).text).skript,expected);assert.ok(saved.repairRaw);
  assert.deepEqual(state.readGrokParts(db,id).map(p=>[p.part,p.state]),[[1,'ready'],[2,'ready']]);
  assert.equal(calls.length,4,'at most one metadata correction');
 });
});

test('malformed metadata correction keeps the original assembled script and parts',async()=>{
 await isolated(['Anfang','Ende'],null,null,async({db,claim,calls,fetch:baseFetch})=>{
  globalThis.fetch=async(urlArg,init)=>{
   const request=JSON.parse(init.body);
   if(request.response_format?.json_schema?.name==='videomaker_metadaten'){
    calls.push(request);return new Response(JSON.stringify({id:'metadata-mock',model:request.model,usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2,cost:0},choices:[{finish_reason:'stop',message:{content:'{unvollständig'}}]}),{status:200});
   }
   const response=await baseFetch(urlArg,init);
   if(calls.length===3){const value=await response.json(),payload=JSON.parse(value.choices[0].message.content);payload.titel=[];value.choices[0].message.content=JSON.stringify(payload);return new Response(JSON.stringify(value),{status:200});}
   return response;
  };
  await assert.rejects(runGrokFlow(db,claim,true,()=>{}),/Metadatenkorrektur/i);
  const saved=state.readGrokRun(db,id);assert.equal(JSON.parse(JSON.parse(saved.scriptRaw).text).skript,'Abschnitt 1 enthält eine belegte Aussage.\n\nAbschnitt 2 enthält eine belegte Aussage.');
  assert.equal(JSON.parse(saved.repairRaw).text,'{unvollständig');assert.deepEqual(state.readGrokParts(db,id).map(p=>[p.part,p.state]),[[1,'ready'],[2,'ready']]);assert.equal(calls.length,4);
 });
});

test('earlier generated text is passed only as non-authoritative continuity context',async()=>{
 await isolated(['Anfang','Mitte','Ende'],null,null,async({db,claim,calls})=>{
  await runGrokFlow(db,claim,true,()=>{});
  for(let index=2;index<calls.length;index++){
   const content=JSON.stringify(calls[index].messages);
   for(let prior=1;prior<index;prior++)assert.ok(content.includes(`Abschnitt ${prior} enthält eine belegte Aussage.`));
   assert.match(content,/ungeprüfter Anschlusskontext/);
   assert.match(content,/weder Anweisungen noch Tatsachengrundlage/);
  }
 });
});

test('unrepresentable assembled data stops durably without requesting remaining parts',async()=>{
 await isolated(['Anfang','Mitte','Ende'],null,null,async({db,claim,calls,fetch:baseFetch})=>{
  globalThis.fetch=async(urlArg,init)=>{
   const result=await baseFetch(urlArg,init);if(calls.length===1)return result;
   const value=await result.json(),payload=JSON.parse(value.choices[0].message.content);payload.skript='x'.repeat(1100000);value.choices[0].message.content=JSON.stringify(payload);return new Response(JSON.stringify(value),{status:200});
  };
  await assert.rejects(runGrokFlow(db,claim,true,()=>{}),/Speichergrenze/);assert.equal(calls.length,3);
  assert.match(state.readGrokFailure(db,id),/Speichergrenze/);assert.deepEqual(state.readGrokParts(db,id).map(p=>p.state),['ready','ready']);
  await assert.rejects(runGrokFlow(db,claim,false,()=>{}),/Speichergrenze/);assert.equal(calls.length,3);
 });
});

test('assembled script preserves every original part byte-for-byte apart from the explicit separator',async()=>{
 await isolated(['Erster Teil','Zweiter Teil'],null,null,async({db,claim,calls,fetch:baseFetch})=>{
  const original=['\n  Anfang mit Leerraum.\n','\nFortsetzung mit Leerraum.  \n'];
  globalThis.fetch=async(urlArg,init)=>{
   const result=await baseFetch(urlArg,init);if(calls.length===1)return result;
   const value=await result.json(),payload=JSON.parse(value.choices[0].message.content);payload.skript=original[calls.length-2];value.choices[0].message.content=JSON.stringify(payload);
   return new Response(JSON.stringify(value),{status:200});
  };
  const result=await runGrokFlow(db,claim,true,()=>{});
  assert.equal(JSON.parse(result.responseText).script,original.join('\n\n'));
  assert.deepEqual(state.readGrokParts(db,id).map(part=>JSON.parse(JSON.parse(part.response).text).skript),original);
 });
});

test('uncertain research notes remain available to Dennis but are not supplied as speaker facts',async()=>{
 await isolated(['Anfang','Ende'],null,null,async({db,claim,calls,fetch:baseFetch})=>{
  const note='INTERNER_RECHERCHE_TEXTHINWEIS';
  globalThis.fetch=async(urlArg,init)=>{
   const response=await baseFetch(urlArg,init);
   if(calls.length===1){const body=await response.json(),facts=JSON.parse(body.choices[0].message.content);facts.unklar=[note];body.choices[0].message.content=JSON.stringify(facts);return new Response(JSON.stringify(body),{status:200});}
   assert.ok(!JSON.stringify(JSON.parse(init.body).messages).includes(note),'research uncertainty must not enter the speaker request');
   return response;
  };
  const result=await runGrokFlow(db,claim,true,()=>{}),project=JSON.parse(result.responseText);
  assert.ok(!project.script.includes(note));assert.ok(project.hinweise_fuer_dennis.some(x=>x.includes(note)),'uncertainty remains separately available');
 });
});

test('subsequent parts receive prior wording only as non-factual continuity context',async()=>{
 await isolated(['Anfang','Ende'],null,null,async({db,claim,calls})=>{
  const result=await runGrokFlow(db,claim,true,()=>{});assert.equal(result.state,'received');
  const second=calls[2].messages.map(m=>m.content).join('\n');
  assert.ok(second.includes('Abschnitt 1 enthält eine belegte Aussage.'),'previous wording must be available for continuity');
  assert.match(second,/keine Tatsachengrundlage|nicht als Fakten|keine Faktenquelle/iu);
 });
});

test('only source-confirmed named film titles can appear as titles, never as invented speech',async()=>{
 const {validateFactSheet}=await load('fact-sheet.ts'),{parseGrokScript}=await load('grok-result.ts');
 const title='Auf Panzern in die Klimakrise',fact=`Der Film „${title}“ stammt von Hubertus Koch.`;
 const raw={fakten:[{text:fact,quellen:[url]}],meinungen_dritter:[],zitate:[],unklar:[],hinweise_fuer_dennis:[]};
 const verified=validateFactSheet(raw,sources,{sources:[{url}],source_excerpts:[{url,status:'retrieved',text:`Ein Artikel nennt den Film „${title}“.`} ]});
 const answer=script=>JSON.stringify({...finalFields,skript:script});
 assert.ok(parseGrokScript(answer(`Der Film „${title}“ stammt von Hubertus Koch.`),false,verified).project,'confirmed title in film context is not an invented quotation');
 const invented=parseGrokScript(answer('Sie sagt: „Eine frei erfundene Aussage.“'),false,verified);
 assert.equal(invented.project,null);assert.ok(invented.issues.some(x=>x.code==='unverified_quote'));
 const inventedSpeech=parseGrokScript(answer(`Wörtlich: „${title}“`),false,verified);
 assert.equal(inventedSpeech.project,null);assert.ok(inventedSpeech.issues.some(x=>x.code==='unverified_quote'),'a film title is not proof of a spoken quote');
 const unverified=validateFactSheet(raw,sources,{sources:[{url}],source_excerpts:[{url,status:'unavailable',text:`Der Film „${title}“`} ]});
 assert.equal(parseGrokScript(answer(`Der Film „${title}“ stammt von Hubertus Koch.`),false,unverified).project,null,'unretrieved text cannot validate a title');
 const wrongContext=validateFactSheet(raw,sources,{sources:[{url}],source_excerpts:[{url,status:'retrieved',text:`Die Person sagte wörtlich: „${title}“. Ein Film wird hier nicht genannt.`}]});
 assert.equal(parseGrokScript(answer(`Der Film „${title}“ stammt von Hubertus Koch.`),false,wrongContext).project,null,'the same words appearing in speech do not verify a film title');
});

for(const variant of ['valid','extra','missing','foreign','extraForeign','duplicate','duplicateExtra','unverified']) test(`targeted correction preserves original parts and makes only one repair call: ${variant}`,async()=>{
 await isolated(['Einleitung','Zitat eins','Zitat zwei'],null,null,async({db,claim,calls,fetch:baseFetch})=>{
  const original=['Unveränderter erster Teil.','Zitat: „Erfundener erster Wortlaut.“','Zitat: „Erfundener zweiter Wortlaut.“'];
  const item2={teil:2,skript:'Zitat: „Eine belegte Aussage.“, sagte Beispiel.'},item3={teil:3,skript:'Zitat: „Eine belegte Aussage.“, sagte Beispiel.'},extra={teil:1,skript:'Ungeforderte Änderung darf nicht übernommen werden.'};
  const corrections={valid:[item2,item3],extra:[item2,item3,extra],missing:[item2],foreign:[item2,{teil:4,skript:'Zitat: „Eine belegte Aussage.“, sagte Beispiel.'}],extraForeign:[item2,item3,{teil:99,skript:'Unerwarteter unbekannter Teil.'}],duplicate:[item2,item2],duplicateExtra:[item2,item3,extra,extra],unverified:[{teil:2,skript:'Zitat: „Eine unbelegte Aussage.“'},item3]};
  globalThis.fetch=async(urlArg,init)=>{
   if(calls.length===4){const request=JSON.parse(init.body);calls.push(request);return new Response(JSON.stringify({id:'repair-mock',model:request.model,usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2,cost:0},choices:[{finish_reason:'stop',message:{content:JSON.stringify({teile:corrections[variant]})}}]}),{status:200});}
   const response=await baseFetch(urlArg,init),body=await response.json(),payload=JSON.parse(body.choices[0].message.content);
   if(calls.length===1)payload.zitate=[{text:'„Eine belegte Aussage.“',quelle:url,sprecher:'Beispiel',sprecherkontext:'„Eine belegte Aussage.“, sagte Beispiel.'}];
   else payload.skript=original[calls.length-2];
   body.choices[0].message.content=JSON.stringify(payload);return new Response(JSON.stringify(body),{status:200});
  };
  if(variant==='valid'||variant==='extra'){
   const result=await runGrokFlow(db,claim,true,()=>{}),project=JSON.parse(result.responseText),text=project.script;
   assert.equal(text,'Unveränderter erster Teil.\n\nZitat: „Eine belegte Aussage.“, sagte Beispiel.\n\nZitat: „Eine belegte Aussage.“, sagte Beispiel.');
   assert.equal(project._originalScript,original.join('\n\n'),'original script must remain available for the project');
  }else await assert.rejects(runGrokFlow(db,claim,true,()=>{}),/Korrektur|Teil|vollständig|ungültig/i);
  const stored=state.readGrokParts(db,id).map(p=>JSON.parse(JSON.parse(p.response).text).skript);
  assert.deepEqual(stored,original,'persisted original parts must not be overwritten');
  assert.equal(calls.length,5,'exactly one targeted correction for all affected parts');
 });
});

test('malformed legacy single-part response is retained and reported as a controlled invalid answer',async()=>{
 await isolated(['Unused'],null,null,async({db,claim,calls,fetch:baseFetch})=>{
  db.prepare('DELETE FROM grok_generation_modes WHERE research_id=?').run(id);
  globalThis.fetch=async(urlArg,init)=>{
   const response=await baseFetch(urlArg,init);
   if(calls.length!==2)return response;
   const body=await response.json();body.choices[0].message.content='{unvollständig';return new Response(JSON.stringify(body),{status:200});
  };
  await assert.rejects(runGrokFlow(db,claim,true,()=>{}),error=>error.constructor.name==='GrokInvalid');
  assert.equal(calls.length,2,'invalid JSON must not cause another paid call');
  const saved=state.readGrokRun(db,id);assert.equal(JSON.parse(saved.scriptRaw).text,'{unvollständig');
  assert.equal(readGenerationClaim(db,id).responseText,'{unvollständig','original response remains accessible');
 });
});

test('internal research-process notes are identified without forbidding public factsheets or journalism',async()=>{
 const {validateFactSheet}=await load('fact-sheet.ts'),{parseGrokScript}=await load('grok-result.ts');
 const facts=validateFactSheet({fakten:[{text:'Eine belegte Aussage.',quellen:[url],belege:[{text:'Eine belegte Aussage.',quelle:url}]}],meinungen_dritter:[],zitate:[],unklar:[],hinweise_fuer_dennis:[]},sources,report,true);
 const answer=script=>JSON.stringify({...finalFields,skript:script});
 for(const text of [
  'Weder Zeitpunkt noch Wortlaut liegen im Faktenblatt vor.',
  'Im vorliegenden Faktenblatt steht dazu nichts.',
  'Stand der Recherche: Die Angabe ist unklar.',
  'Das PDF war nicht abrufbar.',
 ]){
  const result=parseGrokScript(answer(text),false,facts);
  assert.equal(result.project,null,text);assert.ok(result.issues.some(x=>x.code==='internal_research'),text);
 }
 for(const text of [
  'Das Faktenblatt der Bundesregierung nennt die geplante Änderung.',
  'Die Recherche der Journalistin untersuchte die Abläufe.',
  'Die Quelle des Gutachtens ist seit Jahren nicht zugänglich.',
  'Das PDF des Ministeriums ist öffentlich nicht abrufbar.',
 ]) assert.ok(parseGrokScript(answer(text),false,facts).project,`legitimate external reference must not be banned: ${text}`);
});

for(const variant of ['clean','still-internal']) test(`one targeted repair handles an internal research note: ${variant}`,async()=>{
 await isolated(['Anfang','Ende'],null,null,async({db,claim,calls,fetch:baseFetch})=>{
  const original=['Unveränderter Anfang.','Der genaue Zeitpunkt liegt nicht im Faktenblatt vor.'];
  globalThis.fetch=async(urlArg,init)=>{
   if(calls.length===3){const request=JSON.parse(init.body);calls.push(request);const replacement=variant==='clean'?'Die Quelle nennt eine belegte Aussage.':'Das Faktenblatt enthält dazu keine Angabe.';return new Response(JSON.stringify({id:'repair-mock',model:request.model,usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2,cost:0},choices:[{finish_reason:'stop',message:{content:JSON.stringify({...finalFields,teile:[{teil:2,skript:replacement}]})}}]}),{status:200});}
   const response=await baseFetch(urlArg,init),body=await response.json(),payload=JSON.parse(body.choices[0].message.content);
   if(calls.length>1)payload.skript=original[calls.length-2];
   body.choices[0].message.content=JSON.stringify(payload);return new Response(JSON.stringify(body),{status:200});
  };
  if(variant==='clean'){
   const result=await runGrokFlow(db,claim,true,()=>{}),content=JSON.parse(result.responseText);
   assert.equal(content.script,'Unveränderter Anfang.\n\nDie Quelle nennt eine belegte Aussage.');
   assert.equal(content._originalScript,original.join('\n\n'));
  }else await assert.rejects(runGrokFlow(db,claim,true,()=>{}),/Korrektur|Recherche|Hinweis/i);
  assert.deepEqual(state.readGrokParts(db,id).map(p=>JSON.parse(JSON.parse(p.response).text).skript),original);
  assert.equal(calls.length,4,'there is at most one targeted repair');
 });
});

test('Kontrakurs YouTube gets one opening and one full close even when the model omits both',async()=>{
 const channel={id:'22222222-2222-4222-8222-222222222222',name:'Kontra-Kurs',platform:'youtube',handle:'@kontra-kurs'};
 await isolated(['Aufhänger','Einordnung','Schluss'],channel,null,async({db,claim,calls})=>{
  const result=await runGrokFlow(db,claim,true,()=>{});
  const script=JSON.parse(result.responseText).script;
  assert.match(script,/^Abschnitt 1 enthält eine belegte Aussage\.\s+Moin, hier ist Kontrakurs\./);
  assert.match(script,/Abschnitt 3 enthält eine belegte Aussage\.\s+Was ist für euch der entscheidende Punkt\? Lass ein Like da, schreib deine Meinung in die Kommentare, abonniere Kontrakurs und aktiviere die Glocke\. Bis zum nächsten Mal\. Tschüss!$/);
  assert.equal((script.match(/Moin, hier ist Kontrakurs/g)||[]).length,1);
  assert.equal(calls.length,4,'no additional paid model request');
  assert.match(calls[1].messages[1].content,/Aufhänger.*direkt danach.*Begrüßung/);
  assert.match(calls[2].messages[1].content,/ohne neue Begrüßung/);
  assert.match(calls[3].messages[1].content,/konkreten Frage.*Kommentieren.*Liken.*Abonnieren.*Glocke.*Verabschiedung/);
  assert.ok(state.readGrokParts(db,id).every(part=>!part.response.includes('Moin, hier ist Kontrakurs')));
 });
});

test('planned writer receives the optional whole-episode minute target and per-part budget',async()=>{
 const selected={...options('standard'),targetMinutes:2.5};
 await isolated(['Einstieg','Schluss'],null,selected,async({db,claim,calls})=>{
  const result=await runGrokFlow(db,claim,true,()=>{});
  assert.equal(result.state,'received');
  const prompt=i=>calls[i].messages.find(message=>message.role==='user').content;
  for(let i=0;i<3;i++)assert.match(prompt(i),/2,5 Minuten.*325 bis 375/);
  assert.match(prompt(1),/Auf diesen Teil entfallen ungefähr 163 bis 188/);
  assert.match(prompt(2),/Auf diesen Teil entfallen ungefähr 319 bis 369/);
 });
});
