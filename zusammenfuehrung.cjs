'use strict';
// Regression tests call the actual merge functions extracted from production index.html.
// This prevents a second, divergent test implementation from masking production defects.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const crypto = webcrypto;
const enc = new TextEncoder(), dec = new TextDecoder();
const ITER = 600000;
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf('      const canon = v =>');
const end = html.indexOf('      const stamp=()=>', start);
assert(start >= 0 && end > start, 'Produktive Merge-Funktionen in index.html nicht gefunden');
const productionBlock = html.slice(start, end);
const cryptoStart = html.indexOf('      const ITER = 600000');
const cryptoEnd = html.indexOf('      const canon = v =>', cryptoStart);
assert(cryptoStart >= 0 && cryptoEnd > cryptoStart, 'Produktive Kryptofunktionen in index.html nicht gefunden');
const b64bytes = s => { const raw=atob(s); return Uint8Array.from(raw, c=>c.charCodeAt(0)); };
const bytes64 = b => { let raw=''; for(let i=0;i<b.length;i+=32768) raw+=String.fromCharCode(...b.subarray(i,i+32768)); return btoa(raw); };
const productionCrypto = new Function('crypto', `${html.slice(cryptoStart,cryptoEnd)}\nreturn {keyFor,decrypt,validate,encryptPackage};`)(crypto);
const production = new Function('b64bytes', `${productionBlock}\nreturn {canon,mergeArray,mergeObject,mergeDocuments,mergeData};`)(b64bytes);
const { mergeArray, mergeDocuments, mergeData } = production;
const { decrypt, encryptPackage } = productionCrypto;
const b64 = b => Buffer.from(b).toString('base64');
function inner(id, data, docs) { return {format:'Mein Begleiter – Geräteübertragung',formatVersion:2,datenstrukturVersion:'1.8',edition:'persoenlich',appVersion:'1.10.8',erstelltAm:new Date().toISOString(),sicherungsId:id,mitDokumenten:true,daten:data,dokumente:docs}; }
(async()=>{
  const pcPage=Buffer.from('PC-Dokumentinhalt'), tabletPage=Buffer.from('Tablet-Dokumentinhalt');
  const pc=inner('PC-TEST',{eintraege:[{id:'e1',text:'PC-Eintrag'}],fragen:[{id:'f1',text:'Frage'}],medikamente:[],kalenderPlaene:[],customArray:[{id:'x1',v:1}],einnahmen:[],nebenwirkungen:[],schritte:[],ausgabeEntwuerfe:{buch:{titel:'PC-Titel'},__tagescheckEinstellungen:{sichtbar:{atemfrequenz:false},ziele:{pulsMin:55}}},buchTextKorrekturen:{alle:{a:'A'}}},[{id:'doc1',name:'Arztunterlagen',kategorie:'Medizin',seiten:[{name:'pc.txt',typ:'text/plain',daten:b64(pcPage),groesse:pcPage.length}]}]);
  const tablet=inner('TAB-TEST',{eintraege:[],fragen:[],medikamente:[{id:'m1',name:'Testmedikament'}],kalenderPlaene:[{id:'k1',name:'Testplan'}],customArray:[{id:'x1',v:1},{id:'x2',v:2}],einnahmen:[],nebenwirkungen:[],schritte:[],ausgabeEntwuerfe:{buch:{untertitel:'Tablet-Unterzeile'},__tagescheckEinstellungen:{sichtbar:{atemfrequenz:true},ziele:{pulsMin:55}}},buchTextKorrekturen:{alle:{b:'B'}}},[{id:'doc1',name:'Arztunterlagen',kategorie:'Medizin',seiten:[{name:'tablet.txt',typ:'text/plain',daten:b64(tabletPage),groesse:tabletPage.length},{name:'pc.txt',typ:'text/plain',daten:b64(pcPage),groesse:pcPage.length}]}]);
  const encPC=await encryptPackage(pc,'pc-test-pass'), encTab=await encryptPackage(tablet,'tablet-test-pass');
  const filePC=Object.assign(new Blob([JSON.stringify(encPC)]),{name:'pc-test.mbg'}), fileTab=Object.assign(new Blob([JSON.stringify(encTab)]),{name:'tablet-test.mbg'});
  const decPC=await decrypt(filePC,'pc-test-pass'), decTab=await decrypt(fileTab,'tablet-test-pass');
  await assert.rejects(()=>decrypt(filePC,'falsches-passwort'),/Kennwort falsch oder Datei beschädigt/);
  const mergeConflicts=[];
  const data=mergeData(decPC.daten,decTab.daten,mergeConflicts), docs=mergeDocuments(decPC.dokumente,decTab.dokumente);
  assert.equal(data.eintraege.length,1); assert.equal(data.medikamente.length,1); assert.equal(data.kalenderPlaene.length,1); assert.equal(data.customArray.length,2);
  assert.equal(data.ausgabeEntwuerfe.buch.titel,'PC-Titel'); assert.equal(data.ausgabeEntwuerfe.buch.untertitel,'Tablet-Unterzeile');
  assert.equal(data.buchTextKorrekturen.alle.a,'A'); assert.equal(data.buchTextKorrekturen.alle.b,'B');
  assert.equal(data.ausgabeEntwuerfe.__tagescheckEinstellungen.sichtbar.atemfrequenz,true);
  assert.equal(mergeConflicts.length,1);
  assert.equal(mergeConflicts[0].quelleA,false); assert.equal(mergeConflicts[0].quelleB,true); assert.equal(mergeConflicts[0].verwendet,true);
  // Realer Konflikttyp aus den Geräte-Sicherungen: Tagescheck-Feldsichtbarkeit.
  const settingsConflicts=[];
  const settingsMerged=mergeData(
    {ausgabeEntwuerfe:{__tagescheckEinstellungen:{sichtbar:{atemfrequenz:false},ziele:{pulsMin:55}}}},
    {ausgabeEntwuerfe:{__tagescheckEinstellungen:{sichtbar:{atemfrequenz:true},ziele:{pulsMin:55}}}},
    settingsConflicts
  );
  assert.equal(settingsMerged.ausgabeEntwuerfe.__tagescheckEinstellungen.sichtbar.atemfrequenz,true,'Feld bleibt sichtbar, wenn eine Quelle es sichtbar hatte');
  assert.deepEqual(settingsConflicts,[{bereich:'ausgabeEntwuerfe.__tagescheckEinstellungen.sichtbar',schluessel:'atemfrequenz',quelleA:false,quelleB:true,verwendet:true,regel:'sichtbar, wenn mindestens eine Quelle sichtbar=true'}]);
  // Andere Präferenz- oder Datenkonflikte bleiben ein kontrollierter Abbruch.
  assert.throws(()=>mergeData(
    {ausgabeEntwuerfe:{__tagescheckEinstellungen:{ziele:{pulsMin:55}}}},
    {ausgabeEntwuerfe:{__tagescheckEinstellungen:{ziele:{pulsMin:60}}}},
    []
  ),/Konflikt/);
  assert.equal(docs.length,1); assert.equal(docs[0].seiten.length,2);
  assert.deepEqual(Buffer.from(docs[0].seiten[0].daten,'base64'),pcPage);
  assert.deepEqual(Buffer.from(docs[0].seiten[1].daten,'base64'),tabletPage);
  assert.equal(docs[0].groesse,pcPage.length+tabletPage.length);
  assert.throws(()=>mergeDocuments([{id:'doc1',name:'Mappe A',seiten:[]}],[{id:'doc1',name:'Mappe B',seiten:[]} ]),/Konflikt/);
  assert.throws(()=>mergeDocuments([{id:'doc1',name:'Mappe',seiten:[{name:'a',daten:b64(pcPage),groesse:999}]}],[]),/Größenprüfung/);
  assert.throws(()=>mergeDocuments([{id:'doc1',name:'Mappe',seiten:[{name:'a',daten:'***',groesse:1}]}],[]),/ungültige Dateidaten/);
  assert.throws(()=>mergeArray([{id:'same',v:1}],[{id:'same',v:2}],'Konflikttest'),/Konflikt/);
  assert.throws(()=>mergeData({profil:{name:'A'}},{profil:{name:'B'}}),/Konflikt/);
  // Verify the encrypted combined result can be reopened and all file bytes survive the roundtrip.
  const combined=inner('COMBINED-TEST',data,docs); combined.zusammenfuehrung={einstellungsKonflikte:mergeConflicts}; const encryptedCombined=await encryptPackage(combined,'gemeinsames-test-passwort');
  const fileCombined=Object.assign(new Blob([JSON.stringify(encryptedCombined)]),{name:'combined-test.mbg'});
  const roundtrip=await decrypt(fileCombined,'gemeinsames-test-passwort');
  assert.equal(roundtrip.daten.eintraege.length,1); assert.equal(roundtrip.daten.medikamente.length,1); assert.equal(roundtrip.dokumente[0].seiten.length,2);
  assert.deepEqual(roundtrip.zusammenfuehrung.einstellungsKonflikte,mergeConflicts,'Konfliktprotokoll übersteht Verschlüsselungs-Roundtrip');
  assert.deepEqual(Buffer.from(roundtrip.dokumente[0].seiten[0].daten,'base64'),pcPage);
  assert.deepEqual(Buffer.from(roundtrip.dokumente[0].seiten[1].daten,'base64'),tabletPage);
  console.log('PASS: Tests verwenden die produktiven Merge-Funktionen direkt aus index.html');
  console.log('PASS: produktive AES-256-GCM-/PBKDF2-Verschlüsselung und Entschlüsselung direkt aus index.html getestet');
  console.log('PASS: zwei synthetische Sicherungen durch produktive decrypt-/validate-Funktionen getrennt entschlüsselt');
  console.log('PASS: getrennte Kennwörter und Fehlkennwort-Erkennung');
  console.log('PASS: Datenfelder, unbekannte Arrays und verschachtelte Objekte zusammengeführt');
  console.log('PASS: Tagescheck-Sichtbarkeitskonflikt atemfrequenz nach dokumentierter true-wins-Regel aufgelöst; beide Quellwerte protokolliert');
  console.log('PASS: abweichende persönliche Zielwerte bleiben ein kontrollierter Abbruch');
  console.log('PASS: Einstellungs-Konfliktprotokoll bleibt nach Verschlüsselung und erneuter Entschlüsselung erhalten');
  console.log('PASS: gleiche Dokumentenmappe mit unterschiedlichen Seiten vereinigt');
  console.log('PASS: identische Dokumentseiten dedupliziert, unterschiedliche Datei-Bytes erhalten');
  console.log('PASS: Dokumentseiten-Größe, Base64 und Mappen-Metadaten geprüft');
  console.log('PASS: ID-Konflikte und widersprüchliche Felder brechen kontrolliert ab');
  console.log('PASS: produktive encryptPackage-Funktion, Rückentschlüsselung und bytegenauer Dokumentvergleich');
  console.log('HINWEIS: synthetische Testdaten; keine privaten .mbg-Dateien geöffnet.');
})().catch(e=>{console.error(e);process.exit(1)});
