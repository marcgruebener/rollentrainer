// Reine Auswertung des Plans: welcher Tag gilt, wie alt ist er, welche FTP zählt.

import { istFtpGueltig } from './format.js';
import { BIBLIOTHEK } from './bibliothek.js';

const TAG_MS = 86400000;
const VERALTET_AB_TAGEN = 2;

/** Kalendertag in lokaler Zeit als JJJJ-MM-TT. */
export function lokalesDatum(zeit = Date.now()) {
  const d = new Date(zeit);
  const zwei = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}

export function findeTraining(plan, id) {
  return plan?.trainings.find((t) => t.id === id) ?? null;
}

export function tagesansicht(plan, heute) {
  const tage = plan?.tage ?? [];
  return {
    heute: tage.find((t) => t.datum === heute) ?? null,
    naechste: tage.filter((t) => t.datum > heute),
  };
}

/** Veraltet ist ein Plan ohne Eintrag für heute oder mit einem Stand von vor zwei oder mehr Tagen. */
export function planAlter(plan, jetzt = Date.now()) {
  if (!plan) return { tage: null, veraltet: false };
  const tag = (zeit) => Date.parse(`${lokalesDatum(zeit)}T00:00:00Z`);
  const tage = Math.round((tag(jetzt) - tag(Date.parse(plan.stand))) / TAG_MS);
  const ohneHeute = !plan.tage.some((t) => t.datum === lokalesDatum(jetzt));
  return { tage, veraltet: ohneHeute || tage >= VERALTET_AB_TAGEN };
}

/** Ein Handwert gilt, bis der Coach etwas anderes liefert als zum Zeitpunkt der Eingabe. */
export function geltendeFtp(plan, hand) {
  const coach = plan?.ftp.watt ?? null;
  if (hand && istFtpGueltig(hand.watt) && (coach === null || coach === hand.coachBeiEingabe)) {
    return { watt: hand.watt, quelle: 'hand', coach };
  }
  return { watt: coach, quelle: 'coach', coach };
}

const namensschluessel = (t) => t.name.toLowerCase().replace(/\s+/g, '');

/** Trainings des Coachs plus die eingebauten. Bei gleichem Namen gilt die Fassung des Coachs. */
export function alleTrainings(plan, eingebaut = BIBLIOTHEK) {
  const vomCoach = plan?.trainings ?? [];
  const vergeben = new Set(vomCoach.map(namensschluessel));
  return [...vomCoach, ...eingebaut.filter((t) => !vergeben.has(namensschluessel(t)))];
}

const KURZ_BIS_S = 60;
const INTERVALL_AB_PCT = 80;

/** VO2max ist in kurze (30/30, 40/20) und lange Intervalle geteilt, sonst wird die Liste zu lang. */
function gruppenName(training) {
  if (training.kategorie === 'SST') return 'SST und Schwelle';
  if (training.kategorie !== 'VO2max') return training.kategorie;
  const schritte = training.abschnitte.flatMap((a) => (a.typ === 'block' ? a.schritte : [a])).filter((s) => s.zweck === 'belastung' && !(s.pct < INTERVALL_AB_PCT));
  return Math.max(...schritte.map((s) => s.dauer)) <= KURZ_BIS_S ? 'VO2max kurz' : 'VO2max lang';
}

/** Bibliothek in Gruppen: Trainings aus dem Tagesplan vorn, danach nach Name, Zahlen der Größe nach. */
export function bibliotheksGruppen(plan, reihenfolge, eingebaut = BIBLIOTHEK) {
  const rang = (t) => (t.quelle === 'coach' ? 0 : 1);
  const ordne = (a, b) => rang(a) - rang(b) || a.name.localeCompare(b.name, 'de', { numeric: true });
  const gruppen = new Map();
  for (const kategorie of reihenfolge) {
    const trainings = alleTrainings(plan, eingebaut).filter((t) => t.kategorie === kategorie).sort(ordne);
    for (const name of [...new Set(trainings.map(gruppenName))].sort()) gruppen.set(name, trainings.filter((t) => gruppenName(t) === name));
  }
  return [...gruppen].map(([name, trainings]) => ({ name, trainings }));
}
