import test from 'node:test';
import assert from 'node:assert/strict';
import { BIBLIOTHEK } from '../src/bibliothek.js';
import { demoPlan } from '../src/demo-plan.js';
import { alleTrainings, bibliotheksGruppen } from '../src/plan-logik.js';
import { KATEGORIEN, pruefePlan } from '../src/format.js';
import { erstelleFahrt, gesamtMs, starteFahrt, tickeFahrt, zeitleiste } from '../src/engine.js';
import { beispielplan, START } from './hilfen.mjs';

const finde = (name) => BIBLIOTHEK.find((t) => t.name === name);
const belastungMin = (name) => zeitleiste(erstelleFahrt(finde(name), 200)).filter((s) => s.zweck === 'belastung').reduce((s, x) => s + x.dauerMs, 0) / 60000;

test('Bibliothek erfüllt den Vertrag, Namen und Kennungen sind eindeutig', () => {
  const plan = beispielplan();
  plan.trainings.push(...BIBLIOTHEK);
  assert.deepEqual(pruefePlan(plan), { fehler: [], warnungen: [] });
  assert.equal(new Set(BIBLIOTHEK.map((t) => t.name)).size, BIBLIOTHEK.length);
  assert.ok(BIBLIOTHEK.every((t) => t.quelle === 'bibliothek'));
});

test('Belastungszeit passt zum Namen', () => {
  const soll = {
    '4x4 min': 16, '5x5 min': 25, '6x3 min': 18, 'Harter Start 4x4 min': 16, 'Harter Start 5x5 min': 25, 'Harter Start 6x3 min': 18,
    'Harter Start absteigend 4x5 min': 20, 'Tempowechsel 5x5 min': 25, 'XCO-Start 3x6 min': 18, 'Pyramide 1-2-3-4-3-2-1 min': 16,
    'Pyramide 2x 1-2-3-2-1 min': 18, 'Pyramide 3x 30-60-90-60-30 s': 13.5, 'Pyramide abwärts 2x 4-3-2-1 min': 20,
    '40/20 3x10': 20, '30/15 3x13': 19.5, '30/30 3x10': 15, 'SIT 5x30 s': 2.5, 'sSIT 3x10x10 s': 5, 'SIT-Pyramide 2x 10-20-30-20-10 s': 3, 'SIT-Pyramide 3x 10-20-30-20-10 s': 4.5,
    'SST-Treppe 3x15': 45, 'SST-Wellen 3x12': 36, 'SST mit Antritten 3x12': 36, 'SST mit VO2-Finish 2x15': 30,
  };
  for (const [name, minuten] of Object.entries(soll)) assert.equal(belastungMin(name), minuten, name);
  for (const { name } of BIBLIOTHEK.filter((t) => /^(Over-Unders|SST|Schwelle|K3) \d+x\d+$/.test(t.name))) {
    const [, saetze, minuten] = name.match(/(\d+)x(\d+)$/).map(Number);
    assert.equal(belastungMin(name), saetze * minuten, name);
  }
});

test('GA1 und Priming dauern so lange, wie der Name sagt', () => {
  const mitDauer = BIBLIOTHEK.filter((t) => ['GA1', 'Priming'].includes(t.kategorie));
  for (const t of mitDauer) assert.equal(gesamtMs(erstelleFahrt(t, 200)) / 60000, Number(t.name.match(/(\d+) min$/)[1]), t.name);
});

test('Formate mit fester Dauer treffen Gesamtzeit und Belastungszeit der Vorlage', () => {
  // Name: [Gesamtminuten, Belastungsminuten]
  const soll = {
    'Fatmax 60 min': [60, 60], 'Fatmax 150 min': [150, 126], 'GA1 mit Fatmax 2x10 60 min': [60, 20], 'GA1 mit Fatmax 20-10 90 min': [90, 30],
    'GA1 mit Fatmax 4x10 120 min': [120, 40], 'GA1 mit Fatmax 20-10-10 120 min': [120, 40], 'GA1 mit Kadenzprogramm 60 min': [60, 16],
    'GA1 mit Kadenzprogramm 120 min': [120, 16], 'SST 3x8': [75, 24], 'SST 2x25': [80, 50], 'SST mit hartem Start 3x10': [120, 30], 'Progressiv 3 h': [180, 75],
    '30/30 3x8 + SST 3x20': [270, 72], '30/30 3x8 + Fatmax 3x20': [270, 72], '30/30 3x6': [60, 9], '30/30 3x20': [150, 30], '30/15 3x11': [90, 16.5],
    '40/20 4x10': [120, 80 / 3], 'Fatmax-Wechsel 2x20 min': [90, 8], 'Fatmax-Wechsel 4x20 min': [150, 16], 'Fatmax-Wechsel 2x25 min': [120, 10],
    '6x4 min': [90, 24], 'Harter Start 5x4 min': [75, 20], 'Harter Start 5x2 min': [60, 10], 'Harter Start 2x5 + 3x5 min': [75, 25],
    'Laktatabbau 4x4 min': [60, 16], 'Laktatabbau 6x4 min': [90, 24], 'SIT aus schwerem Gang 8x20 s': [90, 8 / 3], 'SIT 3x3x30 s': [90, 4.5],
    'Vorbelastung 55 min': [55, 5], 'Vorbelastung 90 min': [90, 13],
  };
  for (const [name, [gesamt, belastung]] of Object.entries(soll)) {
    assert.ok(finde(name), `${name} fehlt`);
    assert.equal(gesamtMs(erstelleFahrt(finde(name), 200)) / 60000, gesamt, name);
    assert.ok(Math.abs(belastungMin(name) - belastung) < 1e-6, `${name}: ${belastungMin(name)}`);
  }
});

test('keine Doubletten: kein Training hat dieselben Belastungen und Pausen wie ein anderes', () => {
  // In GA1 macht auch die Länge des lockeren Teils den Unterschied, sonst zählen nur Belastungen und Pausen.
  const bild = (t) => JSON.stringify([t.kategorie === 'GA1' && gesamtMs(erstelleFahrt(t, 200)), ...zeitleiste(erstelleFahrt(t, 200)).filter((s) => ['belastung', 'pause'].includes(s.zweck)).map((s) => [s.zweck, s.dauerMs, s.vonWatt, s.bisWatt])]);
  const bilder = new Map();
  for (const t of BIBLIOTHEK) {
    assert.equal(bilder.get(bild(t)), undefined, `${t.name} gleicht ${bilder.get(bild(t))}`);
    bilder.set(bild(t), t.name);
  }
});

test('Mischformen landen in der passenden Gruppe', () => {
  const gruppe = (name) => bibliotheksGruppen(null, KATEGORIEN).find((g) => g.trainings.some((t) => t.name === name)).name;
  assert.equal(gruppe('30/30 3x8 + Fatmax 3x20'), 'VO2max kurz');
  assert.equal(gruppe('Fatmax-Wechsel 2x20 min'), 'VO2max kurz');
  assert.equal(gruppe('Harter Start 5x2 min'), 'VO2max kurz');
  assert.equal(gruppe('Tempowechsel 5x5 min'), 'VO2max lang');
  assert.equal(gruppe('Laktatabbau 6x4 min'), 'Over-Under');
});

test('jedes Training läuft bis zum Ende durch und dauert genau wie geplant', () => {
  for (const t of BIBLIOTHEK) {
    const fahrt = erstelleFahrt(t, 200);
    const geplant = gesamtMs(fahrt);
    starteFahrt(fahrt, START);
    let zeit = START;
    while (fahrt.status !== 'fertig' && zeit - START <= geplant) tickeFahrt(fahrt, zeit += 1000);
    assert.equal(fahrt.ende, 'komplett', t.name);
    assert.equal(zeit - START, geplant, t.name);
  }
});

test('bei gleichem Namen gilt die Fassung des Coachs, sonst kommen alle eingebauten dazu', () => {
  const plan = beispielplan();
  plan.trainings.push({ ...finde('SST 3x15'), id: 'coach-sst', name: 'SST  3X15', beschreibung: 'vom Coach' });
  const gleiche = alleTrainings(plan).filter((t) => /^sst\s+3x15$/i.test(t.name));
  assert.deepEqual(gleiche.map((t) => t.id), ['coach-sst']);
  assert.equal(alleTrainings(plan).length, plan.trainings.length + BIBLIOTHEK.length - 1);
});

test('Bibliothek ist mit Plan, in der Demo und ganz ohne Plan vollständig', () => {
  for (const plan of [beispielplan(), demoPlan('2026-12-28', '2026-12-28T10:00:00.000Z'), null]) {
    const gruppen = bibliotheksGruppen(plan, KATEGORIEN);
    assert.deepEqual(gruppen.map((g) => g.name), ['GA1', 'SST und Schwelle', 'VO2max kurz', 'VO2max lang', 'Over-Under', 'K3', 'SIT', 'Priming', 'Test']);
    assert.equal(gruppen.reduce((s, g) => s + g.trainings.length, 0), alleTrainings(plan).length);
  }
  const lang = bibliotheksGruppen(null, KATEGORIEN).find((g) => g.name === 'VO2max lang').trainings.map((t) => t.name);
  assert.deepEqual(lang.slice(0, 3), ['4x4 min', '4x5 min', '4x8 min']);
});
