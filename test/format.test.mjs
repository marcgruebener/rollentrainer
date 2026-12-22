import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pruefePlan, istDatum, plusTage } from '../src/format.js';
import { beispielplan } from './hilfen.mjs';

const fehlerNach = (aendere) => {
  const plan = beispielplan();
  aendere(plan);
  return pruefePlan(plan).fehler.join('\n');
};

test('gültiger Plan hat weder Fehler noch Warnungen', () => {
  assert.deepEqual(pruefePlan(beispielplan()), { fehler: [], warnungen: [] });
});

test('das Training aus dem Vertrag ist gültig', async () => {
  const text = await readFile(new URL('../docs/datenformat.md', import.meta.url), 'utf8');
  const vertrag = JSON.parse(text.match(/```json\n([\s\S]*?)```/)[1]);
  const plan = { ...beispielplan(), ftp: vertrag.ftp, stand: vertrag.stand };
  plan.trainings.push(...vertrag.trainings);
  plan.tage[1] = { ...vertrag.tage[0], datum: plan.tage[1].datum };
  assert.deepEqual(pruefePlan(plan), { fehler: [], warnungen: [] });
});

const faelle = [
  ['falsche Version', (p) => { p.version = 2; }, /version/],
  ['Stand ohne Zeitzone', (p) => { p.stand = '2026-12-22T06:00:00'; }, /stand/],
  ['FTP als Text', (p) => { p.ftp.watt = '300'; }, /ftp\.watt/],
  ['Prozent zu hoch', (p) => { p.trainings[0].abschnitte[1].schritte[0].pct = 365; }, /schritte\[0\]\.pct/],
  ['zwei Nachkommastellen', (p) => { p.trainings[0].abschnitte[1].schritte[0].pct = 115.87; }, /Nachkommastelle/],
  ['Dauer zu kurz', (p) => { p.trainings[0].abschnitte[0].dauer = 4; }, /dauer/],
  ['Dauer mit Bruchteil', (p) => { p.trainings[0].abschnitte[0].dauer = 60.5; }, /dauer/],
  ['Rampe im Block', (p) => { p.trainings[0].abschnitte[1].schritte[0].typ = 'rampe'; }, /nur "konstant"/],
  ['unbekannter Zweck', (p) => { p.trainings[0].abschnitte[0].zweck = 'warmup'; }, /zweck/],
  ['41 Wiederholungen', (p) => { p.trainings[0].abschnitte[1].wiederholungen = 41; }, /wiederholungen/],
  ['Block ohne Gruppe', (p) => { delete p.trainings[0].abschnitte[1].gruppe; }, /gruppe/],
  ['Kategorie unbekannt', (p) => { p.trainings[0].kategorie = 'Sprint'; }, /kategorie/],
  ['Verweis ins Leere', (p) => { p.tage[0].trainingId = 'x'; }, /gibt es in trainings nicht/],
  ['Rolle ohne Training', (p) => { p.tage[0].trainingId = null; }, /Pflicht/],
  ['Draußen ohne Rollenvariante', (p) => { p.tage[1].art = 'draussen'; }, /Pflicht/],
  ['Ruhetag mit Training', (p) => { p.tage[1].trainingId = 't1'; }, /muss bei art "off" null/],
  ['doppelte Trainings-ID', (p) => { p.trainings.push(p.trainings[0]); }, /doppelt/],
  ['nur sieben Tage', (p) => { p.tage.pop(); }, /8 Einträge/],
  ['doppeltes Datum', (p) => { p.tage[2].datum = p.tage[1].datum; }, /lückenlos/],
  ['ungültiges Datum', (p) => { p.tage[0].datum = '2026-02-30'; }, /datum/],
  ['frei ohne Belastung', (p) => { p.trainings[0].abschnitte = [{ typ: 'frei', name: 'Test', zweck: 'pause', dauer: 60 }]; }, /frei/],
  ['frei ohne Dauer', (p) => { p.trainings[0].abschnitte = [{ typ: 'frei', name: 'Test', zweck: 'belastung' }]; }, /dauer/],
];
for (const [name, aendere, muster] of faelle) {
  test(`Fehler: ${name}`, () => assert.match(fehlerNach(aendere), muster));
}

test('Unsinn wirft nicht, sondern meldet Fehler', () => {
  for (const wert of [null, [], 'x', 5, {}, { version: 1, tage: [null], trainings: [null] }]) {
    assert.ok(pruefePlan(wert).fehler.length > 0);
  }
  assert.ok(fehlerNach((p) => { p.trainings[0].abschnitte = [null, 3, { typ: 'block', schritte: [null] }]; }).length > 0);
});

test('unbekannte Felder sind Warnungen, keine Fehler', () => {
  const plan = beispielplan();
  plan.trainings[0].watt = 300;
  const { fehler, warnungen } = pruefePlan(plan);
  assert.deepEqual(fehler, []);
  assert.match(warnungen[0], /watt/);
});

test('Datumsrechnung über Jahreswechsel und Sommerzeit', () => {
  assert.equal(plusTage('2026-12-31', 1), '2027-01-01');
  assert.equal(plusTage('2027-03-27', 2), '2027-03-29');
  assert.equal(istDatum('2028-02-29'), true);
  assert.equal(istDatum('2027-02-29'), false);
});

test('Blöcke ohne Belastung sind erlaubt, z. B. Opener beim Einrollen', () => {
  const plan = beispielplan();
  plan.trainings[0].abschnitte[1].schritte.forEach((s) => { s.zweck = 'einrollen'; });
  assert.deepEqual(pruefePlan(plan).fehler, []);
});
