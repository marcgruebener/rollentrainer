// Rolle zum Ausprobieren ohne Hardware, gleiche Schnittstelle wie FtmsTrainer. Die Zeit kommt über
// schritt(ms) von außen, damit der Zeitraffer sie mitnimmt.

import { Melder } from './ereignisse.js';

const TRAEGHEIT_MS = 1800;
const MESSABSTAND_MS = 1000;
const FREILAUF_WATT_JE_PROZENT = 6;

export class SimulatorTrainer extends Melder {
  #soll = null;
  #watt = 0;
  #kadenz = 0;
  #seitMessung = 0;

  constructor() {
    super();
    this.zustand = 'getrennt';
    this.meldung = null;
    this.name = 'KICKR (Simulator)';
    this.tritt = true;
    this.protokoll = [];
  }

  static istVerfuegbar() {
    return true;
  }

  async verbinde() {
    this.#setzeZustand('verbunden');
  }

  setze(wunsch) {
    if (this.#soll?.modus === wunsch?.modus && this.#soll?.wert === wunsch?.wert) return;
    this.#soll = wunsch;
    this.protokoll.push(wunsch);
  }

  async entlaste() {
    this.setze({ modus: 'leer' });
    return true;
  }

  entlasteSofort() {
    this.setze({ modus: 'leer' });
  }

  async trenne() {
    this.#soll = null;
    this.#setzeZustand('getrennt');
  }

  /** Verbindungsabbruch nachstellen: wegfallen und nach dauerMs von selbst zurückkommen. */
  brichAb(dauerMs = 8000) {
    this.#setzeZustand('neuverbinden');
    setTimeout(() => {
      if (this.zustand === 'neuverbinden') this.#setzeZustand('verbunden');
    }, dauerMs);
  }

  schritt(ms) {
    if (this.zustand !== 'verbunden') return;
    const ziel = this.tritt ? this.#zielLeistung() : 0;
    const anteil = 1 - Math.exp(-ms / TRAEGHEIT_MS);
    this.#watt += (ziel - this.#watt) * anteil;
    this.#kadenz += ((this.tritt ? 90 : 0) - this.#kadenz) * (this.tritt ? anteil : 1);
    this.#seitMessung += ms;
    if (this.#seitMessung < MESSABSTAND_MS) return;
    this.#seitMessung = 0;
    this.melde('messung', this.#messwert());
  }

  #messwert() {
    if (!this.tritt) return { watt: 0, kadenz: 0 };
    const streuung = () => Math.random() * 2 - 1;
    return { watt: Math.max(0, Math.round(this.#watt + streuung() * 4)), kadenz: Math.round((this.#kadenz + streuung()) * 2) / 2 };
  }

  #zielLeistung() {
    if (this.#soll?.modus === 'erg') return this.#soll.wert;
    if (this.#soll?.modus === 'widerstand') return 60 + this.#soll.wert * FREILAUF_WATT_JE_PROZENT;
    return 60;
  }

  #setzeZustand(zustand) {
    this.zustand = zustand;
    this.melde('zustand', { zustand, meldung: null });
  }
}
