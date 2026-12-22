// Zwei Sprachen für dieselbe Rolle: FTMS als Standard, das ältere Wahoo-Merkmal als Reserve.
// Beide bieten setze(wunsch) -> { ok, endgueltig, verweigert, frist }, entlasteSofort() und schliesse().

import {
  UUID, OP, ERGEBNIS, STATUS, kodiereKontrolle, kodiereStart, kodiereStopp, kodiereZielwatt, kodiereWiderstand,
  kodiereWahooFreischaltung, kodiereWahooZielwatt, kodiereWahooWiderstand, dekodiereAntwort, dekodiereBereich,
  dekodiereIndoorBikeData, dekodiereLeistungsmessung, kadenzAusKurbel,
} from './ftms-protokoll.js';
import { mitFrist } from './frist.js';

const STANDARDBEREICH = { min: 0, max: 1000, stufe: 10 };
const KURBEL_STEHT_MS = 3000;
const EIN_BYTE_MAX = 255;

async function schreibe(merkmal, bytes) {
  return typeof merkmal.writeValueWithResponse === 'function' ? merkmal.writeValueWithResponse(bytes) : merkmal.writeValue(bytes);
}

/** Meldet einen Hörer an. In Bluefy bleibt startNotifications manchmal offen, obwohl Daten kommen. */
async function abonniere(merkmal, hoerer, fristMs) {
  const beiWert = (ereignis) => hoerer(ereignis.target?.value ?? merkmal.value);
  merkmal.addEventListener('characteristicvaluechanged', beiWert);
  try {
    await mitFrist(merkmal.startNotifications(), fristMs, 'Abonnieren');
  } catch (fehler) {
    if (!fehler.istFrist) {
      merkmal.removeEventListener('characteristicvaluechanged', beiWert);
      throw fehler;
    }
  }
  return () => merkmal.removeEventListener('characteristicvaluechanged', beiWert);
}

export class FtmsTreiber {
  #wartet = null;
  #kette = Promise.resolve();
  #abmelden = [];
  #kontrolle = false;
  #gestartet = false;
  #einByte = false;
  #bereich = STANDARDBEREICH;
  #offen = true;

  constructor(steuerpunkt, optionen) {
    this.steuerpunkt = steuerpunkt;
    this.optionen = optionen;
  }

  static async oeffne(dienst, optionen) {
    const { schritt } = optionen.zeiten;
    const hole = (uuid) => mitFrist(dienst.getCharacteristic(uuid), schritt, uuid);
    const treiber = new FtmsTreiber(await hole(UUID.steuerpunkt), optionen);
    try {
      treiber.#abmelden.push(await abonniere(treiber.steuerpunkt, (wert) => treiber.#beiAntwort(wert), schritt));
      const daten = await hole(UUID.indoorBikeData);
      treiber.#abmelden.push(await abonniere(daten, (wert) => optionen.beiMessung(dekodiereIndoorBikeData(wert)), schritt));
      await treiber.#leseZusatz(hole);
      await treiber.#holeKontrolle();
    } catch (fehler) {
      treiber.schliesse();
      throw fehler;
    }
    return treiber;
  }

  /** Status und Widerstandsbereich sind laut Spezifikation nicht auf jeder Rolle vorhanden. */
  async #leseZusatz(hole) {
    const { schritt } = this.optionen.zeiten;
    try {
      const status = await hole(UUID.status);
      this.#abmelden.push(await abonniere(status, (wert) => this.#beiStatus(wert), schritt));
    } catch { /* ohne Statusmeldungen geht es auch */ }
    try {
      const merkmal = await hole(UUID.widerstandsbereich);
      const bereich = dekodiereBereich(await mitFrist(merkmal.readValue(), schritt, 'Widerstandsbereich'));
      if (bereich && bereich.max > bereich.min) this.#bereich = bereich;
    } catch { /* dann gilt der Standardbereich 0 bis 100 */ }
    this.#einByte = this.#bereich.max <= EIN_BYTE_MAX;
  }

  async setze(wunsch) {
    if (wunsch.modus === 'leer') return this.#nimmLastWeg();
    if (!this.#kontrolle) {
      const antwort = await this.#holeKontrolle();
      if (!antwort.ok) return { ...antwort, endgueltig: false, verweigert: !antwort.frist };
    }
    if (!this.#gestartet) {
      this.#gestartet = true;
      await this.#sende(kodiereStart());
    }
    const antwort = await (wunsch.modus === 'erg' ? this.#sende(kodiereZielwatt(wunsch.wert)) : this.#sendeWiderstand(wunsch.wert));
    if (antwort.ergebnis === ERGEBNIS.NICHT_ERLAUBT) {
      this.#kontrolle = false;
      return { ok: false, verweigert: true };
    }
    return { ...antwort, endgueltig: [ERGEBNIS.NICHT_UNTERSTUETZT, ERGEBNIS.UNGUELTIG].includes(antwort.ergebnis) };
  }

  entlasteSofort() {
    schreibe(this.steuerpunkt, kodiereZielwatt(0)).catch(() => {});
  }

  schliesse() {
    this.#offen = false;
    this.#abmelden.forEach((ab) => ab());
    this.#abmelden = [];
    this.#wartet?.fertig({ ok: false, frist: true });
  }

  async #holeKontrolle() {
    const antwort = await this.#sende(kodiereKontrolle());
    this.#kontrolle = antwort.ok;
    if (antwort.ok) this.#gestartet = false;
    return antwort;
  }

  async #sendeWiderstand(prozent) {
    const { min, max } = this.#bereich;
    const roh = min + ((max - min) * prozent) / 100;
    const antwort = await this.#sende(kodiereWiderstand(roh, this.#einByte));
    if (![ERGEBNIS.NICHT_UNTERSTUETZT, ERGEBNIS.UNGUELTIG, ERGEBNIS.FEHLGESCHLAGEN].includes(antwort.ergebnis)) return antwort;
    const zweite = await this.#sende(kodiereWiderstand(roh, !this.#einByte));
    if (zweite.ok) this.#einByte = !this.#einByte;
    return zweite;
  }

  /** Erst ERG auf null, dann freier Widerstand, dann Stopp. Es zählt, dass einer der ersten beiden greift. */
  async #nimmLastWeg() {
    if (!this.#kontrolle) await this.#holeKontrolle();
    const watt = await this.#sende(kodiereZielwatt(0));
    const widerstand = await this.#sendeWiderstand(0);
    await this.#sende(kodiereStopp());
    this.#gestartet = false;
    const ok = watt.ok || widerstand.ok;
    return { ok, frist: Boolean(watt.frist && widerstand.frist) };
  }

  /** Immer nur ein Befehl unterwegs, der nächste wartet auf Antwort oder Frist. */
  #sende(bytes) {
    const lauf = this.#kette.then(() => this.#sendeJetzt(bytes));
    this.#kette = lauf.catch(() => {});
    return lauf;
  }

  #sendeJetzt(bytes) {
    if (!this.#offen) return Promise.resolve({ ok: false, frist: true });
    return new Promise((aufloesen) => {
      const uhr = setTimeout(() => this.#wartet?.fertig({ ok: false, frist: true }), this.optionen.zeiten.antwort);
      const fertig = (antwort) => {
        clearTimeout(uhr);
        this.#wartet = null;
        aufloesen(antwort);
      };
      this.#wartet = { opcode: bytes[0], fertig };
      const auftrag = this.#wartet;
      schreibe(this.steuerpunkt, bytes).catch(() => {
        if (this.#wartet === auftrag) fertig({ ok: false, frist: true });
      });
    });
  }

  #beiAntwort(sicht) {
    const antwort = dekodiereAntwort(sicht);
    if (!antwort || this.#wartet?.opcode !== antwort.opcode) return;
    this.#wartet.fertig({ ok: antwort.ergebnis === ERGEBNIS.OK, ergebnis: antwort.ergebnis });
  }

  #beiStatus(sicht) {
    const code = sicht.byteLength > 0 ? sicht.getUint8(0) : 0;
    if (code === STATUS.KONTROLLE_VERLOREN || code === STATUS.ZURUECKGESETZT) this.#kontrolle = false;
    else if (code === STATUS.GESTOPPT || code === STATUS.NOTAUS) this.#gestartet = false;
    else return;
    this.optionen.beiKontrollverlust();
  }
}

export class WahooTreiber {
  #abmelden = [];
  #kurbel = null;
  #kadenz = null;
  #kurbelZeit = 0;

  constructor(steuerung, optionen) {
    this.steuerung = steuerung;
    this.optionen = optionen;
  }

  static async oeffne(server, optionen) {
    const { schritt } = optionen.zeiten;
    const dienst = await mitFrist(server.getPrimaryService(UUID.leistung), schritt, 'Leistungsdienst');
    const treiber = new WahooTreiber(await mitFrist(dienst.getCharacteristic(UUID.wahooSteuerung), schritt, 'Wahoo-Steuerung'), optionen);
    try {
      const messung = await mitFrist(dienst.getCharacteristic(UUID.leistungsmessung), schritt, 'Leistungsmessung');
      treiber.#abmelden.push(await abonniere(messung, (wert) => treiber.#beiMessung(wert), schritt));
      treiber.#abmelden.push(await abonniere(treiber.steuerung, () => {}, schritt));
      const antwort = await treiber.#sende(kodiereWahooFreischaltung());
      if (!antwort.ok) throw new Error('Die Rolle lässt sich nicht freischalten.');
    } catch (fehler) {
      treiber.schliesse();
      throw fehler;
    }
    return treiber;
  }

  setze(wunsch) {
    if (wunsch.modus === 'erg') return this.#sende(kodiereWahooZielwatt(wunsch.wert));
    return this.#sende(kodiereWahooWiderstand(wunsch.modus === 'leer' ? 0 : wunsch.wert));
  }

  entlasteSofort() {
    schreibe(this.steuerung, kodiereWahooWiderstand(0)).catch(() => {});
  }

  schliesse() {
    this.#abmelden.forEach((ab) => ab());
    this.#abmelden = [];
  }

  /** Für dieses Merkmal ist keine Antwort dokumentiert, darum gilt das bestätigte Schreiben als Erfolg. */
  async #sende(bytes) {
    try {
      await mitFrist(schreibe(this.steuerung, bytes), this.optionen.zeiten.antwort, 'Schreiben');
      return { ok: true };
    } catch {
      return { ok: false, frist: true };
    }
  }

  #beiMessung(sicht) {
    const { watt, kurbel } = dekodiereLeistungsmessung(sicht);
    const kadenz = kadenzAusKurbel(this.#kurbel, kurbel);
    if (kadenz !== null) {
      this.#kadenz = kadenz;
      this.#kurbelZeit = Date.now();
    } else if (kurbel && Date.now() - this.#kurbelZeit > KURBEL_STEHT_MS) this.#kadenz = 0;
    this.#kurbel = kurbel ?? this.#kurbel;
    this.optionen.beiMessung({ watt, kadenz: this.#kadenz });
  }
}
