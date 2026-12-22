// Uhrzeit für die Fahrt. Im Demomodus läuft sie schneller, sonst ist sie die echte Uhr.

const SCHRITT_MS = 1000;

export class Uhr {
  #anker = Date.now();
  #basis = Date.now();
  #zuletzt = Date.now();

  constructor(faktor = 1) {
    this.faktor = faktor;
  }

  jetzt() {
    return this.faktor === 1 && this.#basis === this.#anker ? Date.now() : this.#basis + (Date.now() - this.#anker) * this.faktor;
  }

  setzeFaktor(faktor) {
    this.#basis = this.jetzt();
    this.#anker = Date.now();
    this.faktor = faktor;
  }

  /** Zeitpunkte seit dem letzten Aufruf. Im Zeitraffer in Sekundenschritten, sonst genau einer. */
  takte() {
    const ziel = this.jetzt();
    const punkte = [];
    if (this.faktor > 1) for (let t = this.#zuletzt + SCHRITT_MS; t < ziel; t += SCHRITT_MS) punkte.push(t);
    punkte.push(ziel);
    this.#zuletzt = ziel;
    return punkte;
  }
}
