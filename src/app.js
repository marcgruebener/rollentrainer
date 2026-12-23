// Verdrahtung: Zustand, Bildschirmwechsel, Takt, Rolle und Abgleich.

import { Speicher } from './speicher.js';
import { Uhr } from './uhr.js';
import { Wachhalten } from './wachhalten.js';
import { FtmsTrainer } from './trainer-ftms.js';
import { SimulatorTrainer } from './trainer-simulator.js';
import { gleicheAb } from './plan-abgleich.js';
import { geltendeFtp, lokalesDatum } from './plan-logik.js';
import { demoPlan } from './demo-plan.js';
import { pruefePlan } from './format.js';
import { beendeFahrt, erstelleFahrt, nimmMesswert, oeffneGespeicherteFahrt, starteFahrt, steuerung, tickeFahrt, zusammenfassung } from './engine.js';
import { baueHeute } from './ui/heute.js';
import { baueVorbereitung } from './ui/vorbereitung.js';
import { baueFahren } from './ui/fahren.js';
import { baueDanach } from './ui/danach.js';
import { baueEinstellungen } from './ui/einstellungen.js';

const TAKT_MS = 250;
const SICHERN_MS = 5000;
const ABGLEICH_ABSTAND_MS = 60000;
const BILDSCHIRME = { heute: baueHeute, vorbereitung: baueVorbereitung, fahren: baueFahren, danach: baueDanach, einstellungen: baueEinstellungen };
const WACHE_BILDSCHIRME = ['vorbereitung', 'fahren'];

class App {
  #bild = {};
  #bildName = null;
  #gesichert = 0;
  #datum = lokalesDatum();
  #abgleichLauf = null;

  constructor({ demo }) {
    this.demo = demo;
    this.speicher = new Speicher(demo ? 'rollentrainer.demo.' : 'rollentrainer.');
    this.uhr = new Uhr();
    this.wach = new Wachhalten(this.speicher);
    this.trainer = demo ? new SimulatorTrainer() : new FtmsTrainer();
    this.plan = demo ? demoPlan(lokalesDatum(), new Date().toISOString()) : this.#gespeicherterPlan();
    this.abgleich = { laeuft: false, ergebnis: null, zeit: 0 };
    this.rollenFehler = null;
    this.nurFluechtig = false;
    this.entwurf = null;
    this.fahrt = oeffneGespeicherteFahrt(this.speicher.lies('fahrt'));
    if (!this.fahrt) this.speicher.loesche('fahrt');
  }

  /** Passt der Stand nicht mehr zum Format, holt ihn der nächste Abgleich neu. */
  #gespeicherterPlan() {
    const plan = this.speicher.lies('plan');
    if (plan === null || pruefePlan(plan).fehler.length === 0) return plan;
    this.speicher.loesche('plan');
    return null;
  }

  beginne() {
    this.trainer.an('zustand', () => this.#beiRollenZustand());
    this.trainer.an('messung', (m) => this.fahrt && nimmMesswert(this.fahrt, m, this.demoZeit ?? this.uhr.jetzt()));
    setInterval(() => this.takt(), TAKT_MS);
    document.addEventListener('visibilitychange', () => this.#beiSichtbarkeit());
    window.addEventListener('pagehide', () => this.#beimVerlassen());
    this.zeige('heute');
    this.gleicheAb();
  }

  // ---------- Bildschirme ----------

  zeige(name, daten = {}) {
    this.#bild.schliesse?.();
    if (WACHE_BILDSCHIRME.includes(name)) this.wach.an();
    else this.wach.aus();
    this.#bildName = name;
    document.body.dataset.bild = name;
    this.#bild = BILDSCHIRME[name](this, daten);
    document.getElementById('app').replaceChildren(this.#bild.wurzel);
    window.scrollTo(0, 0);
    this.#bild.aktualisiere?.();
  }

  bereiteVor(training) {
    const { watt } = this.ftp();
    if (watt === null) {
      this.zeige('einstellungen', { hinweis: 'Zum Fahren fehlt noch deine FTP. Gib den Code ein oder trage sie unten von Hand ein.' });
      return;
    }
    this.entwurf = erstelleFahrt(training, watt);
    this.rollenFehler = null;
    this.zeige('vorbereitung');
  }

  // ---------- Fahrt ----------

  starte() {
    if (this.fahrt) this.#legeAb();
    this.fahrt = this.entwurf;
    this.entwurf = null;
    this.fahrt.widerstand = this.speicher.lies('widerstand', this.fahrt.widerstand);
    this.uhr.takte();
    starteFahrt(this.fahrt, this.uhr.jetzt());
    this.#sichere();
    this.zeige('fahren');
    this.takt();
  }

  /** Vier Mal je Sekunde: Zeit weiterführen, Rolle steuern, sichern, anzeigen. */
  takt() {
    const punkte = this.uhr.takte();
    if (this.demo) this.#taktDemo(punkte);
    else if (this.fahrt) tickeFahrt(this.fahrt, punkte[0]);
    if (!this.fahrt || this.#bildName !== 'fahren') return;
    if (this.fahrt.status === 'fertig') {
      this.#schliesseAb();
      return;
    }
    this.trainer.setze(steuerung(this.fahrt));
    if (Date.now() - this.#gesichert > SICHERN_MS) this.#sichere();
    this.#bild.aktualisiere?.();
  }

  #taktDemo(punkte) {
    for (const zeit of punkte) {
      const ms = Math.min(1000, zeit - (this.demoZeit ?? zeit));
      this.demoZeit = zeit;
      this.trainer.schritt(ms);
      if (this.fahrt) {
        tickeFahrt(this.fahrt, zeit);
        this.trainer.setze(steuerung(this.fahrt));
      }
    }
  }

  nachEingriff() {
    if (!this.fahrt) return;
    if (this.fahrt.status !== 'fertig') {
      this.speicher.schreibe('widerstand', this.fahrt.widerstand);
      this.#sichere();
    }
    this.takt();
  }

  beende() {
    if (!this.fahrt) return;
    this.#schliesseAb();
  }

  /** Offene Fahrt in den Verlauf übernehmen, auch wenn ein neues Training sie ablöst. */
  #legeAb() {
    beendeFahrt(this.fahrt, this.uhr.jetzt());
    const eintrag = zusammenfassung(this.fahrt);
    this.fahrt = null;
    this.speicher.ergaenzeVerlauf(eintrag);
    this.speicher.loesche('fahrt');
    return eintrag;
  }

  #schliesseAb() {
    const eintrag = this.#legeAb();
    this.trainer.entlaste();
    this.zeige('danach', { eintrag, frisch: true });
  }

  #sichere() {
    this.#gesichert = Date.now();
    this.nurFluechtig = !this.speicher.schreibe('fahrt', this.fahrt);
  }

  // ---------- Rolle ----------

  async verbindeRolle() {
    this.rollenFehler = null;
    if (!this.trainer.constructor.istVerfuegbar()) {
      this.rollenFehler = 'Dieser Browser kann kein Bluetooth. Am iPhone in Bluefy öffnen, am Mac in Chrome.';
    } else {
      try {
        await this.trainer.verbinde();
      } catch (fehler) {
        this.rollenFehler = fehler?.abgebrochen ? null : 'Verbinden ging nicht. Rolle durch Treten wecken, andere Apps (Zwift, Wahoo) schließen und noch einmal versuchen.';
      }
    }
    this.#bild.aktualisiereRolle?.();
  }

  /** Erst die Last wegnehmen, sonst hält die Rolle ihre letzte Zielleistung. */
  async trenneRolle() {
    await this.trainer.entlaste();
    if (this.fahrt?.status !== 'laeuft') await this.trainer.trenne();
  }

  #beiRollenZustand() {
    if (this.trainer.zustand === 'verbunden') this.rollenFehler = null;
    this.#bild.aktualisiereRolle?.();
  }

  // ---------- Plan und FTP ----------

  ftp() {
    return geltendeFtp(this.plan, this.speicher.lies('ftpHand'));
  }

  setzeFtp(watt) {
    if (watt === null) this.speicher.loesche('ftpHand');
    else this.speicher.schreibe('ftpHand', { watt, coachBeiEingabe: this.plan?.ftp.watt ?? null });
    this.#bild.aktualisierePlan?.();
  }

  async setzeCode(code) {
    this.speicher.schreibe('code', code);
    while (this.#abgleichLauf) await this.#abgleichLauf; // der laufende prüft noch den alten Code
    this.speicher.loesche('planQuelle');
    return this.gleicheAb();
  }

  gleicheAb() {
    this.#abgleichLauf ??= this.#fuehreAbgleichAus().finally(() => { this.#abgleichLauf = null; });
    return this.#abgleichLauf;
  }

  async #fuehreAbgleichAus() {
    if (this.demo) {
      this.abgleich = { laeuft: false, ergebnis: 'gleich', zeit: Date.now() };
      return 'gleich';
    }
    this.abgleich = { ...this.abgleich, laeuft: true };
    this.#bild.aktualisierePlan?.();
    const vorher = this.abgleich.ergebnis;
    const { ergebnis, plan } = await gleicheAb(this.speicher);
    this.abgleich = { laeuft: false, ergebnis, zeit: Date.now() };
    if (plan) this.plan = plan;
    if (this.#bildName === 'heute' && (plan || ergebnis !== vorher)) this.zeige('heute');
    this.#bild.aktualisierePlan?.();
    return ergebnis;
  }

  // ---------- Browserereignisse ----------

  #beiSichtbarkeit() {
    if (document.visibilityState !== 'visible') {
      if (this.fahrt) this.#sichere();
      return;
    }
    this.takt();
    const neuerTag = lokalesDatum() !== this.#datum;
    this.#datum = lokalesDatum();
    if (this.#bildName === 'fahren') return;
    if (neuerTag && this.#bildName === 'heute') this.zeige('heute');
    if (Date.now() - this.abgleich.zeit > ABGLEICH_ABSTAND_MS) this.gleicheAb();
  }

  #beimVerlassen() {
    if (!this.fahrt) return;
    this.#sichere();
    this.trainer.entlasteSofort();
  }
}

const parameter = new URLSearchParams(location.search);
const app = new App({ demo: parameter.has('demo') });
app.beginne();
if (app.demo) globalThis.demoApp = app; // nur zum Prüfen im Demomodus
if (app.demo && parameter.get('leiste') !== '0') import('./ui/demo-leiste.js').then(({ baueDemoLeiste }) => baueDemoLeiste(app));
if ('serviceWorker' in navigator && !app.demo) navigator.serviceWorker.register('sw.js').catch(() => { /* Bluefy kann das evtl. nicht, die App läuft auch so */ });
