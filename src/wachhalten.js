// Bildschirm wachhalten: Screen Wake Lock, wo der Browser ihn erlaubt, dazu die Bluefy-Funktion
// setScreenDimEnabled. Deren Parameter ist nicht dokumentiert (siehe README), deshalb umschaltbar.

export class Wachhalten {
  #sperre = null;
  #fordertAn = false;

  constructor(speicher, { navigator = globalThis.navigator, dokument = globalThis.document } = {}) {
    this.speicher = speicher;
    this.navigator = navigator;
    this.gewuenscht = false;
    this.fehler = null;
    this.bluefyFehler = null;
    this.zuletzt = null;
    this.beiAenderung = () => {};
    dokument.addEventListener('visibilitychange', () => {
      if (dokument.visibilityState === 'visible' && this.gewuenscht) this.#fordereAn();
    });
  }

  /** Wert, mit dem Bluefy den Bildschirm anlässt. Standard true, siehe README. */
  get bluefyWert() {
    return this.speicher.lies('bluefyWach', true);
  }

  setzeBluefyWert(wert) {
    this.speicher.schreibe('bluefyWach', wert);
    if (this.gewuenscht) this.#rufeBluefy(wert);
    this.beiAenderung();
  }

  get hatBluefy() {
    return typeof this.navigator?.bluetooth?.setScreenDimEnabled === 'function';
  }

  async an() {
    this.gewuenscht = true;
    await this.#fordereAn();
  }

  aus() {
    if (!this.gewuenscht) return;
    this.zuletzt = this.status();
    this.gewuenscht = false;
    this.#sperre?.release().catch(() => {});
    this.#sperre = null;
    this.#rufeBluefy(!this.bluefyWert);
    this.beiAenderung();
  }

  status() {
    const { wakeLock } = this.navigator ?? {};
    const standard = this.#sperre ? 'aktiv' : !wakeLock ? 'vom Browser nicht angeboten' : this.fehler ? `abgelehnt (${this.fehler})` : 'aus';
    const wert = this.bluefyWert;
    const bluefy = !this.hatBluefy ? 'nicht verfügbar (kein Bluefy)' : this.bluefyFehler ? `Fehler (${this.bluefyFehler})` : this.gewuenscht ? `angefordert mit ${wert}` : 'aus';
    return { standard, bluefy, aktiv: this.#sperre !== null || (this.hatBluefy && this.gewuenscht && !this.bluefyFehler) };
  }

  async #fordereAn() {
    this.#rufeBluefy(this.bluefyWert);
    if (this.navigator?.wakeLock && !this.#sperre && !this.#fordertAn) {
      this.#fordertAn = true;
      try {
        const sperre = await this.navigator.wakeLock.request('screen');
        this.fehler = null;
        this.#merke(sperre);
      } catch (fehler) {
        this.fehler = fehler?.name ?? 'unbekannt';
      }
      this.#fordertAn = false;
    }
    this.beiAenderung();
  }

  #merke(sperre) {
    if (!this.gewuenscht) {
      sperre.release().catch(() => {});
      return;
    }
    this.#sperre = sperre;
    sperre.addEventListener('release', () => {
      if (this.#sperre === sperre) this.#sperre = null;
      this.beiAenderung();
    });
  }

  #rufeBluefy(wert) {
    if (!this.hatBluefy) return;
    try {
      this.navigator.bluetooth.setScreenDimEnabled(wert)?.catch?.((f) => { this.bluefyFehler = f?.message ?? 'abgelehnt'; });
      this.bluefyFehler = null;
    } catch (fehler) {
      this.bluefyFehler = fehler?.message ?? 'abgelehnt';
    }
  }
}
