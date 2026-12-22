// Lokaler Speicher des Geräts. Ohne localStorage (privater Modus) hält er die Werte nur bis zum Schließen.

const VERLAUF_MAX = 100;

/** Bei gesperrten Websitedaten wirft schon der Zugriff. Ohne Ablage greift überall der Ersatz. */
function browserAblage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export class Speicher {
  #ersatz = new Map();

  constructor(praefix = 'rollentrainer.', ablage = browserAblage()) {
    this.praefix = praefix;
    this.ablage = ablage;
  }

  lies(name, standard = null) {
    try {
      const text = this.ablage.getItem(this.praefix + name);
      if (text !== null) return JSON.parse(text);
    } catch { /* gesperrt oder beschädigt: Ersatz oder Standard */ }
    return this.#ersatz.has(name) ? this.#ersatz.get(name) : standard;
  }

  /** Liefert false, wenn nur im Arbeitsspeicher gesichert werden konnte. */
  schreibe(name, wert) {
    try {
      this.ablage.setItem(this.praefix + name, JSON.stringify(wert));
      this.#ersatz.delete(name);
      return true;
    } catch {
      this.#ersatz.set(name, wert);
      return false;
    }
  }

  loesche(name) {
    this.#ersatz.delete(name);
    try {
      this.ablage.removeItem(this.praefix + name);
    } catch { /* nichts zu löschen */ }
  }

  verlauf() {
    const liste = this.lies('verlauf', []);
    return Array.isArray(liste) ? liste : [];
  }

  ergaenzeVerlauf(eintrag) {
    this.schreibe('verlauf', [eintrag, ...this.verlauf()].slice(0, VERLAUF_MAX));
  }
}
