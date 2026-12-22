// Bedienhilfe für ?demo=1: Zeitraffer, Treten an und aus, Verbindungsabbruch.

import { h, setzeText } from './dom.js';

const FAKTOREN = [1, 10, 60];

export function baueDemoLeiste(app) {
  const tempo = h('button', { onclick: () => {
    app.uhr.setzeFaktor(FAKTOREN[(FAKTOREN.indexOf(app.uhr.faktor) + 1) % FAKTOREN.length]);
    setzeText(tempo, `Tempo ${app.uhr.faktor}x`);
  } }, 'Tempo 1x');
  const treten = h('button', { onclick: () => {
    app.trainer.tritt = !app.trainer.tritt;
    setzeText(treten, app.trainer.tritt ? 'Aufhören zu treten' : 'Lostreten');
  } }, 'Aufhören zu treten');
  const abbruch = h('button', { onclick: () => app.trainer.brichAb() }, 'Abbruch');
  document.body.prepend(h('div', { class: 'demo-leiste' }, h('span', {}, 'Demo'), tempo, treten, abbruch));
}
