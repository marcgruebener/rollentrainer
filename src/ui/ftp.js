// FTP in der Fassung ohne Coach: Startwert schätzen, von Hand eingeben, Testergebnis übernehmen.

import { h, setzeText } from './dom.js';
import { istFtpGueltig } from '../format.js';
import { FTP_ANTEIL, FTP_TEST, GEWICHT_KG, NIVEAUS, schaetzeFtp } from '../ftp-test.js';

const HERKUNFT = { hand: 'von Hand eingetragen', geschaetzt: 'grob geschätzt', test: 'aus dem FTP-Test' };
const datumText = (tag) => tag.split('-').reverse().join('.');

export function herkunftText(app) {
  const { art = 'hand', am = null } = app.speicher.lies('ftpHand') ?? {};
  return `${HERKUNFT[art]}${am ? `, ${datumText(am)}` : ''}`;
}

export const istGeschaetzt = (app) => app.speicher.lies('ftpHand')?.art === 'geschaetzt';

function eingabe(app, nachher) {
  const feld = h('input', { type: 'number', id: 'ftp', inputmode: 'numeric', min: 50, max: 600, step: 1 });
  const fehler = h('p', { class: 'meldung achtung', role: 'alert', hidden: true }, 'Bitte eine ganze Zahl von 50 bis 600 eingeben.');
  const speichere = (ereignis) => {
    ereignis.preventDefault();
    const watt = Number(feld.value);
    fehler.hidden = istFtpGueltig(watt);
    if (!fehler.hidden) return;
    feld.value = '';
    app.setzeFtp(watt, 'hand');
    nachher();
  };
  return h('form', { onsubmit: speichere }, h('label', { for: 'ftp' }, 'Meine FTP in Watt:'), feld, fehler,
    h('button', { class: 'knopf haupt', onclick: speichere }, 'Speichern'));
}

function schaetzung(app, nachher) {
  const gewicht = h('input', { type: 'number', id: 'gewicht', inputmode: 'numeric', min: GEWICHT_KG[0], max: GEWICHT_KG[1], step: 1 });
  const fehler = h('p', { class: 'meldung achtung', role: 'alert', hidden: true }, `Bitte erst das Gewicht eingeben, ${GEWICHT_KG[0]} bis ${GEWICHT_KG[1]} kg.`);
  const waehle = (proKg) => {
    const watt = schaetzeFtp(Number(gewicht.value), proKg);
    fehler.hidden = watt !== null;
    if (watt === null) return;
    app.setzeFtp(watt, 'geschaetzt');
    nachher();
  };
  return h('details', { class: 'schaetzung' }, h('summary', {}, 'Ich kenne meine FTP nicht'),
    h('p', {}, 'Dann starten wir mit einem vorsichtigen Schätzwert. Genau wird es mit dem FTP-Test.'),
    h('label', { for: 'gewicht' }, 'Dein Gewicht in kg (wird nicht gespeichert):'), gewicht, fehler,
    h('p', {}, 'Wie viel fährst du?'),
    NIVEAUS.map(({ text, proKg }) => h('button', { class: 'knopf', onclick: () => waehle(proKg) }, text)));
}

export function ftpFormular(app, nachher) {
  return [eingabe(app, nachher), schaetzung(app, nachher)];
}

export function ftpKarteOhneCoach(app) {
  const wert = h('p');
  const aktualisiere = () => {
    const { watt } = app.ftp();
    setzeText(wert, watt === null ? 'Noch keine FTP eingetragen.' : `${watt} W, ${herkunftText(app)}`);
  };
  aktualisiere();
  const test = h('button', { class: 'knopf', onclick: () => app.bereiteVor(FTP_TEST) }, 'FTP-Test fahren');
  return { element: h('section', { class: 'karte' }, h('h2', {}, 'FTP'), wert, ftpFormular(app, aktualisiere), test), aktualisiere };
}

const EINTEILUNG = {
  gut: 'Gut eingeteilt, der Wert passt.',
  'zu-schnell': 'Du bist zu schnell gestartet und hinten eingebrochen. Deine FTP liegt vermutlich etwas höher. Beim nächsten Mal ruhiger beginnen.',
  'zu-langsam': 'Du hattest am Ende noch Reserven. Deine FTP liegt vermutlich etwas höher. Beim nächsten Mal etwas härter beginnen.',
  unklar: 'Die Einteilung ließ sich nicht bestimmen.',
};
const OHNE_ERGEBNIS = {
  abgebrochen: 'Die 20 min sind nicht komplett gefahren, deshalb gibt es keinen neuen Wert.',
  messwerte: 'Es fehlen zu viele Wattwerte der Rolle, deshalb gibt es keinen neuen Wert. Bleib beim nächsten Mal nah an der Rolle.',
};

/** Ergebnis nach dem Test. Übernommen wird nur auf Tipp und nur direkt danach. */
export function ftpTestKarte(app, { ftpTest: e }, frisch) {
  if (e.grund) return h('section', { class: 'karte' }, h('h2', {}, 'Kein Testergebnis'), h('p', {}, OHNE_ERGEBNIS[e.grund]));
  const gueltig = istFtpGueltig(e.ftp);
  const alt = app.ftp().watt;
  const knopf = h('button', { class: 'knopf haupt riesig', onclick: () => {
    app.setzeFtp(e.ftp, 'test');
    setzeText(knopf, `${e.ftp} W übernommen`);
    knopf.disabled = true;
  } }, `${e.ftp} W übernehmen`);
  return h('section', { class: 'karte gross' }, h('p', { class: 'karte-vor' }, 'Deine neue FTP'), h('h2', {}, `${e.ftp} W`),
    h('p', {}, `${Math.round(FTP_ANTEIL * 100)} % von Ø ${e.schnitt} W über 20 min.${frisch && alt !== null ? ` Bisher: ${alt} W.` : ''}`),
    h('p', {}, `Je 5 min: ${e.viertel.map((w) => w ?? '–').join(' / ')} W. ${EINTEILUNG[e.einteilung]}`),
    e.pausen > 0 ? h('p', { class: 'meldung achtung' }, 'Der Test war unterbrochen. Durch die Erholung ist der Wert eher zu hoch.') : null,
    frisch && gueltig ? knopf : null);
}
