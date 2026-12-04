/** Native OBS source layout. No browser plugin, network assets or camera access required. */
export const layoutFormats=Object.freeze({
 vertical:Object.freeze({key:'vertical',label:'Hochformat',width:1080,height:1920,inset:78,right:170,top:140,bottom:325}),
 landscape:Object.freeze({key:'landscape',label:'Querformat',width:1920,height:1080,inset:100,right:100,top:68,bottom:86}),
});
const font='DejaVu Sans';
const text=(value,max,fallback)=>{
 const cleaned=typeof value==='string'?value.normalize('NFC').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/gu,' ').trim():'';
 return Array.from(cleaned||fallback).slice(0,max).join('');
};
// OBS color sources use ABGR-packed integers.
export const obsColor=(r,g,b,a=255)=>(r+g*256+b*65536+a*16777216)>>>0;
const dark=obsColor(13,17,25), blue=obsColor(35,52,84), accent=obsColor(242,65,112), light=obsColor(252,249,250), muted=obsColor(213,217,227);
export function createLayout({format,brand,title,byline,role='moderation'}){
 if(!Object.hasOwn(layoutFormats,format))throw new Error('Unbekanntes Videomaker-Format.');
 if(!['moderation','intro','outro'].includes(role))throw new Error('Unbekannter Videomaker-Szenentyp.');
 const f=layoutFormats[format];
 const collection='Videomaker Studio · '+f.label;
 const sceneName=collection+' · '+({moderation:'Moderation',intro:'Intro',outro:'Outro'}[role]);
 const producer=text(brand,32,'VIDEOMAKER'), headline=text(title,format==='vertical'?55:78,'Dein Beitrag');
 const detail=text(byline,60,'Redaktion');
 const vertical=format==='vertical', anchor=f.height-f.bottom, box=Math.min(f.width-f.inset-f.right,vertical?820:1150);
 const stack=[];
 const color=(key,color,x,y,width,height)=>stack.push({name:sceneName+' / '+key,source:'color',settings:{color,width,height},x,y});
 const line=(key,value,size,x,y,width,height,options={})=>stack.push({name:sceneName+' / '+key,source:'text',settings:{text:value,color1:options.color||light,color2:options.color||light,font:{face:font,size,style:'Bold',flags:0},word_wrap:true,custom_width:width},x,y,width,height});
 if(role==='moderation'){
  color('Grundfläche',dark,0,0,f.width,f.height);
  color('Marke',accent,f.inset,f.top,12,52);
  line('Kanal',producer.toLocaleUpperCase('de-DE'),vertical?28:27,f.inset+27,f.top+6,box-32,44);
  color('Titelplatte',dark,f.inset,anchor-166,box,166);
  color('Titelleiste',accent,f.inset,anchor-166,10,166);
  line('Titel',headline,vertical?44:49,f.inset+32,anchor-148,box-56,102);
  line('Namenszeile',detail,vertical?26:27,f.inset+32,anchor-49,box-56,36,{color:muted});
 }else{
  color('Grundfläche',dark,0,0,f.width,f.height);
  color('Bühne',blue,f.inset,f.top+150,box,vertical?860:570);
  color('Kante',accent,f.inset,f.top+150,16,vertical?860:570);
  line('Kanal',producer.toLocaleUpperCase('de-DE'),vertical?35:38,f.inset+50,f.top+210,box-90,60,{color:muted});
  line('Titel',role==='intro'?headline:'Danke fürs Zuschauen',vertical?62:75,f.inset+50,f.top+(vertical?382:330),box-90,vertical?300:195);
  line('Absender',detail,vertical?30:34,f.inset+50,f.top+(vertical?913:642),box-90,55);
 }
 return {profile:collection,collection,sceneName,role,video:{baseWidth:f.width,baseHeight:f.height,outputWidth:f.width,outputHeight:f.height,fpsNumerator:30,fpsDenominator:1},stack};
}

export function nativeInputKind(source,available){
 const choices=source==='color'?['color_source_v3','color_source_v2','color_source']:
  source==='text'?['text_ft2_source_v2','text_ft2_source']:[];
 const result=choices.find(kind=>available.includes(kind));
 if(!result)throw new Error('OBS-Quelle nicht verfügbar: '+source);
 return result;
}
