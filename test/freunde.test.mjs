import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FTP_TEST, istFtpTest, NIVEAUS, schaetzeFtp, werteFtpTestAus } from '../src/ftp-test.js';
import { EINSTIEGS_TRAININGS, FREUNDE_BIBLIOTHEK, GRUPPEN_TEXTE } from '../src/freunde-inhalt.js';
import { BIBLIOTHEK } from '../src/bibliothek.js';
import { bibliotheksGruppen } from '../src/plan-logik.js';
import { KATEGORIEN, pruefePlan } from '../src/format.js';
import { geraeteArt } from '../src/geraet.js';
import * as e from '../src/engine.js';
import { beispielplan, Fahrer, langeIntervalle } from './hilfen.mjs';

const VOR_TEST_S = 600 + 300 + 600;

/** Fährt bis zum Test, dann je 5 min mit den genannten Watt. */
function fahreTest(viertel, waehrend = () => {}) {
  const f = new Fahrer(FTP_TEST, 180).start().fahre(VOR_TEST_S, { watt: 400, kadenz: 90 });
  viertel.forEach((watt, i) => { f.fahre(300, watt === null ? null : { watt, kadenz: 90 }); waehrend(f, i); });
  return f;
}

test('FTP-Test: 95 % des 20-min-Schnitts, Vorbelastung zählt nicht mit', () => {
  const f = fahreTest([240, 240, 240, 240]).fahre(30);
  assert.deepEqual(werteFtpTestAus(f.fahrt), { ftp: 228, schnitt: 240, viertel: [240, 240, 240, 240], einteilung: 'gut', pausen: 0, grund: null });
});

test('FTP-Test: rechnet mit dem genauen Schnitt und erkennt die Einteilung', () => {
  const schnell = werteFtpTestAus(fahreTest([300, 270, 250, 240]).fahrt);
  assert.equal(schnell.einteilung, 'zu-schnell');
  assert.equal(schnell.schnitt, 265);
  assert.equal(schnell.ftp, 252);
  assert.equal(werteFtpTestAus(fahreTest([200, 205, 210, 230]).fahrt).einteilung, 'zu-langsam');
  assert.equal(werteFtpTestAus(fahreTest([200, 200, 200, 190]).fahrt).einteilung, 'gut');
});

test('FTP-Test: abgebrochen, übersprungen oder ohne Messwerte gibt es keinen Wert', () => {
  const frueh = fahreTest([240, 240]);
  e.beendeFahrt(frueh.fahrt, frueh.jetzt);
  assert.deepEqual(werteFtpTestAus(frueh.fahrt), { ftp: null, grund: 'abgebrochen' });
  const weg = fahreTest([240, 240, 240]);
  e.ueberspringeSchritt(weg.fahrt, weg.jetzt);
  assert.equal(werteFtpTestAus(weg.fahrt).grund, 'abgebrochen');
  assert.equal(werteFtpTestAus(fahreTest([240, null, 240, 240]).fahrt).grund, 'messwerte');
  assert.equal(werteFtpTestAus(new Fahrer(langeIntervalle()).start().fahre(60).fahrt), null);
});

test('FTP-Test: Unterbrechung wird gezählt, auch durch Neuladen', () => {
  const f = fahreTest([240, 240, 240, 239], (x, i) => {
    if (i !== 0) return;
    e.pausiereFahrt(x.fahrt);
    e.setzeFahrtFort(x.fahrt, x.jetzt);
  });
  assert.equal(werteFtpTestAus(f.fahrt).pausen, 1);
  const g = fahreTest([240, 240]);
  g.fahrt = e.oeffneGespeicherteFahrt(JSON.parse(JSON.stringify(g.fahrt)));
  e.setzeFahrtFort(g.fahrt, g.jetzt);
  g.fahre(600, { watt: 240, kadenz: 90 });
  const { ftp, pausen } = werteFtpTestAus(g.fahrt);
  assert.deepEqual([ftp, pausen], [228, 1]);
});

test('Schätzung bleibt vorsichtig und lehnt Unsinn ab', () => {
  assert.equal(schaetzeFtp(60, 2.2), 130);
  assert.equal(schaetzeFtp(80, 3.4), 270);
  for (const kg of [0, 20, 300, NaN]) assert.equal(schaetzeFtp(kg, 2), null);
  assert.ok(NIVEAUS.every(({ proKg }, i) => i === 0 || proKg > NIVEAUS[i - 1].proKg));
});

test('Freunde-Bibliothek: gültig, ein einziger FTP-Test, jede Gruppe erklärt', () => {
  const plan = beispielplan();
  plan.trainings.push(...FREUNDE_BIBLIOTHEK);
  assert.deepEqual(pruefePlan(plan), { fehler: [], warnungen: [] });
  const namen = FREUNDE_BIBLIOTHEK.map((t) => t.name);
  assert.equal(new Set(namen).size, namen.length);
  assert.deepEqual(FREUNDE_BIBLIOTHEK.filter((t) => /FTP|Rampe/.test(t.name)).map((t) => t.id), [FTP_TEST.id]);
  assert.deepEqual(BIBLIOTHEK.map((t) => t.name).filter((n) => !namen.includes(n)), ['Rampentest']);
  for (const { name } of bibliotheksGruppen(null, KATEGORIEN, FREUNDE_BIBLIOTHEK)) assert.equal(GRUPPEN_TEXTE[name]?.length, 2, name);
  assert.ok(EINSTIEGS_TRAININGS.every(Boolean));
  assert.equal(istFtpTest(BIBLIOTHEK.find((t) => t.name === 'FTP-Test 20 min').id), false, 'Marcs Test bleibt beim Coach');
});

test('Geräteart', () => {
  assert.equal(geraeteArt({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140' }), 'android');
  assert.equal(geraeteArt({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' }), 'ios');
  assert.equal(geraeteArt({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }), 'ios');
  assert.equal(geraeteArt({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }), 'computer');
});

test('Freunde-Seite nennt weder Coach noch Personen und lädt dieselbe App', async () => {
  const lies = (pfad) => readFile(new URL(`../${pfad}`, import.meta.url), 'utf8');
  const seite = await lies('freunde/index.html');
  assert.match(seite, /data-fassung="freunde"/);
  assert.match(seite, /src="\.\.\/src\/app\.js"/);
  const texte = await Promise.all(['freunde/index.html', 'freunde/manifest.webmanifest', 'src/ui/start.js', 'src/ui/hilfe.js', 'src/ui/ftp.js', 'src/ui/stil.css', 'src/freunde-inhalt.js'].map(lies));
  assert.doesNotMatch(texte.join('\n').replace(/ohneCoach|OhneCoach|ohne Coach/g, '').replace(/\.coachtext/g, ''), /georg|marc|coach/i);
});
