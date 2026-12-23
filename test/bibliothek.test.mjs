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
    '40/20 3x10': 20, '30/15 3x13': 19.5, '30/30 3x10': 15, 'SIT 5x30 s': 2.5, 'sSIT 3x10x10 s': 5, 'SIT-Pyramide 2x 10-20-30-20-10 s': 3,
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
