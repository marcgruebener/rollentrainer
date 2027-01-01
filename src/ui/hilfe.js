// Kurzanleitung der Fassung ohne Coach, passend zum Gerät.

import { h } from './dom.js';
import { kopfzeile } from './bausteine.js';
import { adresseKopieren } from './start.js';
import { BLUEFY_ADRESSE, geraeteArt } from '../geraet.js';

const karte = (titel, ...inhalt) => h('section', { class: 'karte' }, h('h2', {}, titel), ...inhalt);
const liste = (...punkte) => h('ol', { class: 'schritte' }, punkte.map((p) => h('li', {}, p)));

const EINRICHTEN = {
  ios: () => karte('iPhone einrichten',
    liste('Die App Bluefy laden und Bluetooth erlauben.', 'Die Adresse dieser App kopieren und in Bluefy öffnen.', 'Dort als Lesezeichen speichern.'),
    h('a', { class: 'knopf', href: BLUEFY_ADRESSE }, 'Bluefy im App Store'), adresseKopieren()),
  android: () => karte('Android einrichten',
    liste('Diese Seite in Google Chrome öffnen.', 'Im Chrome-Menü (drei Punkte) „Zum Startbildschirm hinzufügen“ wählen. Dann startet sie wie eine App.',
      'Beim ersten Verbinden Bluetooth erlauben. Findet Chrome keine Rolle, zusätzlich den Standort einschalten, ältere Android-Versionen brauchen ihn für die Suche.')),
  computer: () => karte('Computer einrichten', liste('Diese Seite in Google Chrome öffnen.', 'Bluetooth am Computer einschalten.')),
};

export function baueHilfe(app) {
  const wurzel = h('main', { class: 'seite hell' }, kopfzeile('So funktioniert’s', { zurueck: () => app.zeige('heute') }),
    EINRICHTEN[geraeteArt()](),
    karte('Losfahren',
      liste('Rolle einstecken und kurz antreten, damit sie aufwacht.', 'Zwift, die App des Herstellers und andere Trainings-Apps ganz schließen. Nur eine App kann die Rolle steuern.',
        'Training wählen, „Rolle verbinden“ tippen, deine Rolle auswählen, „Start“.', 'Die Rolle stellt die Watt selbst ein. Du trittst nur gleichmäßig weiter, am besten ohne zu schalten.')),
    karte('Während der Fahrt',
      h('ul', { class: 'schritte' },
        h('li', {}, h('strong', {}, '−5 / +5'), ' macht alle restlichen Belastungen leichter oder schwerer. Bei kurzen Sprints sind es 25 W.'),
        h('li', {}, h('strong', {}, '−1 / +1'), ' nimmt Wiederholungen weg oder hängt welche an.'),
        h('li', {}, h('strong', {}, 'GA'), ' tauscht die restlichen Intervalle gegen lockeres Fahren, wenn die Beine nicht wollen. Die Watt kannst du dort weiter mit −5 / +5 anpassen.'),
        h('li', {}, h('strong', {}, 'Länger ausrollen:'), ' Beim Ausrollen hängt +10 jeweils zehn Minuten an.'),
        h('li', {}, h('strong', {}, 'Auto-Pause:'), ' Hörst du auf zu treten, hält das Training an. Lostreten, und es läuft weiter.'),
        h('li', {}, h('strong', {}, 'Verbindung weg:'), ' Die Leiste oben wird gelb. Die App verbindet sich von selbst neu.'))),
    karte('So gelingt der FTP-Test',
      liste('Ausgeruht starten, Ventilator an, Trinken in Reichweite.', 'In den „5 min hart“ den Widerstand mit − und + und der Schaltung so einstellen, dass du kräftig, aber rund trittst.',
        'Die 20 min etwas zurückhaltend beginnen. Ab der Hälfte steigern, wenn noch etwas geht. Der Durchschnitt steht oben rechts.', 'Nicht anhalten, sonst wird das Ergebnis ungenau.')),
    karte('Bitte beachten',
      h('p', {}, 'Fahr nur gesund. Hör sofort auf bei Brustschmerz, Schwindel oder Atemnot, die nicht zur Anstrengung passt. Mit Herz-Kreislauf-Erkrankung oder nach langer Pause vorher ärztlich abklären, besonders vor Test, Sprints und VO2max.'),
      h('p', { class: 'leise' }, 'Läuft mit smarten Rollen, die den Bluetooth-Standard FTMS können. Erprobt ist bisher die Wahoo KICKR. Ohne FTMS geht es nicht, laut Garmin betrifft das zum Beispiel Tacx NEO, NEO 2, NEO 2T, Flow und Vortex.'),
      h('p', { class: 'leise' }, 'Deine FTP und dein Verlauf bleiben auf diesem Gerät. Es gibt kein Konto und keine Aufzeichnung für Strava oder Garmin.')));
  return { wurzel };
}
