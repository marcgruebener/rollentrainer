// Kleinster gemeinsamer Nenner für Melder: an(name, hörer) liefert eine Funktion zum Abmelden.

export class Melder {
  #hoerer = new Map();

  an(name, hoerer) {
    if (!this.#hoerer.has(name)) this.#hoerer.set(name, new Set());
    this.#hoerer.get(name).add(hoerer);
    return () => this.#hoerer.get(name).delete(hoerer);
  }

  melde(name, daten) {
    for (const hoerer of this.#hoerer.get(name) ?? []) hoerer(daten);
  }
}
