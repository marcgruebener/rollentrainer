// Wiederkehrende Teile der hellen Bildschirme.

import { h, setzeText } from './dom.js';
import { zeichneProfil } from './profil.js';
import { zeitleiste } from '../engine.js';

export function kopfzeile(titel, { zurueck = null, rechts = null } = {}) {
  return h('header', { class: 'kopf' },
    zurueck ? h('button', { class: 'kopf-knopf', onclick: zurueck }, 'Zurück') : null,
    h('h1', {}, titel),
    rechts);
}

/** Profil, das sich an die Breite seines Behälters hält. zeichne() nach jeder Änderung aufrufen. */
export function grossesProfil(holeFahrt, hoehe = 150) {
  const kasten = h('div', { class: 'profil-kasten' });
  const zeichne = () => {
    const breite = kasten.clientWidth;
    const fahrt = holeFahrt();
    if (!breite || !fahrt) return;
    kasten.replaceChildren(zeichneProfil(zeitleiste(fahrt), { breite, hoehe, ftp: fahrt.ftp, mitAchse: true }).svg);
  };
  const beobachter = new ResizeObserver(zeichne);
  beobachter.observe(kasten);
  return { kasten, zeichne, schliesse: () => beobachter.disconnect() };
}

/** Regler mit Minus und Plus. lies() liefert { text, minus, plus }, aendere(±1) greift ein. */
export function regler(titel, lies, aendere) {
  const wert = h('output', { class: 'regler-wert' });
  const minus = h('button', { class: 'stufe', 'aria-label': `${titel} verringern`, onclick: () => aendere(-1) }, '−');
  const plus = h('button', { class: 'stufe', 'aria-label': `${titel} erhöhen`, onclick: () => aendere(1) }, '+');
  const aktualisiere = () => {
    const stand = lies();
    setzeText(wert, stand.text);
    minus.disabled = !stand.minus;
    plus.disabled = !stand.plus;
  };
  aktualisiere();
  return { element: h('div', { class: 'regler' }, h('span', { class: 'regler-titel' }, titel), minus, wert, plus), aktualisiere };
}

export function meldung(text, art = '') {
  return h('p', { class: `meldung ${art}`, role: 'status' }, text);
}
