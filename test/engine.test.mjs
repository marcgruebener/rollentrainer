import test from 'node:test';
import assert from 'node:assert/strict';
import * as e from '../src/engine.js';
import { Fahrer, START, training, block, blockpause, ausrollen, dreiBloecke, langeIntervalle, einrollen } from './hilfen.mjs';

const wdh = (fahrt) => fahrt.abschnitte.filter((a) => a.typ === 'block').map((a) => a.wiederholungen);
const namen = (fahrt) => fahrt.abschnitte.map((a) => a.name);
const ort = (fahrt) => [fahrt.pos.a, fahrt.pos.w, fahrt.pos.s];

test('Zielwatt: Prozent der FTP, auf 1 W gerundet, Rampe sekündlich glatt', () => {
  const f = e.erstelleFahrt(dreiBloecke(), 300);
  assert.equal(e.zielwatt(f), 150);
  f.imSchrittMs = 30000;
  assert.equal(e.zielwatt(f), Math.round(300 * 0.65));
  f.imSchrittMs = 30999;
  assert.equal(e.zielwatt(f), Math.round(300 * 0.65), 'innerhalb der Sekunde unverändert');
  const werte = Array.from({ length: 60 }, (_, s) => e.wattBei(f, f.abschnitte[0], s * 1000));
  assert.ok(werte.every((w, i) => i === 0 || (w >= werte[i - 1] && w - werte[i - 1] <= 2)));
  assert.equal(e.wattBei(f, { typ: 'konstant', pct: 115.9, zweck: 'belastung' }, 0), 348);
});

test('Ablauf folgt der Zeit und endet von selbst', () => {
  const f = new Fahrer(dreiBloecke()).start();
  assert.deepEqual(ort(f.fahre(59).fahrt), [0, 0, 0]);
  assert.deepEqual(ort(f.fahre(1).fahrt), [1, 0, 0]);
  assert.deepEqual(ort(f.fahre(30).fahrt), [1, 0, 1]);
  assert.deepEqual(ort(f.fahre(30).fahrt), [1, 1, 0]);
  f.fahre(3000);
  assert.equal(f.fahrt.status, 'fertig');
  assert.equal(f.fahrt.ende, 'komplett');
  assert.equal(e.gefahreneMs(f.fahrt), (60 + 3 * 180 + 2 * 60 + 60) * 1000);
  assert.deepEqual(e.steuerung(f.fahrt), { modus: 'leer' });
});

test('Gedrosselter Timer: ein großer Schritt landet genau dort, wo viele kleine landen', () => {
  const klein = new Fahrer(dreiBloecke()).start().fahre(100);
  const gross = new Fahrer(dreiBloecke()).start();
  e.tickeFahrt(gross.fahrt, START + 100000);
  assert.deepEqual(gross.fahrt.pos, klein.fahrt.pos);
  assert.equal(gross.fahrt.imSchrittMs, klein.fahrt.imSchrittMs);
  assert.equal(gross.fahrt.historie.length, klein.fahrt.historie.length);
});

test('Uhr springt zurück: keine negative Zeit', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(20);
  e.tickeFahrt(f.fahrt, START - 3600000);
  assert.equal(f.fahrt.imSchrittMs, 20000);
  e.tickeFahrt(f.fahrt, START - 3600000 + 1000);
  assert.equal(f.fahrt.imSchrittMs, 21000);
});

test('Sehr lange Unterbrechung pausiert statt Minuten zu überspringen, Lostreten setzt fort', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(20);
  f.jetzt += e.MAX_SPRUNG_MS + 1000;
  e.tickeFahrt(f.fahrt, f.jetzt);
  assert.equal(f.fahrt.status, 'pausiert');
  assert.equal(f.fahrt.pauseGrund, 'unterbrochen');
  assert.equal(f.fahrt.imSchrittMs, 20000);
  f.fahre(2);
  assert.equal(f.fahrt.status, 'laeuft');
});

test('Offset wirkt ab jetzt nur auf Belastung', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(10);
  const vorher = e.zielwatt(f.fahrt);
  e.aendereOffset(f.fahrt, 5);
  assert.equal(e.zielwatt(f.fahrt), vorher, 'Einrollen unverändert');
  f.fahre(50);
  assert.equal(e.zielwatt(f.fahrt), 245);
  f.fahre(30);
  assert.equal(e.zielwatt(f.fahrt), 100, 'Pause unverändert');
  e.aendereOffset(f.fahrt, -10);
  f.fahre(30);
  assert.equal(e.zielwatt(f.fahrt), 235);
  const stuecke = e.zeitleiste(f.fahrt);
  assert.equal(stuecke[1].vonWatt, 245, 'Gefahrenes behält seinen Wert');
  assert.ok(stuecke.filter((s) => s.zustand === 'offen' && s.zweck === 'belastung').every((s) => s.vonWatt === 235));
  assert.equal(stuecke.at(-1).vonWatt, 90, 'Ausrollen unverändert');
});

test('offsetWirkt: jetzt in der Belastung, später im Einrollen und in der Pause, sonst null', () => {
  const f = new Fahrer(langeIntervalle()).start().fahre(10);
  assert.equal(e.offsetWirkt(f.fahrt), 'spaeter', 'Einrollen');
  f.fahre(60);
  assert.equal(e.offsetWirkt(f.fahrt), 'jetzt', 'Belastung');
  f.fahre(900);
  assert.equal(e.offsetWirkt(f.fahrt), 'spaeter', 'Pause');
  f.fahre(2400);
  assert.equal(e.aktuellerSchritt(f.fahrt).zweck, 'ausrollen');
  assert.equal(e.offsetWirkt(f.fahrt), null, 'Ausrollen');
  const frei = { typ: 'frei', name: 'Test', zweck: 'belastung', dauer: 60 };
  assert.equal(e.offsetWirkt(new Fahrer(training([einrollen(), frei])).start().fahre(10).fahrt), null, 'nur freie Belastung');
});

test('Offset ist begrenzt und wird nie zu negativen Watt', () => {
  const f = e.erstelleFahrt(training([{ typ: 'konstant', name: 'x', zweck: 'belastung', dauer: 10, pct: 20 }]), 100);
  for (let i = 0; i < 50; i += 1) e.aendereOffset(f, -5);
  assert.equal(f.offset, -100);
  assert.equal(e.zielwatt(f), 0);
});

test('Vor dem Start: 3x8 direkt auf 3x10', () => {
  const f = e.erstelleFahrt(dreiBloecke(8), 200);
  assert.ok(e.aendereWiederholung(f, 1));
  assert.ok(e.aendereWiederholung(f, 1));
  assert.deepEqual(wdh(f), [10, 10, 10]);
});

test('Wiederholung +1 im laufenden Block: dieser und alle folgenden', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(60 + 180 + 60 + 10);
  assert.deepEqual(ort(f.fahrt), [3, 0, 0]);
  e.aendereWiederholung(f.fahrt, 1);
  assert.deepEqual(wdh(f.fahrt), [3, 4, 4]);
});

test('Wiederholung -1: Untergrenze ist die begonnene Wiederholung', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(60 + 60 + 5);
  assert.deepEqual(ort(f.fahrt), [1, 1, 0]);
  assert.ok(e.aendereWiederholung(f.fahrt, -1));
  assert.deepEqual(wdh(f.fahrt), [2, 2, 2]);
  assert.equal(e.kannWiederholung(f.fahrt, -1), false);
  assert.equal(e.aendereWiederholung(f.fahrt, -1), false);
  assert.deepEqual(wdh(f.fahrt), [2, 2, 2]);
  f.fahre(55);
  assert.deepEqual(ort(f.fahrt), [2, 0, 0], 'nach der zweiten Wiederholung kommt die Blockpause');
});

test('Wiederholung in der Blockpause gilt für den nächsten Block', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(60 + 180 + 5);
  assert.deepEqual(ort(f.fahrt), [2, 0, 0]);
  e.aendereWiederholung(f.fahrt, -1);
  e.aendereWiederholung(f.fahrt, -1);
  assert.deepEqual(wdh(f.fahrt), [3, 1, 1]);
  assert.equal(e.kannWiederholung(f.fahrt, -1), false);
});

test('Wiederholung: andere Gruppen bleiben unberührt, vor dem Start je Gruppe einstellbar', () => {
  const vorlage = training([block('Prime', 2, { gruppe: 'prime' }), blockpause(), block('Block 1', 3), blockpause(), block('Block 2', 3)]);
  const f = new Fahrer(vorlage);
  assert.deepEqual(e.gruppen(f.fahrt), ['prime', 'haupt']);
  e.aendereWiederholung(f.fahrt, 1, 'haupt');
  assert.deepEqual(wdh(f.fahrt), [2, 4, 4]);
  f.start().fahre(5);
  e.aendereWiederholung(f.fahrt, 1);
  assert.deepEqual(wdh(f.fahrt), [3, 4, 4]);
});

test('Wiederholung: Obergrenze 40 und im Ausrollen nichts mehr', () => {
  const f = new Fahrer(training([block('Block 1', 40), ausrollen()])).start();
  assert.equal(e.kannWiederholung(f.fahrt, 1), false);
  f.fahre(40 * 60 + 5);
  assert.equal(e.zielBlock(f.fahrt), -1);
  assert.equal(e.kannWiederholung(f.fahrt, 1), false);
  assert.equal(e.kannBlock(f.fahrt, 1), false);
  assert.equal(e.blockStand(f.fahrt), null);
});

test('Letzte Pause entfällt bei langen Intervallen, auch nach Änderungen', () => {
  const f = new Fahrer(langeIntervalle());
  assert.equal(e.gesamtMs(f.fahrt), (60 + 900 * 3 + 300 * 2 + 60) * 1000);
  f.start().fahre(60 + 900 * 3 + 600 - 5);
  assert.deepEqual(ort(f.fahrt), [1, 2, 0]);
  e.aendereWiederholung(f.fahrt, 1);
  f.fahre(10);
  assert.deepEqual(ort(f.fahrt), [1, 2, 1], 'nach +1 gibt es wieder eine Pause');
  e.aendereWiederholung(f.fahrt, -1);
  assert.deepEqual(ort(f.fahrt), [1, 2, 1], 'laufende Pause bricht nicht ab');
  f.fahre(295);
  assert.deepEqual(ort(f.fahrt), [2, 0, 0]);
});

test('Block +1 hängt den letzten Block samt vorheriger Pause an', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(70);
  e.aendereWiederholung(f.fahrt, 1);
  assert.ok(e.aendereBlock(f.fahrt, 1));
  assert.deepEqual(namen(f.fahrt), ['Einrollen', 'Block 1', 'Blockpause', 'Block 2', 'Blockpause', 'Block 3', 'Blockpause', 'Block 4', 'Ausrollen']);
  assert.deepEqual(wdh(f.fahrt), [4, 4, 4, 4]);
  f.fahrt.abschnitte[7].schritte[0].pct = 1;
  assert.equal(f.fahrt.abschnitte[5].schritte[0].pct, 120, 'eigene Kopie');
});

test('Block +1 im letzten laufenden Block, Block -1 nimmt ihn wieder weg', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(60 + 2 * 240 + 5);
  assert.deepEqual(ort(f.fahrt), [5, 0, 0]);
  assert.equal(e.kannBlock(f.fahrt, -1), false, 'begonnener Block bleibt');
  e.aendereBlock(f.fahrt, 1);
  assert.equal(e.blockStand(f.fahrt).bloecke, 4);
  e.aendereBlock(f.fahrt, -1);
  assert.deepEqual(namen(f.fahrt), ['Einrollen', 'Block 1', 'Blockpause', 'Block 2', 'Blockpause', 'Block 3', 'Ausrollen']);
});

test('Block -1 in der Pause davor: Pause läuft zu Ende, dann Ausrollen', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(60 + 180 + 60 + 180 + 5);
  assert.deepEqual(ort(f.fahrt), [4, 0, 0]);
  assert.ok(e.aendereBlock(f.fahrt, -1));
  assert.deepEqual(namen(f.fahrt), ['Einrollen', 'Block 1', 'Blockpause', 'Block 2', 'Blockpause', 'Ausrollen']);
  f.fahre(56);
  assert.deepEqual(ort(f.fahrt), [5, 0, 0]);
});

test('Block -1 vor dem Start lässt mindestens einen Block stehen', () => {
  const f = e.erstelleFahrt(dreiBloecke(), 200);
  assert.ok(e.aendereBlock(f, -1));
  assert.ok(e.aendereBlock(f, -1));
  assert.deepEqual(namen(f), ['Einrollen', 'Block 1', 'Ausrollen']);
  assert.equal(e.aendereBlock(f, -1), false);
});

test('Block -1 ohne Einrollen: erster Block an Stelle 0 lässt sich nicht wegnehmen, der zweite schon', () => {
  const f = e.erstelleFahrt(training([block('Block 1', 2), blockpause(), block('Block 2', 2)]), 200);
  assert.ok(e.aendereBlock(f, -1));
  assert.deepEqual(namen(f), ['Block 1']);
});

test('Block +1 bei einem einzelnen Block nutzt eine sinnvolle Pause', () => {
  const lang = e.erstelleFahrt(langeIntervalle(), 200);
  e.aendereBlock(lang, 1);
  assert.deepEqual(namen(lang), ['Einrollen', 'SST', 'Blockpause', 'SST 2', 'Ausrollen']);
  assert.equal(lang.abschnitte[2].dauer, 300);
  const kurz = e.erstelleFahrt(training([einrollen(), block('Block 1', 5), ausrollen()]), 200);
  e.aendereBlock(kurz, 1);
  assert.equal(kurz.abschnitte[2].dauer, 300);
  assert.equal(kurz.abschnitte[2].zweck, 'pause');
});

test('Überspringen geht zum nächsten Schritt und kürzt die Zeitleiste', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(10);
  const vorher = e.gesamtMs(f.fahrt);
  e.ueberspringeSchritt(f.fahrt, f.jetzt);
  assert.deepEqual(ort(f.fahrt), [1, 0, 0]);
  assert.equal(e.gesamtMs(f.fahrt), vorher - 50000);
  assert.equal(e.gefahreneMs(f.fahrt), 10000);
  e.pausiereFahrt(f.fahrt);
  e.ueberspringeSchritt(f.fahrt, f.jetzt);
  assert.deepEqual(ort(f.fahrt), [1, 0, 1]);
  assert.equal(f.fahrt.status, 'pausiert', 'Pause bleibt Pause');
});

test('Überspringen im letzten Schritt beendet das Training', () => {
  const f = new Fahrer(training([ausrollen()])).start().fahre(5);
  e.ueberspringeSchritt(f.fahrt, f.jetzt);
  assert.equal(f.fahrt.status, 'fertig');
});

test('Auto-Pause nach 5 s ohne Treten, Weiter beim Lostreten', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(20);
  f.fahre(5, { watt: 0, kadenz: 0 });
  assert.equal(f.fahrt.status, 'laeuft');
  f.fahre(2, { watt: 0, kadenz: 0 });
  assert.equal(f.fahrt.status, 'pausiert');
  assert.equal(f.fahrt.pauseGrund, 'auto');
  const stand = f.fahrt.imSchrittMs;
  f.fahre(60, { watt: 0, kadenz: 0 });
  assert.equal(f.fahrt.imSchrittMs, stand);
  f.fahre(1);
  assert.equal(f.fahrt.status, 'laeuft');
});

test('Nach dem Start pausiert die Schonfrist nicht zu früh', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(9, { watt: 0, kadenz: 0 });
  assert.equal(f.fahrt.status, 'laeuft');
  f.fahre(30);
  assert.equal(f.fahrt.status, 'laeuft');
  const nie = new Fahrer(dreiBloecke()).start().fahre(12, { watt: 0, kadenz: 0 });
  assert.equal(nie.fahrt.pauseGrund, 'auto', 'wer nie lostritt, landet in der Auto-Pause');
});

test('Fehlende Daten lösen keine Auto-Pause aus', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(20).fahre(100, null);
  assert.equal(f.fahrt.status, 'laeuft');
  const nachNull = new Fahrer(dreiBloecke()).start().fahre(20).fahre(2, { watt: 0, kadenz: 0 }).fahre(60, null);
  assert.equal(nachNull.fahrt.status, 'laeuft', 'Verbindung weg nach zwei Nullwerten');
  nachNull.fahre(2, { watt: 0, kadenz: 0 });
  assert.equal(nachNull.fahrt.status, 'laeuft', 'die Lücke zählt nicht als Stillstand');
});

test('Kadenz fehlt oder steht auf 0, aber es kommt Leistung: keine Pause', () => {
  assert.equal(new Fahrer(dreiBloecke()).start().fahre(40, { watt: 150, kadenz: null }).fahrt.status, 'laeuft');
  assert.equal(new Fahrer(dreiBloecke()).start().fahre(40, { watt: 150, kadenz: 0 }).fahrt.status, 'laeuft');
});

test('Handpause endet nur von Hand, Last ist in der Pause leicht', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(70);
  assert.equal(e.steuerung(f.fahrt).wert, 240);
  e.pausiereFahrt(f.fahrt);
  assert.equal(e.steuerung(f.fahrt).wert, 80);
  f.fahre(30);
  assert.equal(f.fahrt.status, 'pausiert');
  e.setzeFahrtFort(f.fahrt, f.jetzt);
  assert.equal(f.fahrt.imSchrittMs, 10000);
  assert.equal(e.steuerung(f.fahrt).wert, 240);
});

test('Hinweise: Satz bei 10, 5, 3-2-1, Wiederholung nur 3-2-1', () => {
  const f = new Fahrer(dreiBloecke()).start();
  const stufen = (sekunden) => {
    const folge = [];
    for (let i = 0; i < sekunden; i += 1) {
      const h = e.hinweis(f.fahrt);
      folge.push(h ? `${h.art[0]}${h.stufe}` : '-');
      f.fahre(1);
    }
    return folge.filter((x, i) => x !== folge[i - 1]);
  };
  assert.deepEqual(stufen(60), ['-', 's10', 's5', 's3', 's2', 's1'], 'Einrollen vor Block 1');
  assert.deepEqual(stufen(30), ['-'], 'vor der Pause kein Hinweis');
  assert.deepEqual(stufen(30), ['-', 'w3', 'w2', 'w1'], 'vor Wiederholung 2');
  assert.deepEqual(stufen(120), ['-', 'w3', 'w2', 'w1', '-']);
  assert.deepEqual(stufen(60), ['-', 's10', 's5', 's3', 's2', 's1'], 'Blockpause vor Block 2');
  e.pausiereFahrt(f.fahrt);
  assert.equal(e.hinweis(f.fahrt), null);
});

test('Hinweise in der Pyramide: jede Stufe nach einer Pause mit 3-2-1, Wechsel ohne Pause ohne Hinweis', () => {
  const schritt = (zweck, dauer, pct) => ({ typ: 'konstant', name: zweck, zweck, dauer, pct });
  const stufen = [schritt('belastung', 30, 120), schritt('pause', 30, 50), schritt('belastung', 30, 115), schritt('belastung', 30, 100)];
  const f = new Fahrer(training([block('Pyramide', 1, { schritte: stufen })])).start().fahre(50);
  assert.equal(e.hinweis(f.fahrt), null);
  assert.deepEqual(e.hinweis(f.fahre(8).fahrt), { art: 'wiederholung', stufe: 2, sekunden: 2 });
  assert.equal(e.hinweis(f.fahre(30).fahrt), null);
});

test('Hinweis zeigt genau bei 10 s Rest die 10', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(49);
  assert.equal(e.hinweis(f.fahrt), null);
  assert.deepEqual(e.hinweis(f.fahre(1).fahrt), { art: 'satz', stufe: 10, sekunden: 10 });
  assert.equal(e.hinweis(f.fahre(5).fahrt).stufe, 5);
  assert.equal(e.hinweis(f.fahre(2).fahrt).stufe, 3);
});

test('frei: kein Zielwatt, Widerstand in Stufen, Offset ohne Wirkung', () => {
  const vorlage = training([{ typ: 'frei', name: '20 min Test', zweck: 'belastung', dauer: 1200 }, ausrollen()]);
  const f = new Fahrer(vorlage).start().fahre(5);
  assert.equal(e.zielwatt(f.fahrt), null);
  e.aendereWiderstand(f.fahrt, 2);
  assert.deepEqual(e.steuerung(f.fahrt), { modus: 'widerstand', wert: 32 });
  e.aendereWiderstand(f.fahrt, 500);
  assert.equal(f.fahrt.widerstand, 100);
  f.fahre(1200, { watt: 310, kadenz: 95 });
  const satz = e.zusammenfassung(f.fahrt).saetze[0];
  assert.equal(satz.sollWatt, null);
  assert.ok(Math.abs(satz.schnittWatt - 310) <= 1);
});

test('Block- und Wiederholungsstand', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(5);
  assert.deepEqual(e.blockStand(f.fahrt), { laeuft: false, wiederholung: 0, wiederholungen: 3, block: 1, bloecke: 3 });
  f.fahre(60 + 60);
  assert.deepEqual(e.blockStand(f.fahrt), { laeuft: true, wiederholung: 2, wiederholungen: 3, block: 1, bloecke: 3 });
  assert.equal(e.naechsterSchritt(f.fahrt).schritt.name, '30 s locker');
});

test('Neuladen: Fahrt steht auf Pause, Zeit dazwischen zählt nicht', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(75);
  const neu = e.stelleFahrtWiederHer(JSON.parse(JSON.stringify(f.fahrt)));
  assert.equal(neu.status, 'pausiert');
  e.setzeFahrtFort(neu, f.jetzt + 600000);
  e.tickeFahrt(neu, f.jetzt + 601000);
  assert.deepEqual(neu.pos, { a: 1, w: 0, s: 0 });
  assert.equal(neu.imSchrittMs, 16000);
});

test('Zusammenfassung zählt gefahrene Wiederholungen und mittelt nur Belastung', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(60);
  f.fahre(30, { watt: 240, kadenz: 95 }).fahre(30, { watt: 90, kadenz: 80 });
  f.fahre(10, { watt: 240, kadenz: 95 });
  e.ueberspringeSchritt(f.fahrt, f.jetzt);
  f.fahre(30);
  f.fahre(15, { watt: 240, kadenz: 95 });
  e.beendeFahrt(f.fahrt, f.jetzt);
  const z = e.zusammenfassung(f.fahrt);
  assert.equal(z.ende, 'abgebrochen');
  assert.equal(z.saetze.length, 1);
  assert.equal(z.saetze[0].gefahren, 1);
  assert.equal(z.saetze[0].geplant, 3);
  assert.ok(Math.abs(z.belastung.schnittWatt - 238) <= 3);
  assert.equal(z.belastung.sollWatt, 240);
  assert.equal(z.dauerMs, 175000);
});

test('Pause senkt die Last auch in Abschnitten ohne ERG', () => {
  const f = new Fahrer(training([{ typ: 'frei', name: '20 min Test', zweck: 'belastung', dauer: 1200 }])).start().fahre(5);
  e.aendereWiderstand(f.fahrt, 30);
  e.pausiereFahrt(f.fahrt);
  assert.deepEqual(e.steuerung(f.fahrt), { modus: 'erg', wert: 80 });
  e.setzeFahrtFort(f.fahrt, f.jetzt);
  assert.deepEqual(e.steuerung(f.fahrt), { modus: 'widerstand', wert: 60 });
});

test('Kadenz und Hinweis am Block gelten für seine Belastungsschritte', () => {
  const vorlage = training([block('K3', 2, { kadenz: [50, 55], hinweis: 'Sitzen' })]);
  vorlage.abschnitte[0].schritte.push({ typ: 'konstant', name: 'Eigen', zweck: 'belastung', dauer: 30, pct: 80, kadenz: [90, 95] });
  const [hart, locker, eigen] = e.erstelleFahrt(vorlage, 200).abschnitte[0].schritte;
  assert.deepEqual([hart.kadenz, hart.hinweis], [[50, 55], 'Sitzen']);
  assert.equal(locker.kadenz, undefined);
  assert.deepEqual([eigen.kadenz, eigen.hinweis], [[90, 95], 'Sitzen']);
});

test('Gespeicherte Fahrt: unbrauchbarer Stand wird verworfen statt zu werfen', () => {
  const gut = JSON.parse(JSON.stringify(new Fahrer(dreiBloecke()).start().fahre(75).fahrt));
  assert.equal(e.oeffneGespeicherteFahrt(gut).status, 'pausiert');
  const schlecht = [null, 5, {}, { ...gut, v: 2 }, { ...gut, ftp: null }, { ...gut, abschnitte: null }, { ...gut, abschnitte: [{}] },
    { ...gut, pos: { a: 99, w: 0, s: 0 } }, { ...gut, historie: undefined }, { ...gut, training: null }, { ...gut, status: 'unsinn' }];
  for (const stand of schlecht) assert.equal(e.oeffneGespeicherteFahrt(stand), null, JSON.stringify(stand)?.slice(0, 60));
});

test('Opener im Einrollen bleiben von Offset, Wiederholung und Block unberührt', () => {
  const opener = block('Opener', 3, { gruppe: 'opener' });
  opener.schritte.forEach((s) => { s.zweck = 'einrollen'; });
  const plan = dreiBloecke(8);
  plan.abschnitte.splice(1, 0, opener);
  const f = new Fahrer(plan);
  assert.deepEqual(e.gruppen(f.fahrt), ['haupt']);
  f.start().fahre(70);
  assert.deepEqual(ort(f.fahrt), [1, 0, 0]);
  const vorher = e.zielwatt(f.fahrt);
  e.aendereOffset(f.fahrt, 5);
  assert.equal(e.zielwatt(f.fahrt), vorher);
  assert.ok(e.aendereWiederholung(f.fahrt, 1));
  assert.deepEqual(wdh(f.fahrt), [3, 9, 9, 9]);
  assert.ok(e.aendereBlock(f.fahrt, -1));
  assert.deepEqual(wdh(f.fahrt), [3, 9, 9]);
  assert.deepEqual([e.blockStand(f.fahrt).block, e.blockStand(f.fahrt).bloecke], [1, 2]);
});

test('Sprints haben einen eigenen Offset, Knöpfe gelten ihnen ab der Pause davor', () => {
  const lit = { typ: 'konstant', name: 'LIT', zweck: 'belastung', dauer: 60, pct: 60 };
  const sprint = { typ: 'konstant', name: 'Sprint', zweck: 'belastung', dauer: 8, pct: 220, sprint: true };
  const locker = { typ: 'konstant', name: 'locker', zweck: 'pause', dauer: 52, pct: 56 };
  const sprints = { typ: 'block', name: 'Sprints', gruppe: 'haupt', wiederholungen: 2, schritte: [sprint, locker] };
  const f = new Fahrer(training([lit, sprints, { ...lit, name: 'Schluss' }])).start().fahre(10);
  const [grund, hart] = [e.zielwatt(f.fahrt), e.wattBei(f.fahrt, sprint, 0)];
  assert.equal(e.istSprintPhase(f.fahrt), false, 'im LIT-Teil');
  e.aendereOffset(f.fahrt, 5);
  e.aendereSprintOffset(f.fahrt, 50);
  assert.equal(e.zielwatt(f.fahrt), grund + 5);
  f.fahre(50);
  assert.equal(e.istSprintPhase(f.fahrt), true);
  assert.equal(e.zielwatt(f.fahrt), hart + 50);
  f.fahre(8);
  assert.equal(e.istSprintPhase(f.fahrt), true, 'Pause vor dem nächsten Sprint');
  e.aendereSprintOffset(f.fahrt, -100);
  f.fahre(52);
  assert.equal(e.zielwatt(f.fahrt), hart - 50);
  f.fahre(8);
  assert.equal(e.istSprintPhase(f.fahrt), false, 'Pause vor normaler Belastung');
  assert.equal(e.zusammenfassung(f.fahrt).sprintOffset, -50);
  for (let i = 0; i < 20; i += 1) e.aendereSprintOffset(f.fahrt, 50);
  assert.equal(f.fahrt.sprintOffset, e.SPRINT_OFFSET_MAX);
});

test('Gespeicherte Fahrt ohne Sprint-Offset bleibt fahrbar', () => {
  const f = new Fahrer(dreiBloecke()).start().fahre(70);
  delete f.fahrt.sprintOffset;
  assert.equal(e.oeffneGespeicherteFahrt(f.fahrt).sprintOffset, 0);
});

test('Umstieg auf GA: Restzeit bleibt, Offset wirkt sofort, Gefahrenes bleibt gewertet', () => {
  const f = new Fahrer(langeIntervalle()).start();
  e.aendereOffset(f.fahrt, -10);
  f.fahre(60 + 900 + 300 + 100);
  const gesamt = e.gesamtMs(f.fahrt);
  assert.equal(e.steigeAufGaUm(f.fahrt, f.jetzt), true);
  assert.equal(e.gesamtMs(f.fahrt), gesamt, 'Trainingsende unverändert');
  assert.deepEqual(e.steuerung(f.fahrt), { modus: 'erg', wert: 120 }, '60 % von 200 W, alter Offset gilt nicht weiter');
  e.aendereOffset(f.fahrt, 5);
  assert.equal(e.zielwatt(f.fahrt), 125);
  assert.equal(e.offsetWirkt(f.fahrt), 'jetzt');
  assert.equal(e.gaVorschau(f.fahrt), null, 'kein zweiter Umstieg');
  assert.equal(e.kannWiederholung(f.fahrt, 1), false);
  assert.ok(e.oeffneGespeicherteFahrt(f.fahrt), 'nach Neuladen fahrbar');
  f.fahre(800 + 300 + 900);
  assert.equal(e.aktuellerSchritt(f.fahrt).zweck, 'ausrollen');
  f.fahre(60);
  const z = e.zusammenfassung(f.fahrt);
  assert.equal(z.ende, 'komplett');
  assert.equal(z.offset, -10);
  assert.deepEqual(z.umstieg, { nachMs: 1360000, gaOffset: 5 });
  assert.equal(z.belastung.sollWatt, 170, 'Schnitt nur aus den Intervallen');
  assert.deepEqual(z.saetze.map((s) => s.name), ['SST', 'GA']);
  assert.equal(z.saetze[0].gefahren, 1);
  assert.equal(z.saetze[0].geplant, 3);
});

test('Umstieg auf GA: Einrollen, Pause von Hand, letztes Intervall, ohne Ausrollen', () => {
  const frueh = new Fahrer(dreiBloecke()).start().fahre(10);
  e.pausiereFahrt(frueh.fahrt);
  assert.equal(e.steigeAufGaUm(frueh.fahrt, frueh.jetzt), true);
  assert.equal(frueh.fahrt.status, 'laeuft');
  const spaet = new Fahrer(training([block('Block 1', 1)])).start().fahre(10);
  assert.equal(e.gaVorschau(spaet.fahrt).dauer, 600, 'mindestens 10 min');
  e.steigeAufGaUm(spaet.fahrt, spaet.jetzt);
  assert.equal(spaet.fahrt.abschnitte.at(-1).zweck, 'ausrollen');
});

test('Umstieg auf GA nur, solange noch Intensives kommt', () => {
  const ga = { typ: 'konstant', name: 'GA1', zweck: 'belastung', dauer: 600, pct: 62 };
  assert.equal(e.gaVorschau(new Fahrer(training([ga, ausrollen()])).start().fahrt), null);
  assert.equal(e.gaVorschau(e.erstelleFahrt(dreiBloecke(), 200)), null, 'vor dem Start');
  const f = new Fahrer(training([block('Block 1', 1), ausrollen()])).start().fahre(70);
  assert.equal(e.steigeAufGaUm(f.fahrt, f.jetzt), false, 'im Ausrollen');
});

test('GA-Dauer: 10 min mehr oder weniger, eine Restminute bleibt', () => {
  const f = new Fahrer(training([block('Block 1', 1), ausrollen()])).start().fahre(10);
  assert.equal(e.dauerArt(f.fahrt), null);
  e.steigeAufGaUm(f.fahrt, f.jetzt);
  assert.equal(e.kannDauer(f.fahrt, -1), false);
  assert.equal(e.aendereDauer(f.fahrt, 1), true);
  assert.equal(e.restSekunden(f.fahrt), 1200);
  f.fahre(545);
  assert.equal(e.aendereDauer(f.fahrt, -1), false, 'weniger als eine Minute übrig');
});

test('Ausrollen verlängern: ohne Wattsprung, zurück nur bis zum Plan', () => {
  const rampe = { typ: 'rampe', name: 'Ausrollen', zweck: 'ausrollen', dauer: 300, vonPct: 60, bisPct: 45 };
  const f = new Fahrer(training([block('Block 1', 1), rampe])).start().fahre(60 + 100);
  const [watt, gesamt] = [e.zielwatt(f.fahrt), e.gesamtMs(f.fahrt)];
  assert.equal(e.kannDauer(f.fahrt, -1), false);
  e.aendereDauer(f.fahrt, 1);
  e.aendereDauer(f.fahrt, 1);
  assert.equal(e.zusatzMinuten(f.fahrt), 20);
  assert.equal(e.zielwatt(f.fahrt), watt);
  assert.equal(e.gesamtMs(f.fahrt), gesamt + 1200000);
  e.aendereDauer(f.fahrt, -1);
  assert.equal(e.zusatzMinuten(f.fahrt), 10);
  f.fahre(300);
  assert.equal(e.zielwatt(f.fahrt), 90, 'Zusatzzeit hält den letzten Wert');
  assert.equal(e.kannDauer(f.fahrt, -1), false, 'Geplantes ist schon vorbei');
  f.fahre(500);
  assert.equal(f.fahrt.status, 'fertig');
});
