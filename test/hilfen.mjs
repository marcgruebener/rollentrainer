import { erstelleFahrt, starteFahrt, tickeFahrt, nimmMesswert } from '../src/engine.js';

export const START = 1_800_000_000_000;
export const TESTCODE = 'TESTTESTTESTTEST2345';

const konstant = (name, zweck, dauer, pct) => ({ typ: 'konstant', name, zweck, dauer, pct });

export const block = (name, wiederholungen, zusatz = {}) => ({
  typ: 'block', name, gruppe: 'haupt', wiederholungen,
  schritte: [konstant('30 s hart', 'belastung', 30, 120), konstant('30 s locker', 'pause', 30, 50)],
  ...zusatz,
});
export const einrollen = (dauer = 60) => ({ typ: 'rampe', name: 'Einrollen', zweck: 'einrollen', dauer, vonPct: 50, bisPct: 80 });
export const blockpause = (dauer = 60) => konstant('Blockpause', 'pause', dauer, 50);
export const ausrollen = (dauer = 60) => konstant('Ausrollen', 'ausrollen', dauer, 45);

export const training = (abschnitte, zusatz = {}) => ({
  id: 't1', name: 'Test', kategorie: 'VO2max', quelle: 'coach', beschreibung: '', abschnitte, ...zusatz,
});

/** Einrollen 60 s, 3 Blöcke mit je 3x 30/30, dazwischen 60 s Pause, Ausrollen 60 s. */
export const dreiBloecke = (wdh = 3) => training([
  einrollen(), block('Block 1', wdh), blockpause(), block('Block 2', wdh), blockpause(), block('Block 3', wdh), ausrollen(),
]);

/** SST 3x15 min mit 5 min Pause, letzte Pause entfällt. */
export const langeIntervalle = () => training([
  einrollen(),
  block('SST', 3, {
    letztePauseWeglassen: true,
    schritte: [konstant('15 min', 'belastung', 900, 90), konstant('Pause', 'pause', 300, 50)],
  }),
  ausrollen(),
], { kategorie: 'SST' });

/** Fährt in 250-ms-Schritten bis zur Sekunde s nach START und tritt dabei gleichmäßig. */
export class Fahrer {
  constructor(vorlage, ftp = 200) {
    this.fahrt = erstelleFahrt(vorlage, ftp);
    this.jetzt = START;
  }

  start() {
    starteFahrt(this.fahrt, this.jetzt);
    return this;
  }

  fahre(sekunden, messung = { watt: 200, kadenz: 90 }) {
    const ende = this.jetzt + sekunden * 1000;
    while (this.jetzt < ende) {
      this.jetzt += 250;
      if (messung && this.jetzt % 1000 === 0) nimmMesswert(this.fahrt, messung, this.jetzt);
      tickeFahrt(this.fahrt, this.jetzt);
    }
    return this;
  }
}

export function beispielplan(heute = '2026-12-22') {
  const tag = (i) => new Date(Date.parse(`${heute}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
  return {
    version: 1,
    stand: `${heute}T06:00:00+01:00`,
    ftp: { watt: 200, seit: '2026-12-01' },
    tage: Array.from({ length: 8 }, (_, i) => (i === 0
      ? { datum: tag(i), art: 'rolle', titel: 'Intervalle', hinweis: null, trainingId: 't1', vorlaeufig: false }
      : { datum: tag(i), art: 'off', titel: 'Ruhetag', trainingId: null })),
    trainings: [dreiBloecke()],
  };
}
