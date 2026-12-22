// Reine Auswertung des Plans: welcher Tag gilt, wie alt ist er, welche FTP zählt.

import { istFtpGueltig } from './format.js';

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

/** Bibliothek nach Kategorie, Trainings aus dem Tagesplan stehen vorn. */
export function nachKategorie(plan, reihenfolge) {
  const trainings = plan?.trainings ?? [];
  const rang = (t) => (t.quelle === 'coach' ? 0 : 1);
  return reihenfolge
    .map((kategorie) => ({ kategorie, trainings: trainings.filter((t) => t.kategorie === kategorie).sort((a, b) => rang(a) - rang(b)) }))
    .filter((gruppe) => gruppe.trainings.length > 0);
}
