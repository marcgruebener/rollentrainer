// Fahrbildschirm. Der Aufbau entsteht einmal, danach ändern sich nur noch Texte und Attribute.

import { frage, h, s, setzeAttribut, setzeText } from './dom.js';
import { zeichneProfil } from './profil.js';
import { rollenText } from './rolle.js';
import {
  DATEN_ALT_MS, DAUER_STUFE_MIN, OFFSET_STUFE, SPRINT_OFFSET_STUFE, WIDERSTAND_STUFE, aendereBlock, aendereDauer, aendereOffset, aendereSprintOffset, aendereWiderstand, aendereWiederholung, aktuellerSchritt,
  blockStand, dauerArt, gaVorschau, gefahreneMs, hinweis, istSprintPhase, kannBlock, kannDauer, kannWiederholung, naechsterSchritt, offsetWirkt, pausiereFahrt, restSekunden, setzeFahrtFort,
  schnittImSchritt, steigeAufGaUm, ueberspringeSchritt, zeitleiste, zielwatt, zusatzMinuten,
} from '../engine.js';
import { alsDauer, alsUhr, alsWatt, mitVorzeichen } from '../texte.js';
import { istFtpTest } from '../ftp-test.js';

const AUSSCHNITT_MS = 10 * 60000;
const AUSSCHNITT_VORLAUF_MS = 2 * 60000;
const ZWECK_NAMEN = { einrollen: 'Einrollen', belastung: 'Belastung', pause: 'Pause', ausrollen: 'Ausrollen' };
const PAUSE_TEXTE = { hand: 'Angehalten', auto: 'Auto-Pause: einfach lostreten', unterbrochen: 'Unterbrochen: lostreten oder Weiter' };

function baueFeld() {
  const e = {
    name: h('span', { class: 'feld-name' }), zusatz: h('span', { class: 'feld-zusatz' }),
    zeit: h('div', { class: 'feld-zeit', role: 'timer' }), danach: h('div', { class: 'feld-danach' }),
  };
  e.wurzel = h('section', { class: 'feld' }, h('div', { class: 'feld-kopf' }, e.name, e.zusatz), e.zeit, e.danach);
  return e;
}

function baueWerte() {
  const wert = (titel, klasse) => {
    const zahl = h('strong');
    const kopf = h('small', {}, titel);
    return { zahl, kopf, element: h('div', { class: `wert ${klasse}` }, kopf, zahl) };
  };
  const e = { ziel: wert('Ziel W', 'ziel'), ist: wert('Ist W', 'ist'), kadenz: wert('U/min', 'kadenz'), wdh: wert('Wiederholung', 'stand'), block: wert('Block', 'stand') };
  e.wurzel = h('section', { class: 'werte' }, e.ziel.element, e.ist.element, e.kadenz.element, e.wdh.element, e.block.element);
  return e;
}

function baueKnoepfe(aktionen) {
  const knopf = (text, label, aktion, klasse = '') => h('button', { class: `griff ${klasse}`, 'aria-label': label, onclick: aktion }, text);
  const e = {
    wattTitel: h('span', { class: 'griff-titel' }), wdhTitel: h('span', { class: 'griff-titel' }, 'Wiederholungen'),
    wattMinus: knopf('−5', 'Weniger Watt', () => aktionen.watt(-1)), wattPlus: knopf('+5', 'Mehr Watt', () => aktionen.watt(1)),
    wdhMinus: knopf('−1', 'Eine Wiederholung weniger', () => aktionen.wdh(-1)), wdhPlus: knopf('+1', 'Eine Wiederholung mehr', () => aktionen.wdh(1)),
    blockMinus: knopf('Block −', 'Ein Block weniger', () => aktionen.block(-1), 'klein'), blockPlus: knopf('Block +', 'Ein Block mehr', () => aktionen.block(1), 'klein'),
    weg: knopf('Überspringen', 'Schritt überspringen', aktionen.ueberspringe, 'klein'), pause: knopf('Pause', 'Pause', aktionen.pause, 'klein betont'),
    ga: knopf('GA', 'Auf lockeres GA umsteigen', aktionen.ga, 'klein ga'),
    ende: knopf('Beenden', 'Training beenden', aktionen.beende, 'klein'),
  };
  e.wurzel = h('section', { class: 'griffe' },
    h('div', { class: 'griffe-gross' },
      h('div', { class: 'griff-paar' }, e.wattTitel, e.wattMinus, e.wattPlus),
      h('div', { class: 'griff-paar' }, e.wdhTitel, e.wdhMinus, e.wdhPlus)),
    h('div', { class: 'griffe-klein' }, e.blockMinus, e.blockPlus, e.weg, e.ende, e.ga, e.pause));
  return e;
}

function feldText(fahrt, schritt, ankuendigung) {
  if (ankuendigung && ankuendigung.stufe <= 3) {
    const stand = blockStand(fahrt);
    const wdh = ankuendigung.art === 'wiederholung' ? `Wiederholung ${stand.wiederholung + 1}` : naechsterSchritt(fahrt).blockName ?? naechsterSchritt(fahrt).schritt.name;
    return { name: wdh, zeit: String(ankuendigung.stufe), zaehlt: true };
  }
  const zeit = alsUhr(restSekunden(fahrt));
  if (fahrt.status === 'pausiert') return { name: PAUSE_TEXTE[fahrt.pauseGrund], zeit };
  return { name: schritt.name, zeit };
}

function zusatzText(fahrt, schritt) {
  const schnitt = schritt.typ === 'frei' && istFtpTest(fahrt.training.id) ? schnittImSchritt(fahrt) : null;
  if (schnitt !== null) return `Ø ${schnitt} W`;
  if (schritt.kadenz) return `${schritt.kadenz.join('–')} U/min`;
  if (schritt.hinweis) return schritt.hinweis;
  return schritt.name.includes(ZWECK_NAMEN[schritt.zweck]) ? '' : ZWECK_NAMEN[schritt.zweck];
}

function danachText(fahrt) {
  const naechster = naechsterSchritt(fahrt);
  if (!naechster) return 'Danach: fertig';
  const name = naechster.blockName ? `${naechster.blockName}: ${naechster.schritt.name}` : naechster.schritt.name;
  return `Danach: ${name} · ${alsWatt(naechster.vonWatt, naechster.bisWatt)}`;
}

function aktualisiereFeld(e, fahrt) {
  const schritt = aktuellerSchritt(fahrt);
  const ankuendigung = hinweis(fahrt);
  const text = feldText(fahrt, schritt, ankuendigung);
  setzeText(e.name, text.name);
  setzeText(e.zusatz, fahrt.status === 'pausiert' || text.zaehlt ? '' : zusatzText(fahrt, schritt));
  setzeText(e.zeit, text.zeit);
  setzeAttribut(e.zeit, 'data-zeichen', text.zeit.length);
  setzeText(e.danach, danachText(fahrt));
  setzeAttribut(e.wurzel, 'data-zweck', schritt.zweck);
  setzeAttribut(e.wurzel, 'data-status', fahrt.status);
  setzeAttribut(e.wurzel, 'data-hinweis', ankuendigung ? (ankuendigung.stufe <= 3 ? 'jetzt' : `satz-${ankuendigung.stufe}`) : null);
}

function aktualisiereWerte(e, fahrt, jetzt) {
  const { messung } = fahrt;
  const frisch = messung && jetzt - messung.zeit <= DATEN_ALT_MS;
  const ziel = zielwatt(fahrt);
  setzeText(e.ziel.kopf, ziel === null ? 'Widerstand %' : 'Ziel W');
  setzeText(e.ziel.zahl, ziel === null ? fahrt.widerstand : ziel);
  setzeText(e.ist.zahl, frisch && messung.watt !== null ? messung.watt : '–');
  setzeText(e.kadenz.zahl, frisch && messung.kadenz !== null ? Math.round(messung.kadenz) : '–');
  const stand = blockStand(fahrt);
  setzeText(e.wdh.zahl, stand ? `${stand.laeuft ? stand.wiederholung : '–'}/${stand.wiederholungen}` : '–');
  setzeText(e.block.zahl, stand ? `${stand.block}/${stand.bloecke}` : '–');
}

/** Was die beiden Wattknöpfe gerade verstellen: Widerstand, Sprint oder normale Belastung. */
function wattGriff(fahrt) {
  if (aktuellerSchritt(fahrt).typ === 'frei') {
    return { titel: `Widerstand ${fahrt.widerstand} %`, stufe: '', aendere: (r) => aendereWiderstand(fahrt, r * WIDERSTAND_STUFE) };
  }
  const wirkt = offsetWirkt(fahrt);
  if (wirkt === null) return { titel: 'Offset ohne Wirkung', stufe: OFFSET_STUFE, gesperrt: true, aendere: () => {} };
  const ab = wirkt === 'spaeter' ? 'Ab ' : ''; // im Einrollen und in der Pause ändert sich das Ziel erst mit der nächsten Belastung
  if (istSprintPhase(fahrt)) {
    return { titel: `${ab}Sprint ${mitVorzeichen(fahrt.sprintOffset)} W`, stufe: SPRINT_OFFSET_STUFE, aendere: (r) => aendereSprintOffset(fahrt, r * SPRINT_OFFSET_STUFE) };
  }
  return { titel: `${aktuellerSchritt(fahrt).ga ? 'GA' : `${ab}Belastung`} ${mitVorzeichen(fahrt.offset)} W`, stufe: OFFSET_STUFE, aendere: (r) => aendereOffset(fahrt, r * OFFSET_STUFE) };
}

/** Was das rechte Knopfpaar gerade verstellt: Wiederholungen, im GA und beim Ausrollen die Dauer. */
function umfangGriff(fahrt) {
  const art = dauerArt(fahrt);
  if (art === null) {
    return { titel: 'Wiederholungen', stufe: 1, was: 'Wiederholung', kann: (r) => kannWiederholung(fahrt, r), aendere: (r) => aendereWiederholung(fahrt, r) };
  }
  const plus = zusatzMinuten(fahrt);
  const titel = art === 'ga' ? 'GA-Dauer in min' : plus > 0 ? `Ausrollen +${plus} min` : 'Länger ausrollen, min';
  return { titel, stufe: DAUER_STUFE_MIN, was: `${DAUER_STUFE_MIN} Minuten`, kann: (r) => kannDauer(fahrt, r), aendere: (r) => aendereDauer(fahrt, r) };
}

function aktualisiereUmfang(e, fahrt) {
  const { titel, stufe, was, kann } = umfangGriff(fahrt);
  setzeText(e.wdhTitel, titel);
  for (const [knopf, richtung, zeichen, wort] of [[e.wdhMinus, -1, '−', 'weniger'], [e.wdhPlus, 1, '+', 'mehr']]) {
    setzeText(knopf, `${zeichen}${stufe}`);
    setzeAttribut(knopf, 'aria-label', `${stufe === 1 ? 'Eine ' : ''}${was} ${wort}`);
    knopf.disabled = !kann(richtung);
  }
}

function aktualisiereKnoepfe(e, fahrt) {
  const { titel, stufe, gesperrt = false } = wattGriff(fahrt);
  setzeText(e.wattTitel, titel);
  setzeText(e.wattMinus, `−${stufe}`);
  setzeText(e.wattPlus, `+${stufe}`);
  e.wattMinus.disabled = gesperrt;
  e.wattPlus.disabled = gesperrt;
  aktualisiereUmfang(e, fahrt);
  e.blockMinus.disabled = !kannBlock(fahrt, -1);
  e.blockPlus.disabled = !kannBlock(fahrt, 1);
  const pausiert = fahrt.status === 'pausiert';
  setzeText(e.pause, pausiert ? 'Weiter' : 'Pause');
  setzeAttribut(e.pause, 'aria-label', pausiert ? 'Weiter' : 'Pause');
  e.pause.classList.toggle('weiter', pausiert);
  for (const knopf of [e.blockMinus, e.blockPlus, e.weg]) knopf.hidden = pausiert;
  e.ende.hidden = !pausiert;
  e.ga.hidden = gaVorschau(fahrt) === null;
  setzeText(e.ga, pausiert ? 'Auf GA wechseln' : 'GA');
}

/** Zeichnet nur neu, wenn sich Aufbau, Größe oder Ausschnitt ändern. Sonst wandert nur die Linie. */
class Verlauf {
  #schluessel = '';
  #bild = null;
  #zoom = false;

  constructor() {
    this.kasten = h('section', { class: 'verlauf', onclick: () => { this.#zoom = !this.#zoom; } });
    this.linie = s('line', { class: 'position' });
    this.zeit = s('text', { class: 'position-text' });
    this.titel = h('span', { class: 'verlauf-titel' });
  }

  aktualisiere(fahrt) {
    const [breite, hoehe] = [this.kasten.clientWidth, this.kasten.clientHeight];
    if (!breite || !hoehe) return;
    const jetztMs = gefahreneMs(fahrt);
    const stuecke = zeitleiste(fahrt);
    const gesamt = stuecke.reduce((summe, t) => summe + t.dauerMs, 0);
    const von = this.#zoom ? Math.max(0, Math.min(gesamt - AUSSCHNITT_MS, Math.floor((jetztMs - AUSSCHNITT_VORLAUF_MS) / 1000) * 1000)) : 0;
    const bis = this.#zoom ? Math.min(gesamt, von + AUSSCHNITT_MS) : gesamt;
    const umfang = fahrt.abschnitte.map((a) => a.wiederholungen ?? a.dauer).join();
    const schluessel = [breite, hoehe, von, bis, fahrt.offset, fahrt.sprintOffset, fahrt.historie.length, umfang].join('|');
    if (schluessel !== this.#schluessel) {
      this.#schluessel = schluessel;
      this.#bild = zeichneProfil(stuecke, { breite, hoehe, ftp: fahrt.ftp, mitAchse: true, mitKopf: true, von, bis });
      this.#bild.svg.append(this.linie, this.zeit);
      this.kasten.replaceChildren(this.#bild.svg, this.titel);
    }
    this.#setzePosition(jetztMs, gesamt, breite);
  }

  #setzePosition(jetztMs, gesamt, breite) {
    const px = this.#bild.x(jetztMs);
    for (const [name, wert] of Object.entries({ x1: px, x2: px, y1: this.#bild.oben - 3, y2: this.#bild.grund })) setzeAttribut(this.linie, name, wert);
    const anker = px < 40 ? 'start' : px > breite - 40 ? 'end' : 'middle';
    setzeAttribut(this.zeit, 'x', px);
    setzeAttribut(this.zeit, 'y', 14);
    setzeAttribut(this.zeit, 'text-anchor', anker);
    setzeText(this.zeit, alsUhr(jetztMs / 1000));
    setzeText(this.titel, this.#zoom ? '10 min' : `noch ${alsUhr((gesamt - jetztMs) / 1000)}`);
    setzeAttribut(this.titel, 'data-seite', px > breite * 0.6 ? 'links' : 'rechts');
  }
}

function baueAktionen(app, fahrt) {
  const eingriff = (tat) => (richtung) => {
    app.takt();
    if (fahrt.status !== 'fertig') tat(richtung);
    app.nachEingriff();
  };
  return {
    watt: eingriff((r) => wattGriff(fahrt).aendere(r)),
    wdh: eingriff((r) => umfangGriff(fahrt).aendere(r)),
    block: eingriff((r) => aendereBlock(fahrt, r)),
    ueberspringe: eingriff(() => ueberspringeSchritt(fahrt, app.uhr.jetzt())),
    pause: eingriff(() => (fahrt.status === 'laeuft' ? pausiereFahrt(fahrt) : setzeFahrtFort(fahrt, app.uhr.jetzt()))),
    ga: async () => {
      const vorschau = gaVorschau(fahrt);
      if (!vorschau) return;
      const text = `Auf lockeres GA umsteigen? Noch ${alsDauer(vorschau.dauer * 1000)} bei ${vorschau.watt} W, danach Ausrollen. Die restlichen Intervalle entfallen.`;
      if (await frage(text, 'Auf GA umsteigen', 'Intervalle weiterfahren')) eingriff(() => steigeAufGaUm(fahrt, app.uhr.jetzt()))();
    },
    beende: async () => {
      if (await frage('Training wirklich beenden?', 'Beenden', 'Weiterfahren')) app.beende();
    },
  };
}

export function baueFahren(app) {
  const { fahrt } = app;
  const feld = baueFeld();
  const werte = baueWerte();
  const verlauf = new Verlauf();
  const knoepfe = baueKnoepfe(baueAktionen(app, fahrt));
  const rolleText = h('span');
  const rolle = h('button', { class: 'leiste', onclick: () => ['getrennt', 'neuverbinden'].includes(app.trainer.zustand) && app.verbindeRolle() }, h('span', { class: 'punkt' }), rolleText, h('span', { class: 'leiste-name' }, fahrt.training.name));
  const wurzel = h('main', { class: 'fahren' }, rolle, feld.wurzel, verlauf.kasten, werte.wurzel, knoepfe.wurzel);
  const aktualisiereRolle = () => {
    const { zustand, meldung } = app.trainer;
    rolle.dataset.zustand = meldung ? 'neuverbinden' : zustand;
    const verbinden = app.rollenFehler ? 'Ging nicht, nochmal tippen' : 'Rolle verbinden (tippen)';
    const texte = { getrennt: verbinden, neuverbinden: 'Verbinde neu … (tippen: wählen)' };
    setzeText(rolleText, texte[zustand] ?? rollenText(app.trainer));
  };
  const aktualisiere = () => {
    if (fahrt.status === 'fertig') return;
    aktualisiereFeld(feld, fahrt);
    aktualisiereWerte(werte, fahrt, app.uhr.jetzt());
    aktualisiereKnoepfe(knoepfe, fahrt);
    verlauf.aktualisiere(fahrt);
  };
  const beobachter = new ResizeObserver(aktualisiere);
  beobachter.observe(verlauf.kasten);
  aktualisiereRolle();
  aktualisiere();
  return { wurzel, aktualisiere, aktualisiereRolle, schliesse: () => beobachter.disconnect() };
}
