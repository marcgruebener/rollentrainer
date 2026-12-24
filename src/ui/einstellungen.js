// Einstellungen: Code, Plan, FTP, Wachhalten mit Gerätetest, Rolle, Verlauf.

import { h, setzeText } from './dom.js';
import { kopfzeile, meldung } from './bausteine.js';
import { rollenKarte } from './rolle.js';
import { ftpKarteOhneCoach } from './ftp.js';
import { istCodeGueltig, normalisiereCode } from '../krypto.js';
import { istFtpGueltig } from '../format.js';
import { planAlter } from '../plan-logik.js';
import { alsUhr, alsZeitpunkt } from '../texte.js';

const ABGLEICH_TEXTE = {
  neu: 'Neuer Plan geladen.', gleich: 'Plan ist aktuell.', ohneCode: 'Es ist noch kein Code eingegeben.',
  offline: 'Kein Netz oder Seite nicht erreichbar. Es gilt der letzte Stand.', fehlt: 'Es ist noch kein Plan veröffentlicht.',
  code: 'Der Code passt nicht zum Plan.', ungueltig: 'Der veröffentlichte Plan ist fehlerhaft. Es gilt der letzte gute Stand.',
};

const karte = (titel, ...inhalt) => h('section', { class: 'karte' }, h('h2', {}, titel), ...inhalt);

function codeKarte(app) {
  const feld = h('input', { type: 'text', id: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX' });
  const antwort = h('p', { class: 'meldung', role: 'status', hidden: true });
  const zeige = (text) => { setzeText(antwort, text); antwort.hidden = false; };
  const speichere = async (ereignis) => {
    ereignis.preventDefault();
    if (!istCodeGueltig(feld.value)) {
      zeige('Der Code hat 20 Zeichen, nur Buchstaben und Ziffern. I, O, 0 und 1 kommen nicht vor.');
      return;
    }
    zeige('Prüfe …');
    const ergebnis = await app.setzeCode(normalisiereCode(feld.value));
    zeige(ergebnis === 'neu' || ergebnis === 'gleich' ? 'Code stimmt, Plan geladen.' : ABGLEICH_TEXTE[ergebnis]);
    if (ergebnis === 'neu' || ergebnis === 'gleich') feld.value = '';
  };
  return karte('Code', h('form', { onsubmit: speichere },
    h('label', { for: 'code' }, app.speicher.lies('code') ? 'Code ist gespeichert. Neuen eingeben:' : 'Code vom Mac eingeben:'),
    feld, h('button', { class: 'knopf haupt', onclick: speichere }, 'Speichern')), antwort);
}

function planKarte(app) {
  const stand = h('p');
  const alt = meldung('Dieser Plan ist veraltet.', 'achtung');
  const geprueft = h('p', { class: 'leise', role: 'status' });
  const knopf = h('button', { class: 'knopf', onclick: () => app.gleicheAb() }, 'Jetzt abgleichen');
  const aktualisiere = () => {
    setzeText(stand, app.plan ? `Stand ${alsZeitpunkt(app.plan.stand)}` : 'Noch kein Plan geladen.');
    alt.hidden = !planAlter(app.plan).veraltet;
    const { laeuft, ergebnis, zeit } = app.abgleich;
    setzeText(geprueft, laeuft ? 'Gleiche ab …' : ergebnis ? `${ABGLEICH_TEXTE[ergebnis]} Geprüft ${alsZeitpunkt(zeit)}.` : '');
    knopf.disabled = laeuft;
  };
  aktualisiere();
  return { element: karte('Plan', stand, alt, geprueft, knopf), aktualisiere };
}

function ftpKarte(app) {
  const wert = h('p');
  const feld = h('input', { type: 'number', id: 'ftp', inputmode: 'numeric', min: 50, max: 600, step: 1 });
  const fehler = h('p', { class: 'meldung achtung', hidden: true }, 'Bitte eine ganze Zahl von 50 bis 600 eingeben.');
  const zurueck = h('button', { class: 'knopf', onclick: () => app.setzeFtp(null) });
  const speichere = (ereignis) => {
    ereignis.preventDefault();
    const watt = Number(feld.value);
    fehler.hidden = istFtpGueltig(watt);
    if (!istFtpGueltig(watt)) return;
    feld.value = '';
    app.setzeFtp(watt);
  };
  const aktualisiere = () => {
    const ftp = app.ftp();
    const coach = ftp.coach === null ? 'noch kein Coach-Wert' : `Coach ${ftp.coach} W seit ${app.plan.ftp.seit.split('-').reverse().join('.')}`;
    setzeText(wert, ftp.quelle === 'hand' ? `${ftp.watt} W von Hand (${coach})` : coach);
    zurueck.hidden = ftp.quelle !== 'hand' || ftp.coach === null;
    setzeText(zurueck, `Coach-Wert ${ftp.coach} W übernehmen`);
  };
  aktualisiere();
  return { element: karte('FTP', wert, zurueck, h('form', { onsubmit: speichere }, h('label', { for: 'ftp' }, 'Von Hand ändern (Watt):'), feld, h('button', { class: 'knopf', onclick: speichere }, 'Übernehmen')), fehler), aktualisiere };
}

/** Misst, wie lange der Bildschirm bei liegendem Gerät anbleibt. Geht er aus, wird die Seite unsichtbar. */
function wachTest(app, aktualisiere) {
  const ausgabe = h('p', { class: 'leise', role: 'status' });
  let test = null;
  const dauer = () => alsUhr((Date.now() - test.start) / 1000);
  const stoppe = (text) => {
    clearInterval(test.uhr);
    document.removeEventListener('visibilitychange', test.beiWechsel);
    test = null;
    app.wach.aus();
    setzeText(knopf, 'Wachhalten testen');
    setzeText(ausgabe, text);
    aktualisiere();
  };
  const knopf = h('button', { class: 'knopf', onclick: async () => {
    if (test) {
      stoppe(`Bildschirm blieb ${dauer()} an.`);
      return;
    }
    test = { start: Date.now(), beiWechsel: () => document.visibilityState === 'hidden' && stoppe(`Bildschirm ging nach ${dauer()} aus oder die App wurde verlassen.`) };
    document.addEventListener('visibilitychange', test.beiWechsel);
    test.uhr = setInterval(() => setzeText(ausgabe, `Läuft seit ${dauer()}. Handy liegen lassen und nicht berühren.`), 1000);
    setzeText(knopf, 'Test beenden');
    await app.wach.an();
    aktualisiere();
  } }, 'Wachhalten testen');
  return { knopf, ausgabe, schliesse: () => test && stoppe('') };
}

function wachKarte(app) {
  const gesamt = h('p');
  const standard = h('li');
  const bluefy = h('li');
  const umschalter = h('button', { class: 'knopf', onclick: () => app.wach.setzeBluefyWert(!app.wach.bluefyWert) });
  const aktualisiere = () => {
    const laeuft = app.wach.gewuenscht;
    const stand = laeuft ? app.wach.status() : app.wach.zuletzt ?? app.wach.status();
    const ergebnis = stand.aktiv ? 'aktiv' : 'nicht aktiv, dieser Browser lässt es nicht zu';
    const ruhe = app.wach.zuletzt ? `Gerade aus. Beim letzten Mal war das Wachhalten ${ergebnis}.` : 'Gerade aus. Es schaltet sich vor dem Start und beim Fahren von selbst ein.';
    setzeText(gesamt, laeuft ? `Wachhalten ist ${ergebnis}.` : ruhe);
    setzeText(standard, `Browser (Wake Lock): ${stand.standard}`);
    setzeText(bluefy, `Bluefy: ${stand.bluefy}`);
    setzeText(umschalter, `Bluefy-Variante umstellen (jetzt ${app.wach.bluefyWert})`);
    umschalter.hidden = !app.wach.hatBluefy;
  };
  const test = wachTest(app, aktualisiere);
  aktualisiere();
  const element = karte('Bildschirm wachhalten', gesamt, h('ul', { class: 'leise' }, standard, bluefy), test.knopf, test.ausgabe, umschalter,
    app.ohneCoach && !app.wach.hatBluefy ? null : h('p', { class: 'leise' }, 'Zum Testen in iOS die automatische Sperre kurz auf 30 Sekunden stellen. Geht der Bildschirm trotzdem aus, die Bluefy-Variante umstellen und noch einmal testen.'));
  return { element, aktualisiere, schliesse: test.schliesse };
}

function verlaufKarte(app) {
  const liste = app.speicher.verlauf();
  if (liste.length === 0) return karte('Verlauf', h('p', { class: 'leise' }, 'Noch nichts gefahren.'));
  return karte('Verlauf', liste.map((eintrag) => h('button', { class: 'zeile', onclick: () => app.zeige('danach', { eintrag, frisch: false }) },
    h('span', { class: 'zeile-text' }, h('strong', {}, eintrag.name), h('small', {}, `${alsZeitpunkt(eintrag.begonnen)} · ${alsUhr(eintrag.dauerMs / 1000)}${eintrag.belastung.schnittWatt === null ? '' : ` · Ø ${eintrag.belastung.schnittWatt} W`}`)))));
}

export function baueEinstellungen(app, { hinweis = null } = {}) {
  const plan = app.ohneCoach ? null : planKarte(app);
  const ftp = app.ohneCoach ? ftpKarteOhneCoach(app) : ftpKarte(app);
  const wach = wachKarte(app);
  const rolle = rollenKarte(app);
  app.wach.beiAenderung = wach.aktualisiere;
  const wurzel = h('main', { class: 'seite hell' }, kopfzeile('Einstellungen', { zurueck: () => app.zeige('heute') }),
    hinweis ? meldung(hinweis, 'achtung') : null, app.ohneCoach ? null : codeKarte(app), plan?.element, ftp.element, h('h2', { class: 'abschnitt' }, 'Rolle'), rolle.element, wach.element, verlaufKarte(app));
  return {
    wurzel,
    aktualisiereRolle: rolle.aktualisiere,
    aktualisierePlan: () => { plan?.aktualisiere(); ftp.aktualisiere(); },
    schliesse: () => { wach.schliesse(); app.wach.beiAenderung = () => {}; },
  };
}
