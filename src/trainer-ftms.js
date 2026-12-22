// Verbindung zur Rolle über Web Bluetooth. Gewünscht wird immer nur der neueste Wert: Die Pumpe schickt
// ihn, wartet auf Antwort und schickt erst dann den nächsten. Bricht die Verbindung ab, verbindet sie sich
// neu, holt die Kontrolle zurück und setzt den zuletzt gewünschten Wert.

import { Melder } from './ereignisse.js';
import { mitFrist, warte } from './frist.js';
import { UUID } from './ftms-protokoll.js';
import { FtmsTreiber, WahooTreiber } from './trainer-treiber.js';

export const ZUSTAND = {
  GETRENNT: 'getrennt', VERBINDET: 'verbindet', VERBUNDEN: 'verbunden', NEU: 'neuverbinden',
};

const ZEITEN = { gatt: 15000, schritt: 6000, antwort: 3000, wiederholung: 1000, datenAlt: 8000, wertGilt: 2500, wartezeiten: [500, 1000, 2000, 4000, 8000] };
const MAX_ZEITUEBERSCHREITUNGEN = 3;
const MAX_VERSUCHE_OHNE_TRAINING = 10;

const gleich = (a, b) => a !== null && b !== null && a.modus === b.modus && a.wert === b.wert;

export class FtmsTrainer extends Melder {
  #geraet = null;
  #treiber = null;
  #sitzung = 0;
  #soll = null;
  #gesetzt = null;
  #pumpt = false;
  #fristen = 0;
  #letzteDaten = 0;
  #waechter = null;
  #werte = { watt: { wert: null, zeit: 0 }, kadenz: { wert: null, zeit: 0 } };
  #beimAufbauVerloren = false;
  #beiTrennung = () => {
    this.#beimAufbauVerloren = true;
    this.#verbindungVerloren();
  };

  constructor({ bluetooth = globalThis.navigator?.bluetooth, zeiten = {} } = {}) {
    super();
    this.bluetooth = bluetooth;
    this.zeiten = { ...ZEITEN, ...zeiten };
    this.zustand = ZUSTAND.GETRENNT;
    this.meldung = null;
  }

  static istVerfuegbar() {
    return typeof globalThis.navigator?.bluetooth?.requestDevice === 'function';
  }

  get name() {
    return this.#geraet?.name ?? 'Rolle';
  }

  /** Öffnet die Geräteauswahl. Muss direkt aus einem Tipp heraus aufgerufen werden. */
  async verbinde() {
    const geraet = await this.#waehleGeraet();
    await this.trenne();
    this.#geraet = geraet;
    this.#gesetzt = null;
    geraet.addEventListener('gattserverdisconnected', this.#beiTrennung);
    const sitzung = this.#neueSitzung();
    this.#setzeZustand(ZUSTAND.VERBINDET);
    try {
      await this.#baueAufMitZweitemVersuch(sitzung);
    } catch (fehler) {
      if (sitzung === this.#sitzung) await this.trenne();
      throw fehler;
    }
  }

  /** Nur ein Fehler von hier kann ein Abbruch der Auswahl sein. Fehlende Dienste heißen auch NotFoundError. */
  async #waehleGeraet() {
    try {
      return await this.bluetooth.requestDevice({
        filters: [{ services: [UUID.ftms] }, { services: [UUID.leistung] }, { namePrefix: 'KICKR' }],
        optionalServices: [UUID.ftms, UUID.leistung],
      });
    } catch (fehler) {
      const text = String(fehler?.message ?? fehler);
      const abgebrochen = /cancel/i.test(text) || (fehler?.name === 'NotFoundError' && !/adapter|available/i.test(text));
      throw Object.assign(new Error(text), { abgebrochen });
    }
  }

  /** Neuester Wunsch gewinnt. wunsch: { modus: 'erg'|'widerstand'|'leer', wert } oder null. */
  setze(wunsch) {
    this.#soll = wunsch;
    if (wunsch) this.#pumpe();
  }

  /** Last wegnehmen und höchstens fristMs auf die Bestätigung warten. */
  async entlaste(fristMs = 5000) {
    this.setze({ modus: 'leer' });
    const ende = Date.now() + fristMs;
    while (this.zustand === ZUSTAND.VERBUNDEN && !gleich(this.#soll, this.#gesetzt) && Date.now() < ende) await warte(20);
    return gleich(this.#soll, this.#gesetzt);
  }

  /** Letzter Versuch beim Schließen der Seite: ohne Warten, weil der Browser keine Zeit mehr lässt. */
  entlasteSofort() {
    this.#soll = { modus: 'leer' };
    this.#gesetzt = null; // kommt die Seite zurück, muss der Zielwert neu hinaus
    this.#treiber?.entlasteSofort();
  }

  async trenne() {
    const geraet = this.#geraet;
    this.#neueSitzung();
    this.#geraet = null;
    this.#soll = null;
    this.#gesetzt = null;
    geraet?.removeEventListener('gattserverdisconnected', this.#beiTrennung);
    this.#kappe(geraet);
    this.#setzeZustand(ZUSTAND.GETRENNT);
  }

  // ---------- intern ----------

  /** Bricht auch einen noch hängenden Verbindungsaufbau ab, iOS beendet ihn sonst nie von selbst. */
  #kappe(geraet) {
    try {
      geraet?.gatt?.disconnect();
    } catch { /* war schon getrennt */ }
  }

  async #baueAufMitZweitemVersuch(sitzung) {
    try {
      await this.#baueAuf(sitzung);
    } catch (fehler) {
      if (sitzung !== this.#sitzung) throw fehler;
      this.#kappe(this.#geraet);
      await warte(this.zeiten.wartezeiten[0]);
      this.#pruefeSitzung(sitzung);
      await this.#baueAuf(sitzung);
    }
  }

  #neueSitzung() {
    this.#sitzung += 1;
    this.#treiber?.schliesse();
    this.#treiber = null;
    clearInterval(this.#waechter);
    this.#fristen = 0;
    return this.#sitzung;
  }

  #setzeZustand(zustand, meldung = null) {
    if (this.zustand === zustand && this.meldung === meldung) return;
    this.zustand = zustand;
    this.meldung = meldung;
    this.melde('zustand', { zustand, meldung });
  }

  async #baueAuf(sitzung) {
    this.#beimAufbauVerloren = false;
    const server = await mitFrist(this.#geraet.gatt.connect(), this.zeiten.gatt, 'Verbinden');
    this.#pruefeSitzung(sitzung);
    const treiber = await this.#waehleTreiber(server);
    if (sitzung !== this.#sitzung || this.#beimAufbauVerloren) {
      treiber.schliesse();
      throw new Error('Verbindung ging beim Aufbau verloren');
    }
    this.#treiber = treiber;
    this.#gesetzt = null;
    this.#letzteDaten = Date.now();
    this.#waechter = setInterval(() => this.#pruefeDaten(), this.zeiten.datenAlt / 2);
    this.#setzeZustand(ZUSTAND.VERBUNDEN);
    this.#pumpe();
  }

  #pruefeSitzung(sitzung) {
    if (sitzung !== this.#sitzung) throw new Error('Verbindungsaufbau abgebrochen');
  }

  async #waehleTreiber(server) {
    const optionen = {
      zeiten: this.zeiten,
      beiMessung: (messung) => this.#beiMessung(messung),
      beiKontrollverlust: () => {
        if (this.#soll === null || this.#soll.modus === 'leer') return;
        this.#gesetzt = null;
        this.#pumpe();
      },
    };
    let dienst;
    try {
      dienst = await mitFrist(server.getPrimaryService(UUID.ftms), this.zeiten.schritt, 'FTMS-Dienst');
    } catch (fehler) {
      // Bluefy benennt Fehler nicht immer wie Chrome. Alles außer einer Zeitüberschreitung gilt als "kein FTMS".
      if (fehler?.istFrist) throw fehler;
      return WahooTreiber.oeffne(server, optionen);
    }
    return FtmsTreiber.oeffne(dienst, optionen);
  }

  /** Rollen dürfen Watt und Trittfrequenz auf zwei Pakete verteilen, darum gilt der letzte Wert kurz weiter. */
  #beiMessung(messung) {
    const jetzt = Date.now();
    this.#letzteDaten = jetzt;
    for (const feld of ['watt', 'kadenz']) {
      if (messung[feld] !== null) this.#werte[feld] = { wert: messung[feld], zeit: jetzt };
    }
    const frisch = (feld) => (jetzt - this.#werte[feld].zeit <= this.zeiten.wertGilt ? this.#werte[feld].wert : null);
    this.melde('messung', { watt: frisch('watt'), kadenz: frisch('kadenz') });
  }

  /** Kommen keine Daten mehr, prüft ein erneutes Senden, ob die Verbindung noch lebt. */
  #pruefeDaten() {
    if (this.zustand !== ZUSTAND.VERBUNDEN || Date.now() - this.#letzteDaten < this.zeiten.datenAlt) return;
    this.#gesetzt = null;
    if (this.#soll) this.#pumpe();
  }

  async #pumpe() {
    if (this.#pumpt) return;
    this.#pumpt = true;
    try {
      while (this.#treiber && this.#soll && !gleich(this.#soll, this.#gesetzt)) await this.#sendeEinmal();
    } finally {
      this.#pumpt = false;
    }
  }

  async #sendeEinmal() {
    const wunsch = this.#soll;
    const treiber = this.#treiber;
    const antwort = await treiber.setze(wunsch);
    if (treiber !== this.#treiber) return;
    if (antwort.ok || antwort.endgueltig) {
      this.#gesetzt = wunsch;
      this.#fristen = 0;
      this.#setzeZustand(ZUSTAND.VERBUNDEN, antwort.ok ? null : 'Rolle lehnt den Zielwert ab');
      return;
    }
    if (antwort.verweigert) this.#setzeZustand(ZUSTAND.VERBUNDEN, 'Andere App steuert die Rolle');
    this.#fristen = antwort.frist ? this.#fristen + 1 : 0;
    if (this.#fristen >= MAX_ZEITUEBERSCHREITUNGEN) {
      this.#verbindungVerloren();
      return;
    }
    await warte(this.zeiten.wiederholung);
  }

  #verbindungVerloren() {
    const geraet = this.#geraet;
    if (!geraet || this.zustand !== ZUSTAND.VERBUNDEN) return;
    const sitzung = this.#neueSitzung();
    this.#setzeZustand(ZUSTAND.NEU);
    this.#kappe(geraet);
    this.#verbindeNeu(sitzung);
  }

  async #verbindeNeu(sitzung) {
    for (let versuch = 0; sitzung === this.#sitzung; versuch += 1) {
      const { wartezeiten } = this.zeiten;
      await warte(wartezeiten[Math.min(versuch, wartezeiten.length - 1)]);
      if (sitzung !== this.#sitzung) return;
      const imTraining = this.#soll !== null && this.#soll.modus !== 'leer';
      if (!imTraining && versuch >= MAX_VERSUCHE_OHNE_TRAINING) {
        await this.trenne();
        return;
      }
      try {
        await this.#baueAuf(sitzung);
        return;
      } catch {
        if (sitzung === this.#sitzung) this.#kappe(this.#geraet);
      }
    }
  }
}
