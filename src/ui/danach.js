// Zusammenfassung nach dem Training und beim Blättern im Verlauf.

import { h, setzeText } from './dom.js';
import { kopfzeile } from './bausteine.js';
import { alsUhr, alsZeitpunkt, coachText, einzelwerte, mitVorzeichen, satzText } from '../texte.js';

async function kopiere(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const feld = h('textarea', { class: 'unsichtbar', readonly: true }, text);
    document.body.append(feld);
    feld.select();
    feld.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    feld.remove();
    return ok;
  }
}

const kennzahl = (titel, wert, zusatz = '') => h('div', { class: 'kennzahl' }, h('small', {}, titel), h('strong', {}, wert), h('small', {}, zusatz));

export function baueDanach(app, { eintrag, frisch }) {
  const { belastung } = eintrag;
  const text = coachText(eintrag);
  const textfeld = h('pre', { class: 'coachtext', hidden: true }, text);
  const knopf = h('button', { class: 'knopf haupt riesig' }, 'Text für den Coach kopieren');
  knopf.addEventListener('click', async () => {
    const ok = await kopiere(text);
    setzeText(knopf, ok ? 'Kopiert' : 'Kopieren ging nicht, Text unten markieren');
    textfeld.hidden = ok;
    if (ok) setTimeout(() => setzeText(knopf, 'Text für den Coach kopieren'), 2500);
  });
  const wdh = eintrag.saetze.filter((x) => x.block).reduce((summe, x) => summe + x.gefahren, 0);
  const wurzel = h('main', { class: 'seite hell' },
    kopfzeile(!frisch ? 'Training' : eintrag.ende === 'komplett' ? 'Geschafft' : 'Beendet', { zurueck: () => app.zeige(frisch ? 'heute' : 'einstellungen') }),
    h('h2', {}, eintrag.name),
    h('p', {}, `${alsZeitpunkt(eintrag.begonnen)} · ${eintrag.ende === 'komplett' ? 'komplett gefahren' : 'vorzeitig beendet'}`),
    app.nurFluechtig ? h('p', { class: 'meldung achtung' }, 'Der Browser speichert nichts dauerhaft. Kopiere den Text, bevor du die Seite schließt.') : null,
    h('div', { class: 'kennzahlen' },
      kennzahl('Dauer', alsUhr(eintrag.dauerMs / 1000)),
      kennzahl('Ø Belastung', belastung.schnittWatt === null ? '–' : `${belastung.schnittWatt} W`, belastung.sollWatt === null ? '' : `Ziel ${belastung.sollWatt} W`),
      kennzahl('Offset', `${mitVorzeichen(eintrag.offset)} W`),
      kennzahl('Wiederholungen', wdh > 0 ? String(wdh) : '–')),
    eintrag.saetze.length > 0 ? h('ul', { class: 'saetze' }, eintrag.saetze.map((x) => h('li', {}, satzText(x), einzelwerte(x) ? h('small', {}, `einzeln ${einzelwerte(x)} W`) : null))) : h('p', {}, 'Keine Belastung gefahren.'),
    knopf, textfeld,
    h('button', { class: 'knopf', onclick: () => app.zeige('heute') }, 'Zum Start'));
  return { wurzel };
}
