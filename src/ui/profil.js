// Leistungsprofil als SVG: Belastung rot, alles andere blau, Position als weiße Linie.

import { s } from './dom.js';
import { alsUhr } from '../texte.js';

const ACHSE_HOEHE = 22;
const KOPF_HOEHE = 20;
const TEILUNGEN_MIN = [1, 2, 5, 10, 15, 20, 30, 60, 120];
const MARKEN_ABSTAND_PX = 52;

function achsenTeilung(spanneMs, breite) {
  const hoechstens = Math.max(2, Math.floor(breite / MARKEN_ABSTAND_PX));
  const minuten = TEILUNGEN_MIN.find((m) => spanneMs / (m * 60000) <= hoechstens) ?? 240;
  return minuten * 60000;
}

function achse(von, bis, x, breite, hoehe) {
  const teilung = achsenTeilung(bis - von, breite);
  const teile = [];
  for (let t = Math.ceil(von / teilung) * teilung; t <= bis; t += teilung) {
    const px = x(t);
    teile.push(s('line', { x1: px, x2: px, y1: hoehe - ACHSE_HOEHE, y2: hoehe - ACHSE_HOEHE + 5, class: 'achse' }));
    if (px > 10 && px < breite - 40) teile.push(s('text', { x: px, y: hoehe - 4, class: 'achse-text' }, String(t / 60000)));
  }
  teile.push(s('text', { x: breite - 1, y: hoehe - 4, class: 'achse-text ende' }, 'min'));
  return teile;
}

function flaeche(stueck, x, y, grund) {
  const [x1, x2] = [x(stueck.startMs), x(stueck.startMs + stueck.dauerMs)];
  const klasse = `stueck ${stueck.zweck} ${stueck.zustand}${stueck.frei ? ' frei' : ''}`;
  return s('polygon', { points: `${x1},${grund} ${x1},${y(stueck.vonWatt)} ${x2},${y(stueck.bisWatt)} ${x2},${grund}`, class: klasse });
}

/**
 * Zeichnet das Profil in Pixeln.
 * optionen: breite, hoehe, ftp, mitAchse, von und bis in ms (Ausschnitt), mitKopf (Platz für die Position)
 */
export function zeichneProfil(stuecke, optionen) {
  const { breite, hoehe, ftp, mitAchse = false, mitKopf = false } = optionen;
  const gesamt = stuecke.reduce((summe, t) => summe + t.dauerMs, 0);
  const von = optionen.von ?? 0;
  const bis = Math.max(von + 1, optionen.bis ?? gesamt);
  const oben = mitKopf ? KOPF_HOEHE : 0;
  const grund = hoehe - (mitAchse ? ACHSE_HOEHE : 0);
  const hoechste = Math.max(ftp * 1.05, ...stuecke.flatMap((t) => [t.vonWatt ?? ftp, t.bisWatt ?? ftp])) * 1.04;
  const x = (ms) => Math.round((((ms - von) / (bis - von)) * breite) * 10) / 10;
  const y = (watt) => Math.round((grund - ((watt ?? ftp) / hoechste) * (grund - oben)) * 10) / 10;
  const sichtbar = stuecke.filter((t) => t.dauerMs > 0 && t.startMs < bis && t.startMs + t.dauerMs > von);
  const svg = s('svg', { viewBox: `0 0 ${breite} ${hoehe}`, width: breite, height: hoehe, class: 'profil', role: 'img', 'aria-label': `Leistungsprofil, ${alsUhr(gesamt / 1000)}` },
    sichtbar.map((t) => flaeche(t, x, y, grund)));
  if (mitAchse) {
    svg.append(s('line', { x1: 0, x2: breite, y1: y(ftp), y2: y(ftp), class: 'ftp-linie' }), ...achse(von, bis, x, breite, hoehe));
  }
  return { svg, x, oben, grund };
}

/** Kleines Vorschaubild für Listen. */
export function miniProfil(stuecke, ftp) {
  return zeichneProfil(stuecke, { breite: 84, hoehe: 34, ftp }).svg;
}
