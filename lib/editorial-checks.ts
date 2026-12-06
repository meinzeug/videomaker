import type { Finding } from './research.ts';

const months=['januar','februar','märz','april','mai','juni','juli','august','september','oktober','november','dezember'];
const datePattern=/\b(0?[1-9]|[12]\d|3[01])\.\s*(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)(?:\s+((?:19|20)\d{2}))?\b/giu;
type Day={month:number;day:number;year?:number};
export type EditorialEvidence={text:string;quelle:string;ungeprueft?:boolean};
const sentences=(text:string)=>text.split(/[\r\n]+|(?<=[!?])\s+|(?<=[\p{L})])\.\s+(?=[\p{Lu}])/u);
const ordinal=['ersten','zweiten','dritten','vierten','fünften','sechsten','siebten','achten','neunten','zehnten','elften','zwölften','dreizehnten','vierzehnten','fünfzehnten','sechzehnten','siebzehnten','achtzehnten','neunzehnten','zwanzigsten','einundzwanzigsten','zweiundzwanzigsten','dreiundzwanzigsten','vierundzwanzigsten','fünfundzwanzigsten','sechsundzwanzigsten','siebenundzwanzigsten','achtundzwanzigsten','neunundzwanzigsten','dreißigsten','einunddreißigsten'];
const spelled=new RegExp('\\b('+ordinal.join('|')+')\\s+('+months.join('|')+')(?:\\s+((?:19|20)\\d{2}))?\\b','giu');
const coded=/(?<!\d)(0?[1-9]|[12]\d|3[01])\.(0?[1-9]|1[012])\.(?:((?:19|20)\d{2})\b|(?!\d))/gu;
const dates=(text:string):Day[]=>[
 ...[...text.matchAll(datePattern)].map(m=>({day:Number(m[1]),month:months.indexOf(m[2].toLocaleLowerCase('de-DE'))+1,year:m[3]?Number(m[3]):undefined})),
 ...[...text.matchAll(spelled)].map(m=>({day:ordinal.indexOf(m[1].toLocaleLowerCase('de-DE'))+1,month:months.indexOf(m[2].toLocaleLowerCase('de-DE'))+1,year:m[3]?Number(m[3]):undefined})),
 ...[...text.matchAll(coded)].map(m=>({day:Number(m[1]),month:Number(m[2]),year:m[3]?Number(m[3]):undefined})),
];
const dayEqual=(a:Day,b:Day)=>a.month===b.month&&a.day===b.day&&(!a.year||!b.year||a.year===b.year);
function authoritativeDates(items:ReadonlyArray<EditorialEvidence>){
 return items.flatMap(item=>{
  if(item.ungeprueft)return [];
  try{
   const url=new URL(item.quelle);
   if(url.protocol!=='https:'||!['bundesrat.de','www.bundesrat.de'].includes(url.hostname))return [];
  }catch{return [];}
  return sentences(item.text).flatMap(sentence=>/\b(?:Plenarsitzung|Bundesrat|Sitzung)\b/iu.test(sentence)?dates(sentence):[]);
 });
}
/** A press report alone cannot verify the exact day of a Bundesrat sitting. Treat a date before or after a separate announcement as unverified, not necessarily incorrect. */
export function hasUnverifiedFederalCouncilDate(text:string,evidence:ReadonlyArray<EditorialEvidence>){
 const formal=sentences(text).flatMap(sentence=>/\bBundesrat(?:s(?:sitzung|termin)?)?\b/iu.test(sentence)?dates(sentence):[]);
 if(!formal.length)return false;
 const verified=authoritativeDates(evidence);
 return formal.some(date=>!verified.some(value=>dayEqual(date,value)));
}
const localeNumber=(n:string)=>Number(n.replace(/\./g,'').replace(',','.'));
const votePercents=(text:string)=>[...text.matchAll(/\b(\d{1,3}(?:,\d{1,2})?)\s*(?:Prozent\b|%)/giu)];
export function disputedVoteShares(findings:unknown):number[]{
 if(!Array.isArray(findings))return [];
 const numbers=new Set<number>();
 for(const finding of findings.slice(0,12)){
  if(!finding||typeof finding.claim!=='string'||typeof finding.explanation!=='string')continue;
  const text=finding.claim+' '+finding.explanation;
  if(inconsistentVoteShare(text))numbers.add(localeNumber(votePercents(text)[0][1]));
 }
 return [...numbers];
}
export function usesDisputedVoteShare(text:string,values:readonly number[]){
 return !!values.length&&sentences(text).some(sentence=>/(?:stimm|parteitag|delegiert|votum|votier)/iu.test(sentence)&&votePercents(sentence).some(match=>values.includes(localeNumber(match[1]))));
}
/** Only compare an unambiguous single percentage with an explicit single votes/total pair. */
export function inconsistentVoteShare(text:string){
 const percentages=votePercents(text);
 const counts=[...text.matchAll(/\b(\d[\d.]*)\s+von\s+(\d[\d.]*)\s*(?:abgegebenen\s+)?(?:Stimmen|Delegierten|Abstimmenden)\b/giu)];
 if(percentages.length!==1||counts.length!==1)return false;
 const [,a,b]=counts[0], wins=localeNumber(a),total=localeNumber(b), percent=localeNumber(percentages[0][1]);
 if(!Number.isSafeInteger(wins)||!Number.isSafeInteger(total)||wins<0||total<1||wins>total||percent>100)return false;
 const places=percentages[0][1].split(',')[1]?.length??0;
 return Math.abs(wins*100/total-percent)>0.5*10**(-places)+1e-8;
}
export function flagUnconfirmedFindings(findings:ReadonlyArray<Finding>,sources:ReadonlyArray<{url:string;text:string;status:string}>):Finding[]{
 const retrieved=new Map(sources.filter(source=>source.status==='retrieved'&&source.text.trim()).map(s=>[s.url,s.text]));
 return findings.map(finding=>{
  if(finding.assessment!=='belegt')return finding;
  const evidence=finding.source_urls.flatMap(quelle=>{const text=retrieved.get(quelle);return text?[{text,quelle}]:[];});
  let note='';
  if(inconsistentVoteShare(finding.claim+' '+finding.explanation))note='Prozentwert und genannte Stimmenzahl passen rechnerisch nicht zusammen. Bezugsgröße vor der Verwendung klären.';
  else if(hasUnverifiedFederalCouncilDate(finding.claim,evidence))note='Der konkrete Bundesratstermin ist durch keinen abrufbaren Beleg des Bundesrats bestätigt.';
  else if(!evidence.length)note='Zu diesem Befund konnte kein verknüpfter Originaltext ausgelesen werden.';
  return note?{...finding,assessment:'offen',explanation:finding.explanation+' Prüfhinweis: '+note}:finding;
 });
}
