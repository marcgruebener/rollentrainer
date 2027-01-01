import test from 'node:test';
import assert from 'node:assert/strict';
import { Speicher } from '../src/speicher.js';
import { gleicheAb } from '../src/plan-abgleich.js';
import { geltendeFtp, lokalesDatum, planAlter, tagesansicht } from '../src/plan-logik.js';
import { Wachhalten } from '../src/wachhalten.js';
import { demoPlan } from '../src/demo-plan.js';
import { pruefePlan } from '../src/format.js';
import { verschluessele } from '../src/krypto.js';
import { alsDauer, alsTag, alsUhr, coachText, mitVorzeichen } from '../src/texte.js';
import * as e from '../src/engine.js';
import { beispielplan, Fahrer, langeIntervalle, TESTCODE } from './hilfen.mjs';

const ablage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const antwort = (status, text = '') => async () => ({ status, ok: status === 200, text: async () => text });

test('Abgleich: alle Ergebnisse, letzter guter Stand bleibt', async () => {
  const s = new Speicher('t.', ablage());
  assert.equal((await gleicheAb(s, antwort(200))).ergebnis, 'ohneCode');
  s.schreibe('code', TESTCODE);
  const datei = JSON.stringify(await verschluessele(JSON.stringify(beispielplan()), TESTCODE));
  assert.equal((await gleicheAb(s, antwort(404))).ergebnis, 'fehlt');
  assert.equal((await gleicheAb(s, antwort(500))).ergebnis, 'offline');
  assert.equal((await gleicheAb(s, async () => { throw new TypeError('kein Netz'); })).ergebnis, 'offline');
  assert.equal((await gleicheAb(s, antwort(200, datei))).ergebnis, 'neu');
  assert.deepEqual(s.lies('plan'), beispielplan());
  assert.equal((await gleicheAb(s, antwort(200, datei))).ergebnis, 'gleich');
  const kaputt = JSON.stringify(await verschluessele(JSON.stringify({ version: 1 }), TESTCODE));
  assert.equal((await gleicheAb(s, antwort(200, kaputt))).ergebnis, 'ungueltig');
  assert.equal((await gleicheAb(s, antwort(200, '<html>'))).ergebnis, 'ungueltig');
  const fremd = JSON.stringify(await verschluessele('{}', 'ABCDEFGHJKLMNPQRSTUV'));
  assert.equal((await gleicheAb(s, antwort(200, fremd))).ergebnis, 'code');
  assert.deepEqual(s.lies('plan'), beispielplan());
});

test('Abruf umgeht jeden Zwischenspeicher', async () => {
  const s = new Speicher('t.', ablage());
  s.schreibe('code', TESTCODE);
  let aufruf;
  await gleicheAb(s, async (adresse, optionen) => { aufruf = { adresse, optionen }; return { status: 404, ok: false }; });
  assert.match(aufruf.adresse, /^daten\/plan\.enc\.json\?t=\d+$/);
  assert.equal(aufruf.optionen.cache, 'no-store');
});

test('FTP: Handwert gilt, bis der Coach einen anderen Wert liefert', () => {
  const plan = (watt) => ({ ftp: { watt } });
  const hand = { watt: 320, coachBeiEingabe: 300 };
  assert.deepEqual(geltendeFtp(plan(300), null), { watt: 300, quelle: 'coach', coach: 300 });
  assert.deepEqual(geltendeFtp(plan(300), hand), { watt: 320, quelle: 'hand', coach: 300 });
  assert.deepEqual(geltendeFtp(plan(318), hand), { watt: 318, quelle: 'coach', coach: 318 });
  assert.equal(geltendeFtp(null, hand).watt, 320);
  assert.equal(geltendeFtp(plan(300), { watt: 'x', coachBeiEingabe: 300 }).watt, 300);
});

test('Tage und Alter des Plans', () => {
  const plan = beispielplan('2026-12-22');
  const sicht = tagesansicht(plan, '2026-12-24');
  assert.equal(sicht.heute.datum, '2026-12-24');
  assert.equal(sicht.naechste.length, 5);
  assert.equal(tagesansicht(plan, '2027-01-05').heute, null);
  const mittag = (tag) => new Date(2026, 11, tag, 12).getTime();
  assert.deepEqual(planAlter(plan, mittag(22)), { tage: 0, veraltet: false });
  assert.equal(planAlter(plan, mittag(23)).veraltet, false);
  assert.equal(planAlter(plan, mittag(24)).veraltet, true);
  assert.equal(lokalesDatum(new Date(2026, 11, 31, 23, 59).getTime()), '2026-12-31');
});

test('Demoplan ist gültig', () => {
  assert.deepEqual(pruefePlan(demoPlan('2026-12-28', '2026-12-28T10:00:00.000Z')), { fehler: [], warnungen: [] });
});

test('Speicher: gesperrte Ablage fällt auf den Arbeitsspeicher zurück', () => {
  const gesperrt = { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('voll'); }, removeItem() { throw new Error('gesperrt'); } };
  const s = new Speicher('t.', gesperrt);
  assert.equal(s.schreibe('x', 1), false);
  assert.equal(s.lies('x'), 1);
  s.loesche('x');
  assert.equal(s.lies('x', 7), 7);
  for (let i = 0; i < 120; i += 1) s.ergaenzeVerlauf({ i });
  assert.equal(s.verlauf().length, 100);
  assert.equal(s.verlauf()[0].i, 119);
});

test('Texte', () => {
  assert.deepEqual([0, 5, 65, 754, 3723].map(alsUhr), ['0:00', '0:05', '1:05', '12:34', '1:02:03']);
  assert.equal(alsDauer(5400000), '1 h 30 min');
  assert.equal(alsTag('2026-12-29'), 'Di, 29.12.');
  assert.deepEqual([-5, 0, 10].map(mitVorzeichen), ['−5', '±0', '+10']);
});

test('Text für den Coach enthält Dauer, Offset, Wiederholungen und Einzelwerte', () => {
  const f = new Fahrer(langeIntervalle()).start().fahre(60);
  e.aendereOffset(f.fahrt, 5);
  f.fahre(900, { watt: 184, kadenz: 90 }).fahre(300, { watt: 100, kadenz: 85 }).fahre(900, { watt: 186, kadenz: 90 }).fahre(20);
  e.beendeFahrt(f.fahrt, f.jetzt);
  const text = coachText(e.zusammenfassung(f.fahrt));
  assert.match(text, /Dauer 36:20, FTP 200 W, Offset \+5 W, vorzeitig beendet/);
  assert.match(text, /SST: 2 Wdh, geplant 3, Ø 185 W \(Ziel 185 W\), einzeln 184 \/ 186 W/);
});

function wachUmgebung(wakeLock) {
  const aufrufe = [];
  const dokument = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const navigator = { wakeLock, bluetooth: { setScreenDimEnabled: (w) => { aufrufe.push(w); } } };
  return { aufrufe, dokument, wach: new Wachhalten(new Speicher('t.', ablage()), { navigator, dokument }) };
}

test('Wachhalten: Wake Lock wird nach Sichtbarkeitswechsel neu angefordert', async () => {
  let anforderungen = 0;
  let sperre;
  const wakeLock = { request: async () => {
    anforderungen += 1;
    sperre = Object.assign(new EventTarget(), { release: async () => {} });
    return sperre;
  } };
  const { aufrufe, dokument, wach } = wachUmgebung(wakeLock);
  await wach.an();
  assert.equal(wach.status().standard, 'aktiv');
  sperre.dispatchEvent(new Event('release'));
  assert.equal(wach.status().standard, 'aus');
  dokument.dispatchEvent(new Event('visibilitychange'));
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(anforderungen, 2);
  assert.equal(wach.status().aktiv, true);
  wach.aus();
  assert.deepEqual(aufrufe, [true, true, false]);
  assert.equal(wach.zuletzt.standard, 'aktiv');
});

test('Wachhalten: abgelehnter Wake Lock ist sichtbar, Bluefy-Variante umschaltbar', async () => {
  const { aufrufe, wach } = wachUmgebung({ request: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } });
  await wach.an();
  assert.match(wach.status().standard, /NotAllowedError/);
  assert.equal(wach.status().bluefy, 'angefordert mit true');
  wach.setzeBluefyWert(false);
  wach.aus();
  assert.deepEqual(aufrufe, [true, false, true]);
});

test('Abgelöster FTP-Handwert lebt nicht wieder auf', async () => {
  const s = new Speicher('t.', ablage());
  s.schreibe('code', TESTCODE);
  const liefere = async (watt) => {
    const plan = { ...beispielplan(), ftp: { watt, seit: '2026-12-01' } };
    await gleicheAb(s, antwort(200, JSON.stringify(await verschluessele(JSON.stringify(plan), TESTCODE))));
    return geltendeFtp(s.lies('plan'), s.lies('ftpHand')).watt;
  };
  s.schreibe('ftpHand', { watt: 330, coachBeiEingabe: 300 });
  assert.equal(await liefere(300), 330);
  assert.equal(await liefere(320), 320);
  assert.equal(await liefere(300), 300);
});

test('Speicher: schon der Zugriff auf localStorage darf werfen', () => {
  const vorher = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try {
    const s = new Speicher('t.');
    assert.equal(s.schreibe('x', 1), false);
    assert.equal(s.lies('x'), 1);
  } finally {
    if (vorher) Object.defineProperty(globalThis, 'localStorage', vorher);
    else delete globalThis.localStorage;
  }
});

test('Coach-Text nennt den Umstieg auf GA', () => {
  const f = new Fahrer(langeIntervalle()).start().fahre(1000);
  assert.doesNotMatch(coachText(e.zusammenfassung(f.fahrt)), /GA/);
  e.steigeAufGaUm(f.fahrt, f.jetzt);
  e.aendereOffset(f.fahrt, 10);
  f.fahre(60);
  e.beendeFahrt(f.fahrt, f.jetzt);
  assert.match(coachText(e.zusammenfassung(f.fahrt)), /Nach 16:40 auf GA umgestiegen, dort \+10 W/);
  const bisEnde = new Fahrer(langeIntervalle()).start().fahre(1000);
  e.steigeAufGaUm(bisEnde.fahrt, bisEnde.jetzt);
  bisEnde.fahre(3000);
  assert.match(coachText(e.zusammenfassung(bisEnde.fahrt)), /als GA zu Ende gefahren/);
});
