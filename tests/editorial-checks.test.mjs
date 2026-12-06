import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flagUnconfirmedFindings,hasUnverifiedFederalCouncilDate,inconsistentVoteShare,disputedVoteShares,usesDisputedVoteShare} from '../lib/editorial-checks.ts';
import {parseGrokScript} from '../lib/grok-result.ts';
const news='https://tagesschau.de/bericht';
const official='https://www.bundesrat.de/de/plenum';
const wrong='Abstimmung im Bundestag nächste Woche, Bundesrat am 20. Dezember.';
const right='Der Bundesrat hat eine Sitzung für den 18. Dezember angekündigt.';
const evidence=[{text:'Die nächste Plenarsitzung findet am 18. Dezember 2026 statt.',quelle:official}];
test('does not trust an exact Federal Council date from a press report; validates date against official wording',()=>{
 assert.equal(hasUnverifiedFederalCouncilDate(wrong,[{text:wrong,quelle:news},...evidence]),true);
 assert.equal(hasUnverifiedFederalCouncilDate(right,evidence),false);
 assert.equal(hasUnverifiedFederalCouncilDate('Bis 20.12. muss im Bundesrat alles klar sein.',evidence),true);
 assert.equal(hasUnverifiedFederalCouncilDate('Am zwanzigsten Dezember tagt der Bundesrat.',evidence),true);
 assert.equal(hasUnverifiedFederalCouncilDate('Die Sitzung des Bundesrats beginnt am achtzehnten Dezember.',evidence),false);
 assert.equal(hasUnverifiedFederalCouncilDate(right,[{...evidence[0],quelle:'https://bundesrat.de.other.example/a'}]),true);
 assert.equal(hasUnverifiedFederalCouncilDate('Am 20. Dezember ist Interview geplant. Der Bundesrat wird später beraten.',[]),false);
});
test('checks comparable votes; does not invent a denominator or interfere with reasonable rounding',()=>{
 assert.equal(inconsistentVoteShare('55,8 Prozent (438 von 795 Stimmen)'),true);
 assert.equal(inconsistentVoteShare('55,1 Prozent (438 von 795 abgegebenen Stimmen)'),false);
 assert.equal(inconsistentVoteShare('55 Prozent (438 von 795 Delegierten)'),false);
 assert.equal(inconsistentVoteShare('55,8 Prozent sprachen dafür, 40 Prozent dagegen.'),false);
 const disputed=disputedVoteShares([{claim:'55,8 Prozent stimmten dafür',explanation:'438 von 795 abgegebenen Stimmen'}]);
 assert.deepEqual(disputed,[55.8]);
 assert.equal(usesDisputedVoteShare('Beim Parteitag stimmten 55,8 Prozent dafür.',disputed),true);
 assert.equal(usesDisputedVoteShare('Der Umsatz stieg um 55,8 Prozent.',disputed),false);
});
test('marks unconfirmed research claims open rather than deleting the audit context',()=>{
 const find=(claim,explanation,source_urls)=>({claim,explanation,source_urls,assessment:'belegt'});
 const cases=[find(wrong,'Eine Zeitangabe.',[news]),find(right,'Plenartermin.',[official]),find('55,8 Prozent','438 von 795 Stimmen',[news]),find('Eine Angabe','Ohne zugänglichen Originaltext',['https://other.invalid/a'])];
 const reviewed=flagUnconfirmedFindings(cases,[{url:news,status:'retrieved',text:wrong},...evidence.map(e=>({url:e.quelle,status:'retrieved',text:e.text}))]);
 assert.deepEqual(reviewed.map(f=>f.assessment),['offen','belegt','offen','offen']);
 assert.equal(reviewed[0].claim,wrong);
});
test('does not let an unconfirmed date escape through title, thumbnail, script or pin',()=>{
 const facts={fakten:[{text:right,quellen:[official],belege:evidence}],meinungen_dritter:[],zitate:[],unklar:[],hinweise_fuer_dennis:[],zitatSprecherpflicht:true};
 const base={titel:['A','B','C'],skript:right,thumbnail_text:'Steuerthema',pin_kommentar:'Was meinst du?',quellen:[],hinweise_fuer_dennis:[]};
 assert.ok(parseGrokScript(JSON.stringify(base),false,facts).project);
 for(const key of ['titel','skript','thumbnail_text','pin_kommentar']){
  const wrongValue=key==='titel'?[wrong,'B','C']:wrong;
  assert.ok(parseGrokScript(JSON.stringify({...base,[key]:wrongValue}),false,facts).issues.some(i=>i.code==='editorial_review'));
 }
});
test('an exact secondary quote does not keep a disputed date or vote share in the evidence supplied to the writer',async()=>{
 const {validateFactSheet}=await import('../lib/fact-sheet.ts');
 const vote='55,8 Prozent der Delegierten stimmten dafür.';
 const source={url:news,status:'retrieved',text:'Mehr als zwei Vorhaben wurden öffentlich debattiert. '+wrong+' '+vote};
 const valid='Mehr als zwei Vorhaben wurden öffentlich debattiert.';
 const candidate=text=>({text,quellen:[news],belege:[{text,quelle:news}]});
 const sheet=validateFactSheet({fakten:[candidate(valid),candidate(wrong),candidate(vote)],meinungen_dritter:[],zitate:[],unklar:[],hinweise_fuer_dennis:[]},[{url:news}],{source_excerpts:[source],findings:[{claim:vote,explanation:'438 von 795 abgegebenen Stimmen'}]},true);
 assert.deepEqual(sheet.fakten.map(f=>f.text),[valid]);
 assert.deepEqual(sheet.disputedVoteShares,[55.8]);
 assert.equal(sheet.unklar.length,2);
});
