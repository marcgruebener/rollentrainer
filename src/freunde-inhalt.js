// Auswahl und Erklärungen für die Fassung ohne Coach.

import { BIBLIOTHEK } from './bibliothek.js';
import { FTP_TEST } from './ftp-test.js';

const ERSETZT = ['FTP-Test 20 min', 'Rampentest'];
export const FREUNDE_BIBLIOTHEK = [...BIBLIOTHEK.filter((t) => !ERSETZT.includes(t.name)), FTP_TEST];

const EINSTIEG = ['Locker 45 min', 'GA1 60 min', 'SST 2x15', '30/30 1x10'];
export const EINSTIEGS_TRAININGS = EINSTIEG.map((name) => FREUNDE_BIBLIOTHEK.find((t) => t.name === name));

/** Je Gruppe: wie es sich anfühlt und wofür, dazu wie oft. */
export const GRUPPEN_TEXTE = {
  GA1: ['Locker, du kannst dich dabei unterhalten. Die Basis für alles andere.', 'So oft du magst.'],
  'SST und Schwelle': ['Zügig bis hart, aber gleichmäßig. Hebt das Tempo, das du lange halten kannst.', '1–2× pro Woche.'],
  'VO2max kurz': ['Sehr hart in kurzen Stücken, z. B. 30 s an und 30 s locker. Verbessert die Ausdauerspitze. Guter Einstieg in harte Trainings.', 'Höchstens 2 harte Tage pro Woche, dazwischen mindestens 1 lockerer.'],
  'VO2max lang': ['Sehr hart über 2 bis 8 min am Stück. Gleiches Ziel wie die kurzen, aber schwerer einzuteilen.', 'Höchstens 2 harte Tage pro Woche, dazwischen mindestens 1 lockerer.'],
  'Over-Under': ['Wechsel knapp über und unter der Schwelle, ohne echte Pause. Für alle, die SST schon gut vertragen.', 'Höchstens 1× pro Woche.'],
  K3: ['Kraft mit dickem Gang und 50–55 Umdrehungen pro Minute. Bei Knieproblemen weglassen.', 'Ab und zu.'],
  SIT: ['Kurze, sehr harte Sprints mit langer Pause. Nur ausgeruht und gut eingerollt.', 'Höchstens 1× pro Woche.'],
  Priming: ['Kurz und locker, macht nicht müde.', 'Am Tag vor einem Rennen, Test oder harten Training.'],
  Test: ['Misst, wo du stehst. Ausgeruht fahren, am Vortag nichts Hartes.', 'Etwa alle 6–8 Wochen.'],
};
