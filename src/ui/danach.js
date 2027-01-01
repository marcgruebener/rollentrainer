// Zusammenfassung nach dem Training und beim Blättern im Verlauf.

import { h, kopiere, setzeText } from './dom.js';
import { kopfzeile } from './bausteine.js';
import { ftpTestKarte } from './ftp.js';
import { alsUhr, alsZeitpunkt, coachText, einzelwerte, endeText, mitVorzeichen, satzText, umstiegText } from '../texte.js';

const kennzahl = (titel, wert, zusatz = '') => h('div', { class: 'kennzahl' }, h('small', {}, titel), h('strong', {}, wert), h('small', {}, zusatz));

export function baueDanach(app, { eintrag, frisch }) {
  const { belastung } = eintrag;
  const text = coachText(eintrag);
  const kopierText = app.ohneCoach ? 'Zusammenfassung kopieren' : 'Text für den Coach kopieren';
  const textfeld = h('pre', { class: 'coachtext', hidden: true }, text);
  const knopf = h('button', { class: `knopf ${app.ohneCoach ? '' : 'haupt riesig'}` }, kopierText);
  knopf.addEventListener('click', async () => {
    const ok = await kopiere(text);
    setzeText(knopf, ok ? 'Kopiert' : 'Kopieren ging nicht, Text unten markieren');
    textfeld.hidden = ok;
    if (ok) setTimeout(() => setzeText(knopf, kopierText), 2500);
  });
  const wdh = eintrag.saetze.filter((x) => x.block).reduce((summe, x) => summe + x.gefahren, 0);
  const wurzel = h('main', { class: 'seite hell' },
    kopfzeile(!frisch ? 'Training' : eintrag.ende === 'komplett' ? 'Geschafft' : 'Beendet', { zurueck: () => app.zeige(frisch ? 'heute' : 'einstellungen') }),
    h('h2', {}, eintrag.name),
    h('p', {}, `${alsZeitpunkt(eintrag.begonnen)} · ${endeText(eintrag)}`),
    eintrag.umstieg ? h('p', {}, umstiegText(eintrag)) : null,
    app.nurFluechtig ? h('p', { class: 'meldung achtung' }, 'Der Browser speichert nichts dauerhaft. Kopiere den Text, bevor du die Seite schließt.') : null,
    app.ohneCoach && eintrag.ftpTest ? ftpTestKarte(app, eintrag, frisch) : null,
    h('div', { class: 'kennzahlen' },
      kennzahl('Dauer', alsUhr(eintrag.dauerMs / 1000)),
      kennzahl('Ø Belastung', belastung.schnittWatt === null ? '–' : `${belastung.schnittWatt} W`, belastung.sollWatt === null ? '' : `Ziel ${belastung.sollWatt} W`),
      kennzahl('Offset', `${mitVorzeichen(eintrag.offset)} W`, eintrag.sprintOffset == null ? '' : `Sprints ${mitVorzeichen(eintrag.sprintOffset)} W`),
      kennzahl('Wiederholungen', wdh > 0 ? String(wdh) : '–')),
    eintrag.saetze.length > 0 ? h('ul', { class: 'saetze' }, eintrag.saetze.map((x) => h('li', {}, satzText(x), einzelwerte(x) ? h('small', {}, `einzeln ${einzelwerte(x)} W`) : null))) : h('p', {}, 'Keine Belastung gefahren.'),
    knopf, textfeld,
    h('button', { class: 'knopf', onclick: () => app.zeige('heute') }, 'Zum Start'));
  return { wurzel };
}
