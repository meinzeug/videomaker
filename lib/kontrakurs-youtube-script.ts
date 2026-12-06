/** Kontrakurs YouTube defaults. Other channels and existing drafts are unchanged. */
export function isKontrakursYouTube(channel:{name:string;platform:string}|null|undefined):boolean {
 return !!channel&&channel.name.toLowerCase().replace(/[^a-z0-9]/g,'')==='kontrakurs'&&channel.platform.trim().toLowerCase()==='youtube';
}

export function youtubeFramingDirection(first:boolean,last:boolean):string {
 const intro=first?'Starte mit einem kurzen thematischen Aufhänger (ein bis zwei kurze Sätze), direkt danach mit der gesprochenen Begrüßung Moin, hier ist Kontrakurs. Erst danach kommt die Einordnung.':'Setze ohne neue Begrüßung und ohne erneuten Aufhänger am vorherigen Teil an.';
 const outro=last?'Beende den Sprechertext selbst mit einer knappen thematischen Schlussfolgerung, einer konkreten Frage zum Thema mit Einladung zum Kommentieren, dann einem natürlichen Aufruf zum Liken, Abonnieren und Aktivieren der Glocke. Ganz zuletzt eine kurze hörbare Verabschiedung. Keine weiteren Absätze nach der Verabschiedung. Begrüße genau einmal am Anfang, nicht erneut im Fazit. Jede Aufforderung kommt höchstens einmal vor.':'Kein Fazit, keine Aufforderung zum Liken, Kommentieren oder Abonnieren und keine Verabschiedung in diesem Teil.';
 return `YouTube-Form für Kontrakurs: ${intro} ${outro} Verankere Pointe und Aussagen im Faktenblatt. Gib Prognosen, Erwartungen und Beispiele ausdrücklich der jeweiligen Quelle zu; formuliere aus einer Möglichkeit kein Versprechen, auch nicht im Aufhänger. Falls es um eine geheime Wahl geht: Sitze sind keine sicheren Stimmen. Aus Spekulationen werden weder Gewissheiten noch Drohungen, auch nicht im Titel oder Thumbnail. Stil, Länge und konkrete Formulierungen folgen dem Thema und den ausdrücklichen Nutzervorgaben.`;
}

const greeting='Moin, hier ist Kontrakurs.';
const brandedGreeting=/\b(?:Moin\s*[,!.]?\s*(?:hier ist|[Ww]illkommen bei)\s+Kontra[ -]?kurs|Willkommen bei Kontra[ -]?kurs)(?:[.!?]+|[ \t]*[–—-][ \t]*)/giu;
const endingPatterns=[
 /\b(?:lik(?:e|en|t|ed|et)|daumen (?:hoch|nach oben|da))\b/iu,
 /\b(?:komment(?:ar\w*|ier\w*))\b/iu,
 /\b(?:abonn\w*|abo)\b/iu,
 /\bglocke\b[^.!?\n]{0,60}\b(?:aktiv|klick|anklick)\w*|\b(?:aktiv|klick|anklick)\w*[^.!?\n]{0,60}\bglocke\b/iu,
];
const goodbye=/(?:\b(?:tschüss|ciao|bis bald|bis dann|bis demnächst|bis zum nächsten mal)\b|\bmacht[’']?s gut\b|\bwir sehen uns (?:beim nächsten mal|im nächsten video)\b)[.!?]*$/iu;
const noGreeting=/\b(?:ohne\s+(?:eine?\s+)?|kein(?:e|en|er)?\s+)(?:Begrüßung|Intro)\b/iu;
const noOutro=/\b(?:ohne\s+(?:eine?\s+)?|kein(?:e|en|er)?\s+)(?:Verabschiedung|Outro|Abspann|CTA|Call.to.Action|Handlungsaufforderung)\b/iu;

const months=/^\s+(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|\d{1,2}\.\d{2,4}\b)/iu;
function sentenceStops(text:string) {
 return [...text.matchAll(/[.!?…](?=\s|$)/gu)].filter(match=>!(
  match[0]==='.'&&/\b\d{1,2}$/u.test(text.slice(0,match.index))&&months.test(text.slice(match.index+1))
 ));
}

export function completeKontrakursYouTubeScript(script:string,overrides=''):string {
 let result=script.trim();
 if(!result)return script;
 if(!noGreeting.test(overrides)){
  const openings=[...result.matchAll(brandedGreeting)].filter(match=>!/[„“”"»«]/u.test((result[match.index-1]??'')+(result[match.index+match[0].length]??'')));
  const opener=openings.find(match=>{
   const intro=result.slice(0,match.index);
   const count=sentenceStops(intro).length;
   return match.index<=230&&count>=1&&count<=2;
  });
  for(const entry of openings.toReversed()){
   if(entry===opener)continue;
   const before=result.slice(0,entry.index),after=result.slice(entry.index+entry[0].length);
   const next=after.replace(/^ +/u,'');
   const continuation=/[–—-]\s*$/u.test(entry[0])?next.replace(/^\p{Ll}/u,letter=>letter.toUpperCase()):next;
   result=before+continuation;
  }
  result=result.trim();
  if(!opener){
   const boundary=sentenceStops(result).find(stop=>stop.index<230);
   const at=boundary?.index===undefined?0:boundary.index+1;
   result=[result.slice(0,at).trim(),greeting,result.slice(at).trim()].filter(Boolean).join('\n\n');
  }
 }
 if(!noOutro.test(overrides)){
  const end=result.slice(-400);
  const bye=end.match(goodbye);
  const actions=['lass ein Like da','schreib deine Meinung in die Kommentare','abonniere Kontrakurs','aktiviere die Glocke']
   .filter((_,index)=>!endingPatterns[index].test(end));
  if(actions.length){
   // Move any existing final goodbye behind missing actions, preserving its wording.
   const lastSentence=bye&&result.match(/(?:^|(?<=[.!?…])\s+)([^.!?…]*[.!?…]*)$/u);
   const removable=lastSentence&&/^(?:tschüss\b|ciao\b|bis\b|macht[’']?s gut\b|wir sehen uns\b)/iu.test(lastSentence[1].trim());
   if(removable)result=result.slice(0,lastSentence!.index).trimEnd();
   const question=actions.includes('schreib deine Meinung in die Kommentare')&&!end.includes('?')?'Was ist für euch der entscheidende Punkt? ':'';
   const phrase=actions.length===1?actions[0]:`${actions.slice(0,-1).join(', ')} und ${actions.at(-1)}`;
   result+=`\n\n${question}${phrase[0].toUpperCase()+phrase.slice(1)}. ${removable?lastSentence![1].trim():'Bis zum nächsten Mal. Tschüss!'}`;
  }else if(!bye)result+='\n\nBis zum nächsten Mal. Tschüss!';
 }
 return result;
}
