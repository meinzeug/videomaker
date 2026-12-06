import {test} from 'node:test';
import assert from 'node:assert/strict';
import {completeKontrakursYouTubeScript as finish,isKontrakursYouTube} from '../lib/kontrakurs-youtube-script.ts';
test('moves a late channel greeting and keeps a tailored outro',()=>{
 const outro='Was sagt ihr dazu? Schreibt es in die Kommentare. Lasst ein Like da, abonniert uns und aktiviert die Glocke. Tschüss!';
 const script='Der Streit geht weiter. Fest steht bislang nur der Termin. Am Dienstag entscheidet der Landtag. Moin, hier ist Kontrakurs. Weiter geht es erst danach.\n\n'+outro;
 const result=finish(script);
 assert.match(result,/^Der Streit geht weiter\.\s+Moin, hier ist Kontrakurs\./);
 assert.equal(result.split('Moin, hier ist Kontrakurs').length,2);
 assert.ok(result.endsWith(outro));
 assert.equal(finish(result),result);
});
test('retains explicit no-intro and no-outro requirements',()=>{
 const input='Kurze Einordnung.';
 assert.equal(finish(input,'Ohne Begrüßung und ohne Outro.'),input);
});
test('adds only missing call to action, before existing goodbye',()=>{
 const result=finish('Ein Aufhänger. Moin, hier ist Kontrakurs. Like da lassen, bitte kommentieren und abonnieren. Ciao!');
 assert.match(result,/Aktiviere die Glocke\. Ciao!$/);
 assert.equal(result.match(/Ciao/g).length,1);
 assert.equal(result.match(/Like/g).length,1);
});
test('scopes to Kontrakurs on YouTube only',()=>{
 assert.equal(isKontrakursYouTube({name:'Kontra-Kurs',platform:'YouTube'}),true);
 assert.equal(isKontrakursYouTube({name:'Kontrakurs',platform:'tiktok'}),false);
 assert.equal(isKontrakursYouTube({name:'Zeitkante',platform:'youtube'}),false);
 assert.equal(isKontrakursYouTube(null),false);
});

test('live regression: drops repeated greeting and recognizes natural Like and bell variants',()=>{
 const script='Die Wahl ist geheim. Die Nervosität nicht. Moin, hier ist Kontrakurs. Drei Sätze zur Einordnung. Moin, hier ist Kontrakurs – was findet ihr daran wichtig? Wenn ihr das seht, liked, abonniert und klickt die Glocke. Bis zum nächsten Mal.';
 const result=finish(script);
 assert.equal((result.match(/Moin, hier ist Kontrakurs/g)||[]).length,1);
 assert.match(result,/Einordnung\. Was findet ihr daran wichtig\?/);
 assert.match(result,/liked, abonniert und klickt die Glocke\.\s+Schreib deine Meinung in die Kommentare\. Bis zum nächsten Mal\.$/);
 assert.equal(finish(result),result);
});

test('live regression: a Daumen da is a like and Bis dann remains the sole farewell',()=>{
 const script='Ein Auftakt. Moin, hier ist Kontrakurs. Ein belegter Punkt. Wie seht ihr das? Lasst einen Daumen da, abonniert den Kanal und aktiviert die Glocke. Bis dann.';
 const result=finish(script);
 assert.match(result,/Lasst einen Daumen da, abonniert den Kanal und aktiviert die Glocke\.\s+Schreib deine Meinung in die Kommentare\. Bis dann\.$/);
 assert.equal(result.includes('Like'),false);
 assert.equal(finish(result),result);
});

test('live regression: falls back after the first full sentence, not inside a date',()=>{
 const script='Die Reform soll zum 1. Januar beginnen. Die Einigung fehlt noch.';
 const result=finish(script);
 assert.match(result,/^Die Reform soll zum 1\. Januar beginnen\.\s+Moin, hier ist Kontrakurs\./);
 assert.equal(finish(result),result);
});
