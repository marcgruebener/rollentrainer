// Anzeige und Knopf für die Verbindung zur Rolle, gemeinsam genutzt.

import { h, setzeText } from './dom.js';

export function rollenText(trainer) {
  const texte = { getrennt: 'Rolle nicht verbunden', verbindet: 'Verbinde …', verbunden: `${trainer.name} verbunden`, neuverbinden: 'Verbindung weg, verbinde neu …' };
  return trainer.meldung ?? texte[trainer.zustand];
}

export function rollenKarte(app) {
  const text = h('span', { class: 'rolle-text', role: 'status' });
  const fehler = h('p', { class: 'meldung achtung', hidden: true });
  const knopf = h('button', { class: 'knopf' });
  const element = h('section', { class: 'karte rolle' }, h('div', { class: 'rolle-zeile' }, h('span', { class: 'punkt' }), text), knopf, fehler);
  const aktualisiere = () => {
    const { zustand } = app.trainer;
    element.dataset.zustand = app.trainer.meldung ? 'neuverbinden' : zustand;
    setzeText(text, rollenText(app.trainer));
    setzeText(knopf, zustand === 'getrennt' ? 'Rolle verbinden' : 'Rolle trennen');
    knopf.classList.toggle('haupt', zustand === 'getrennt');
    knopf.disabled = zustand === 'verbindet';
    setzeText(fehler, app.rollenFehler ?? '');
    fehler.hidden = !app.rollenFehler;
  };
  knopf.addEventListener('click', () => (app.trainer.zustand === 'getrennt' ? app.verbindeRolle() : app.trenneRolle()));
  aktualisiere();
  return { element, aktualisiere };
}
