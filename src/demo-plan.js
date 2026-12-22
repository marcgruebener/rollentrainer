// Beispielplan für ?demo=1. Erfundene Werte, Daten relativ zu heute.

import { plusTage } from './format.js';

const konstant = (name, zweck, dauer, pct, zusatz = {}) => ({ typ: 'konstant', name, zweck, dauer, pct, ...zusatz });
const rampe = (name, zweck, dauer, vonPct, bisPct) => ({ typ: 'rampe', name, zweck, dauer, vonPct, bisPct });
const block = (name, wiederholungen, schritte, zusatz = {}) => ({ typ: 'block', name, gruppe: 'haupt', wiederholungen, schritte, ...zusatz });
const einrollen = (dauer = 600) => rampe('Einrollen', 'einrollen', dauer, 45, 70);
const ausrollen = (dauer = 600) => rampe('Ausrollen', 'ausrollen', dauer, 55, 40);
const training = (id, name, kategorie, quelle, beschreibung, abschnitte, zusatz = {}) => ({ id, name, kategorie, quelle, beschreibung, abschnitte, ...zusatz });

const kurz = () => [konstant('30 s hart', 'belastung', 30, 120), konstant('30 s locker', 'pause', 30, 50)];
const overUnder = () => [konstant('2 min unter', 'belastung', 120, 92), konstant('1 min über', 'belastung', 60, 106), konstant('2 min unter', 'belastung', 120, 92), konstant('1 min über', 'belastung', 60, 106), konstant('Pause', 'pause', 240, 50)];

const TRAININGS = [
  training('demo-3030', '30/30 3x8', 'VO2max', 'coach', 'Drei Blöcke, gleichmäßig fahren, nicht zu hart starten.', [
    einrollen(), block('Block 1', 8, kurz()), konstant('Blockpause', 'pause', 300, 50), block('Block 2', 8, kurz()),
    konstant('Blockpause', 'pause', 300, 50), block('Block 3', 8, kurz()), ausrollen(),
  ]),
  training('demo-ga1', 'GA1 60 min', 'GA1', 'coach', 'Ruhig durchrollen.', [
    einrollen(300), konstant('Grundlage', 'belastung', 3000, 65, { kadenz: [85, 95] }), ausrollen(300),
  ], { hfBand: [115, 130] }),
  training('demo-sst', 'SST 3x15', 'SST', 'bibliothek', 'Knapp unter der Schwelle.', [
    einrollen(), block('SST', 3, [konstant('15 min SST', 'belastung', 900, 90), konstant('Pause', 'pause', 300, 50)], { letztePauseWeglassen: true }), ausrollen(),
  ]),
  training('demo-ou', 'Over-Under 3x6', 'Over-Under', 'bibliothek', 'Wechsel über und unter der Schwelle.', [
    einrollen(), block('Over-Under', 3, overUnder(), { letztePauseWeglassen: true }), ausrollen(),
  ]),
  training('demo-k3', 'K3 4x5', 'K3', 'bibliothek', 'Niedrige Trittfrequenz, ruhiger Oberkörper.', [
    einrollen(), block('K3', 4, [konstant('5 min K3', 'belastung', 300, 85, { kadenz: [50, 55], hinweis: 'Sitzen bleiben' }), konstant('Pause', 'pause', 180, 50)], { letztePauseWeglassen: true }), ausrollen(),
  ]),
  training('demo-test', '20-min-Test', 'Test', 'bibliothek', 'ERG aus, Widerstand von Hand.', [
    einrollen(), konstant('Aktivierung', 'belastung', 60, 105), konstant('Locker', 'pause', 240, 50),
    { typ: 'frei', name: '20 min alles', zweck: 'belastung', dauer: 1200 }, ausrollen(),
  ]),
];

const WOCHE = [
  { art: 'rolle', titel: '30/30 3x8', hinweis: 'Vorher Kohlenhydrate', trainingId: 'demo-3030', vorlaeufig: false },
  { art: 'off', titel: 'Ruhetag', trainingId: null },
  { art: 'draussen', titel: 'Grundlage 2 h', hinweis: 'Bei Eis auf die Rolle', trainingId: 'demo-ga1', vorlaeufig: false },
  { art: 'kraft', titel: 'Kraft Beine', trainingId: null },
  { art: 'rolle', titel: 'SST 3x15', trainingId: 'demo-sst', vorlaeufig: true },
  { art: 'lauf', titel: 'Lockerer Lauf 30 min', trainingId: null, vorlaeufig: true },
  { art: 'draussen', titel: 'Lange Tour', trainingId: 'demo-ga1', vorlaeufig: true },
  { art: 'off', titel: 'Ruhetag', trainingId: null, vorlaeufig: true },
];

export function demoPlan(heute, stand) {
  return {
    version: 1,
    stand,
    ftp: { watt: 250, seit: plusTage(heute, -14) },
    tage: WOCHE.map((tag, i) => ({ datum: plusTage(heute, i), ...tag })),
    trainings: JSON.parse(JSON.stringify(TRAININGS)),
  };
}
