// Startbildschirm der Fassung ohne Coach: FTP, Einstieg, Bibliothek mit Erklärungen.

import { h, kopiere, setzeText } from './dom.js';
import { kopfzeile } from './bausteine.js';
import { fortsetzenKarte, trainingZeile } from './heute.js';
import { ftpFormular, herkunftText, istGeschaetzt } from './ftp.js';
import { KATEGORIEN } from '../format.js';
import { bibliotheksGruppen } from '../plan-logik.js';
import { EINSTIEGS_TRAININGS, FREUNDE_BIBLIOTHEK, GRUPPEN_TEXTE } from '../freunde-inhalt.js';
import { FTP_TEST } from '../ftp-test.js';
import { BLUEFY_ADRESSE, geraeteArt } from '../geraet.js';

export function adresseKopieren() {
  const knopf = h('button', { class: 'knopf', onclick: async () => {
    const adresse = location.origin + location.pathname;
    setzeText(knopf, await kopiere(adresse) ? 'Adresse kopiert' : adresse);
  } }, 'Adresse dieser App kopieren');
  return knopf;
}

/** Ohne Bluetooth im Browser läuft nichts, deshalb steht der richtige Weg ganz oben. */
function browserKarte(app) {
  if (app.trainer.constructor.istVerfuegbar()) return null;
  if (geraeteArt() === 'ios') {
    return h('section', { class: 'karte achtung-karte' }, h('h2', {}, 'Noch ein Schritt am iPhone'),
      h('p', {}, 'Safari kann keine Rolle steuern. Lade die App Bluefy, kopiere diese Adresse und öffne sie dort.'),
      h('a', { class: 'knopf haupt', href: BLUEFY_ADRESSE }, 'Bluefy im App Store'), adresseKopieren());
  }
  return h('section', { class: 'karte achtung-karte' }, h('h2', {}, 'Bitte in Chrome öffnen'),
    h('p', {}, 'Dieser Browser kann keine Rolle steuern. Kopiere die Adresse und öffne sie in Google Chrome.'), adresseKopieren());
}

function willkommen(app) {
  return h('section', { class: 'karte' }, h('h2', {}, 'Los geht’s mit deiner FTP'),
    h('p', {}, 'Die FTP ist ungefähr die Leistung, die du eine Stunde lang halten kannst. Die App rechnet daraus die Watt für jedes Training aus.'),
    ftpFormular(app, () => app.zeige('heute')));
}

function ftpKarte(app) {
  const geschaetzt = istGeschaetzt(app);
  return h('section', { class: 'karte gross' }, h('p', { class: 'karte-vor' }, 'Deine FTP'), h('h2', {}, `${app.ftp().watt} W`),
    h('p', { class: 'leise' }, herkunftText(app)),
    geschaetzt ? h('p', {}, 'Fahr als Nächstes den FTP-Test, dann passen die Watt genau zu dir.') : null,
    h('button', { class: `knopf ${geschaetzt ? 'haupt' : ''}`, onclick: () => app.bereiteVor(FTP_TEST) }, 'FTP-Test fahren (55 min)'),
    h('button', { class: 'knopf', onclick: () => app.zeige('einstellungen') }, 'FTP ändern'));
}

function gruppe(app, { name, trainings }) {
  const [text, wieOft] = GRUPPEN_TEXTE[name] ?? [];
  return h('details', { class: 'gruppe' }, h('summary', {}, name, h('small', {}, String(trainings.length))),
    text ? h('p', { class: 'gruppe-text' }, text, ' ', h('strong', {}, wieOft)) : null,
    trainings.map((t) => trainingZeile(app, t)));
}

export function baueStart(app) {
  const rechts = h('button', { class: 'kopf-knopf rechts', onclick: () => app.zeige('einstellungen') }, 'Einstellungen');
  const hatFtp = app.ftp().watt !== null;
  const wurzel = h('main', { class: 'seite hell' }, kopfzeile('Rollentrainer', { rechts }), browserKarte(app), fortsetzenKarte(app),
    hatFtp ? ftpKarte(app) : willkommen(app),
    h('button', { class: 'knopf', onclick: () => app.zeige('hilfe') }, 'So funktioniert die App'),
    h('section', {}, h('h2', { class: 'abschnitt' }, 'Zum Einstieg'), EINSTIEGS_TRAININGS.map((t) => trainingZeile(app, t))),
    h('section', {}, h('h2', { class: 'abschnitt' }, 'Alle Trainings'), bibliotheksGruppen(null, KATEGORIEN, FREUNDE_BIBLIOTHEK).map((g) => gruppe(app, g))));
  return { wurzel };
}
