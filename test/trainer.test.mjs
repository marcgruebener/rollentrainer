import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../src/ftms-protokoll.js';
import { FtmsTrainer } from '../src/trainer-ftms.js';
import { SimulatorTrainer } from '../src/trainer-simulator.js';
import { warte } from '../src/frist.js';
import { Attrappe } from './ftms-attrappe.mjs';

const sicht = (...bytes) => new DataView(Uint8Array.from(bytes).buffer);
const ZEITEN = { gatt: 200, schritt: 100, antwort: 30, wiederholung: 5, datenAlt: 60, wartezeiten: [5, 10] };
const erg = (wert) => ({ modus: 'erg', wert });

async function bis(bedingung, text, fristMs = 1500) {
  const ende = Date.now() + fristMs;
  while (!bedingung()) {
    if (Date.now() > ende) assert.fail(`nicht eingetreten: ${text}`);
    await warte(2);
  }
}

async function verbunden(t, optionen, zeiten = {}) {
  const attrappe = new Attrappe(optionen);
  const trainer = new FtmsTrainer({ bluetooth: attrappe.bluetooth, zeiten: { ...ZEITEN, datenAlt: 100000, ...zeiten } });
  t.after(() => trainer.trenne());
  await trainer.verbinde();
  return { attrappe, trainer };
}

test('Kodierung der Befehle', () => {
  assert.deepEqual([...p.kodiereKontrolle()], [0x00]);
  assert.deepEqual([...p.kodiereStart()], [0x07]);
  assert.deepEqual([...p.kodiereStopp()], [0x08, 0x01]);
  assert.deepEqual([...p.kodiereZielwatt(365)], [0x05, 0x6d, 0x01]);
  assert.deepEqual([...p.kodiereZielwatt(-20)], [0x05, 0, 0]);
  assert.deepEqual([...p.kodiereWiderstand(300, false)], [0x04, 0x2c, 0x01]);
  assert.deepEqual([...p.kodiereWiderstand(300, true)], [0x04, 255]);
  assert.deepEqual([...p.kodiereWahooFreischaltung()], [0x20, 0xee, 0xfc]);
  assert.deepEqual([...p.kodiereWahooZielwatt(200)], [0x42, 200, 0]);
  assert.deepEqual([...p.kodiereWahooWiderstand(0)], [0x40, 0xff, 0x3f]);
  assert.deepEqual([...p.kodiereWahooWiderstand(100)], [0x40, 0, 0]);
});

test('Indoor Bike Data: Felder je nach Flags', () => {
  const d = (...b) => p.dekodiereIndoorBikeData(sicht(...b));
  assert.deepEqual(d(68, 0, 202, 12, 160, 0, 44, 1), { watt: 300, kadenz: 80 });
  assert.deepEqual(d(84, 2, 202, 12, 160, 0, 211, 164, 0, 44, 1, 143), { watt: 300, kadenz: 80 }, 'mit Strecke');
  assert.deepEqual(d(0x45, 0, 181, 0, 44, 1), { watt: 300, kadenz: 90.5 }, 'More Data gesetzt: kein Tempo');
  assert.deepEqual(d(0xfe, 0, 1, 1, 2, 2, 180, 0, 3, 3, 4, 4, 4, 5, 5, 250, 0, 6, 6), { watt: 250, kadenz: 90 }, 'alle Felder');
  assert.deepEqual(d(0x40, 0, 0, 0, 0xf6, 0xff), { watt: -10, kadenz: null });
  assert.deepEqual(d(0x44, 0, 202, 12, 160), { watt: null, kadenz: null }, 'abgeschnitten');
  assert.deepEqual(d(1), { watt: null, kadenz: null });
});

test('Leistungsmessung und Kurbel-Trittfrequenz mit Überlauf', () => {
  assert.deepEqual(p.dekodiereLeistungsmessung(sicht(0x20, 0, 200, 0, 10, 0, 0, 4)), { watt: 200, kurbel: { umdrehungen: 10, zeit: 1024 } });
  assert.deepEqual(p.dekodiereLeistungsmessung(sicht(0x35, 0, 200, 0, 9, 9, 9, 1, 1, 1, 1, 1, 1, 10, 0, 0, 4)).kurbel, { umdrehungen: 10, zeit: 1024 });
  assert.equal(p.kadenzAusKurbel({ umdrehungen: 65535, zeit: 65024 }, { umdrehungen: 1, zeit: 877 }), 88);
  assert.equal(p.kadenzAusKurbel({ umdrehungen: 5, zeit: 5 }, { umdrehungen: 5, zeit: 5 }), null);
});

test('Verbinden holt die Kontrolle, der erste Zielwert startet die Rolle', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  assert.equal(trainer.zustand, 'verbunden');
  assert.deepEqual(attrappe.geschrieben, [[0x00]]);
  trainer.setze(erg(200));
  await bis(() => attrappe.zielwatt().length === 1, 'Zielwatt');
  assert.deepEqual(attrappe.geschrieben.map((b) => b[0]), [0x00, 0x07, 0x05]);
});

test('Befehle nacheinander, nur bei Änderung, der neueste gewinnt', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  attrappe.verzoegerung = 10;
  for (let w = 200; w <= 250; w += 1) trainer.setze(erg(w));
  await bis(() => attrappe.zielwatt().at(-1) === 250, 'letzter Wert');
  await warte(30);
  trainer.setze(erg(250));
  await warte(30);
  assert.equal(attrappe.maxGleichzeitig, 1);
  assert.ok(attrappe.zielwatt().length <= 2, `zu viele Befehle: ${attrappe.zielwatt()}`);
});

test('Messwerte kommen an, geteilte Pakete werden zusammengeführt', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  const werte = [];
  trainer.an('messung', (m) => werte.push(m));
  const daten = attrappe.merkmale[p.UUID.indoorBikeData];
  daten.sende([68, 0, 202, 12, 160, 0, 44, 1]);
  daten.sende([0x41, 0, 50, 0]);
  assert.deepEqual(werte, [{ watt: 300, kadenz: 80 }, { watt: 50, kadenz: 80 }]);
});

test('Abbruch: verbindet neu, holt Kontrolle und setzt den aktuellen Wert', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  const verlauf = [];
  trainer.an('zustand', (z) => verlauf.push(z.zustand));
  trainer.setze(erg(200));
  await bis(() => attrappe.zielwatt().length === 1, 'erster Wert');
  attrappe.verbindbar = false;
  attrappe.reissAb();
  assert.equal(trainer.zustand, 'neuverbinden');
  trainer.setze(erg(320));
  await warte(40);
  attrappe.verbindbar = true;
  attrappe.geschrieben.length = 0;
  await bis(() => attrappe.zielwatt().at(-1) === 320, 'Wert nach Neuverbindung');
  assert.deepEqual(attrappe.geschrieben.map((b) => b[0]), [0x00, 0x07, 0x05]);
  assert.deepEqual(verlauf, ['neuverbinden', 'verbunden']);
  const messungen = [];
  trainer.an('messung', (m) => messungen.push(m.watt));
  attrappe.merkmale[p.UUID.indoorBikeData].sende([68, 0, 0, 0, 160, 0, 44, 1]);
  assert.deepEqual(messungen, [300], 'neue Merkmale sind abonniert, jeder Wert kommt einmal');
});

test('Rolle antwortet nicht mehr: nach drei Fristen neu verbinden', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  attrappe.stumm = true;
  trainer.setze(erg(200));
  await bis(() => trainer.zustand === 'neuverbinden', 'Neuverbindung');
  attrappe.stumm = false;
  await bis(() => trainer.zustand === 'verbunden' && attrappe.verbindungen >= 2, 'wieder da');
  await bis(() => attrappe.zielwatt().at(-1) === 200, 'Zielwert steht wieder');
});

test('Tote Verbindung ohne Ereignis fällt durch fehlende Daten auf', async (t) => {
  const { attrappe, trainer } = await verbunden(t, {}, { datenAlt: 40 });
  trainer.setze(erg(200));
  await bis(() => attrappe.zielwatt().length >= 1, 'erster Wert');
  attrappe.stumm = true;
  await bis(() => trainer.zustand === 'neuverbinden', 'erkannt');
});

test('Kontrolle verweigert: wird neu angefordert, danach kommt der Wert an', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  let sperre = true;
  attrappe.ergebnis = (b) => (sperre && b[0] !== 0x07 ? 0x05 : 0x01);
  trainer.setze(erg(210));
  await bis(() => trainer.meldung === 'Andere App steuert die Rolle', 'Meldung');
  sperre = false;
  await bis(() => trainer.meldung === null, 'Meldung weg');
  assert.equal(attrappe.zielwatt().at(-1), 210);
});

test('Statusmeldung Kontrolle verloren führt zu neuer Anforderung', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  trainer.setze(erg(200));
  await bis(() => attrappe.zielwatt().length === 1, 'erster Wert');
  attrappe.geschrieben.length = 0;
  await warte(10);
  attrappe.merkmale[p.UUID.status].sende([0xff]);
  await bis(() => attrappe.zielwatt().length === 1, 'erneut gesetzt');
  assert.deepEqual(attrappe.geschrieben.map((b) => b[0]), [0x00, 0x07, 0x05]);
});

test('Unzulässiger Wert wird nicht endlos wiederholt', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  attrappe.ergebnis = (b) => (b[0] === 0x05 ? 0x03 : 0x01);
  trainer.setze(erg(2000));
  await warte(60);
  assert.equal(attrappe.zielwatt().length, 1);
  assert.match(trainer.meldung, /lehnt/);
});

test('Widerstand: Bereich der Rolle, bei Ablehnung die andere Schreibweise', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  attrappe.ergebnis = (b) => (b[0] === 0x04 && b.length === 3 ? 0x03 : 0x01);
  trainer.setze({ modus: 'widerstand', wert: 20 });
  await bis(() => attrappe.geschrieben.filter((b) => b[0] === 0x04).length === 2, 'zweiter Versuch');
  assert.deepEqual(attrappe.geschrieben.filter((b) => b[0] === 0x04), [[0x04, 200, 0], [0x04, 200]]);
  const klein = await verbunden(t, { bereich: [0, 0, 100, 0, 1, 0] });
  klein.trainer.setze({ modus: 'widerstand', wert: 50 });
  await bis(() => klein.attrappe.geschrieben.some((b) => b[0] === 0x04), 'Widerstand');
  assert.deepEqual(klein.attrappe.geschrieben.at(-1), [0x04, 50]);
});

test('Entlasten nimmt ERG und Widerstand weg und stoppt', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  trainer.setze(erg(300));
  await bis(() => attrappe.zielwatt().length === 1, 'Last an');
  assert.equal(await trainer.entlaste(), true);
  assert.deepEqual(attrappe.geschrieben.slice(-3), [[0x05, 0, 0], [0x04, 0, 0], [0x08, 1]]);
  attrappe.geschrieben.length = 0;
  attrappe.merkmale[p.UUID.status].sende([0x02, 0x01]);
  await warte(20);
  assert.deepEqual(attrappe.geschrieben, [], 'der eigene Stopp löst nichts aus');
  trainer.setze(erg(150));
  await bis(() => attrappe.zielwatt().includes(150), 'nächstes Training');
  assert.deepEqual(attrappe.geschrieben.map((b) => b[0]), [0x07, 0x05]);
});

test('Entlasten während des Abbruchs: Last geht nach der Neuverbindung weg', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  trainer.setze(erg(300));
  await bis(() => attrappe.zielwatt().length === 1, 'Last an');
  attrappe.reissAb();
  assert.equal(await trainer.entlaste(50), false);
  await bis(() => attrappe.zielwatt().at(-1) === 0, 'entlastet');
});

test('Trennen beendet das Neuverbinden', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  attrappe.verbindbar = false;
  attrappe.reissAb();
  await trainer.trenne();
  attrappe.verbindbar = true;
  await warte(40);
  assert.equal(attrappe.verbindungen, 1);
  assert.equal(trainer.zustand, 'getrennt');
});

test('Ohne Training gibt das Neuverbinden irgendwann auf', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  attrappe.verbindbar = false;
  attrappe.reissAb();
  await bis(() => trainer.zustand === 'getrennt', 'aufgegeben');
});

test('Alte Firmware ohne FTMS läuft über das Wahoo-Merkmal', async (t) => {
  const { attrappe, trainer } = await verbunden(t, { ftms: false });
  assert.deepEqual(attrappe.geschrieben, [[0x20, 0xee, 0xfc]]);
  trainer.setze(erg(200));
  await bis(() => attrappe.geschrieben.length === 2, 'ERG');
  assert.deepEqual(attrappe.geschrieben[1], [0x42, 200, 0]);
  await trainer.entlaste();
  assert.deepEqual(attrappe.geschrieben[2], [0x40, 0xff, 0x3f]);
});

test('Simulator hat dieselbe Schnittstelle', async () => {
  const s = new SimulatorTrainer();
  for (const name of ['verbinde', 'setze', 'entlaste', 'entlasteSofort', 'trenne', 'an']) {
    assert.equal(typeof s[name], 'function');
    assert.equal(typeof FtmsTrainer.prototype[name], 'function');
  }
  await s.verbinde();
  const werte = [];
  s.an('messung', (m) => werte.push(m));
  s.setze(erg(250));
  for (let i = 0; i < 20; i += 1) s.schritt(1000);
  assert.ok(Math.abs(werte.at(-1).watt - 250) < 10);
  s.tritt = false;
  s.schritt(1000);
  assert.deepEqual(werte.at(-1), { watt: 0, kadenz: 0 });
});

test('Abriss mitten im Verbindungsaufbau: zweiter Versuch gelingt', async (t) => {
  const attrappe = new Attrappe();
  const trainer = new FtmsTrainer({ bluetooth: attrappe.bluetooth, zeiten: { ...ZEITEN, datenAlt: 100000 } });
  t.after(() => trainer.trenne());
  let einmal = true;
  attrappe.ergebnis = (b) => {
    if (einmal && b[0] === 0x00) {
      einmal = false;
      attrappe.reissAb();
    }
    return 0x01;
  };
  await trainer.verbinde();
  assert.equal(trainer.zustand, 'verbunden');
  assert.equal(attrappe.verbindungen, 2);
});

test('Nur der Abbruch der Auswahl gilt als Abbruch, ein fehlender Dienst ist ein Fehler', async (t) => {
  const werfe = (name, text) => async () => { throw Object.assign(new Error(text), { name }); };
  const versuche = async (attrappe) => {
    const trainer = new FtmsTrainer({ bluetooth: attrappe.bluetooth, zeiten: ZEITEN });
    t.after(() => trainer.trenne());
    return trainer.verbinde().then(() => null, (fehler) => fehler);
  };
  const auswahl = new Attrappe();
  auswahl.bluetooth.requestDevice = werfe('NotFoundError', 'User cancelled the requestDevice() chooser.');
  assert.equal((await versuche(auswahl)).abgebrochen, true);
  auswahl.bluetooth.requestDevice = werfe('NotFoundError', 'Bluetooth adapter not available.');
  assert.equal((await versuche(auswahl)).abgebrochen, false);
  const pedal = new Attrappe();
  pedal.dienst = werfe('NotFoundError', 'No Services matching UUID found in Device.');
  const fehler = await versuche(pedal);
  assert.ok(fehler && !fehler.abgebrochen);
});

test('Seite kommt nach dem Verlassen zurück: Zielwert geht neu hinaus', async (t) => {
  const { attrappe, trainer } = await verbunden(t);
  trainer.setze(erg(250));
  await bis(() => attrappe.zielwatt().at(-1) === 250, 'Last an');
  await warte(10);
  trainer.entlasteSofort();
  await warte(10);
  assert.equal(attrappe.zielwatt().at(-1), 0);
  trainer.setze(erg(250));
  await bis(() => attrappe.zielwatt().at(-1) === 250, 'Last wieder an');
});
