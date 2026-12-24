// Startbildschirm: heutiges Training, nächste Tage, Bibliothek.

import { h } from './dom.js';
import { grossesProfil, kopfzeile, meldung } from './bausteine.js';
import { miniProfil } from './profil.js';
import { erstelleFahrt, gefahreneMs, gesamtMs, zeitleiste } from '../engine.js';
import { bibliotheksGruppen, findeTraining, lokalesDatum, planAlter, tagesansicht } from '../plan-logik.js';
import { KATEGORIEN } from '../format.js';
import { ART_NAMEN, alsDauer, alsTag, alsUhr, alsZeitpunkt } from '../texte.js';

function planMeldung(app) {
  const { ergebnis } = app.abgleich;
  const alter = planAlter(app.plan);
  if (!app.plan) return null;
  if (ergebnis === 'code') return meldung('Der gespeicherte Code passt nicht mehr zum Plan. Bitte in den Einstellungen neu eingeben.', 'achtung');
  if (ergebnis === 'ungueltig') return meldung('Der neue Plan ist fehlerhaft. Es gilt der letzte gute Stand.', 'achtung');
  if (alter.veraltet) return meldung(`Plan veraltet, Stand ${alsZeitpunkt(app.plan.stand)}.${ergebnis === 'offline' ? ' Gerade kein Netz.' : ''}`, 'achtung');
  return null;
}

export function fortsetzenKarte(app) {
  const { fahrt } = app;
  if (!fahrt || fahrt.status === 'fertig') return null;
  return h('section', { class: 'karte fortsetzen' },
    h('p', { class: 'karte-vor' }, 'Angefangenes Training'),
    h('h2', {}, fahrt.training.name),
    h('p', {}, `Vom ${alsZeitpunkt(fahrt.begonnen)}, angehalten bei ${alsUhr(gefahreneMs(fahrt) / 1000)}.`),
    h('button', { class: 'knopf haupt', onclick: () => app.zeige('fahren') }, 'Fortsetzen'),
    h('button', { class: 'knopf', onclick: () => app.beende() }, 'Beenden und speichern'));
}

function leereKarte(app) {
  const texte = {
    ohneCode: ['Noch kein Plan', 'Gib in den Einstellungen einmal deinen Code ein, dann holt sich die App den Plan selbst.'],
    code: ['Code passt nicht', 'Der Code passt nicht zum veröffentlichten Plan. Bitte in den Einstellungen prüfen.'],
    fehlt: ['Noch kein Plan veröffentlicht', 'Der Coach hat noch nichts veröffentlicht. Später noch einmal öffnen.'],
    offline: ['Kein Netz', 'Der Plan konnte noch nie geladen werden. Mit Internet noch einmal öffnen.'],
    ungueltig: ['Plan fehlerhaft', 'Die veröffentlichte Datei lässt sich nicht lesen.'],
  };
  const [titel, text] = texte[app.abgleich.ergebnis] ?? ['Plan wird geladen', 'Einen Moment.'];
  return h('section', { class: 'karte' }, h('h2', {}, titel), h('p', {}, text),
    h('button', { class: 'knopf haupt', onclick: () => app.zeige('einstellungen') }, 'Einstellungen öffnen'));
}

const VORSCHAU_FTP = 200; // nur für die Form des Profils, solange keine FTP bekannt ist
const vorschauFtp = (app) => app.ftp().watt ?? VORSCHAU_FTP;

function vorschau(app, training) {
  const fahrt = erstelleFahrt(training, vorschauFtp(app));
  return { stuecke: zeitleiste(fahrt), dauer: alsDauer(gesamtMs(fahrt)), fahrt };
}

function heuteKarte(app, eintrag, aufraeumen) {
  if (!eintrag) {
    return h('section', { class: 'karte' }, h('p', { class: 'karte-vor' }, `Heute, ${alsTag(lokalesDatum())}`), h('h2', {}, 'Kein Eintrag im Plan'), h('p', {}, 'Wähle unten ein Training aus.'));
  }
  const training = findeTraining(app.plan, eintrag.trainingId);
  const kopf = [
    h('p', { class: 'karte-vor' }, `Heute, ${alsTag(eintrag.datum)} · ${ART_NAMEN[eintrag.art]}`, eintrag.vorlaeufig ? h('span', { class: 'marke' }, 'vorläufig') : null),
    h('h2', {}, eintrag.titel),
    eintrag.hinweis ? h('p', {}, eintrag.hinweis) : null,
  ];
  if (!training) return h('section', { class: 'karte' }, kopf);
  const { fahrt, dauer } = vorschau(app, training);
  const profil = grossesProfil(() => fahrt);
  aufraeumen.push(profil.schliesse);
  const variante = eintrag.art === 'draussen' ? h('p', { class: 'variante' }, `Rollenvariante: ${training.name}`) : null;
  return h('section', { class: 'karte gross' }, kopf, variante, profil.kasten,
    h('p', { class: 'dauer' }, h('strong', {}, dauer), training.beschreibung ? ` · ${training.beschreibung}` : ''),
    h('button', { class: 'knopf haupt riesig', onclick: () => app.bereiteVor(training) }, eintrag.art === 'draussen' ? 'Auf der Rolle fahren' : 'Training starten'));
}

function unterzeile(app, eintrag, training) {
  const dauer = training ? vorschau(app, training).dauer : null;
  const rolle = eintrag.art === 'draussen' && training ? `Rollenvariante: ${training.name}, ${dauer}` : dauer;
  return [ART_NAMEN[eintrag.art], rolle, eintrag.hinweis].filter(Boolean).join(' · ');
}

function tagZeile(app, eintrag) {
  const training = findeTraining(app.plan, eintrag.trainingId);
  const inhalt = [
    h('span', { class: 'zeile-tag' }, alsTag(eintrag.datum)),
    h('span', { class: 'zeile-text' },
      h('strong', {}, eintrag.titel),
      h('small', {}, unterzeile(app, eintrag, training)),
      eintrag.vorlaeufig ? h('span', { class: 'marke' }, 'vorläufig') : null),
  ];
  const klasse = `zeile${eintrag.vorlaeufig ? ' vorlaeufig' : ''}`;
  if (!training) return h('div', { class: klasse }, inhalt);
  return h('button', { class: klasse, onclick: () => app.bereiteVor(training) }, inhalt, miniProfil(vorschau(app, training).stuecke, app.ftp().watt));
}

export function trainingZeile(app, training) {
  const { stuecke, dauer } = vorschau(app, training);
  return h('button', { class: 'zeile', onclick: () => app.bereiteVor(training) },
    h('span', { class: 'zeile-text' }, h('strong', {}, training.name), h('small', {}, [dauer, training.beschreibung].filter(Boolean).join(' · '))),
    miniProfil(stuecke, vorschauFtp(app)));
}

function bibliothek(app) {
  return h('section', {}, h('h2', { class: 'abschnitt' }, 'Bibliothek'),
    bibliotheksGruppen(app.plan, KATEGORIEN).map(({ name, trainings }) => h('details', { class: 'gruppe' },
      h('summary', {}, name, h('small', {}, String(trainings.length))),
      trainings.map((t) => trainingZeile(app, t)))));
}

export function baueHeute(app) {
  const aufraeumen = [];
  const { heute, naechste } = tagesansicht(app.plan, lokalesDatum());
  const einstellungen = h('button', { class: 'kopf-knopf rechts', onclick: () => app.zeige('einstellungen') }, 'Einstellungen');
  const inhalt = app.plan
    ? [heuteKarte(app, heute, aufraeumen),
      naechste.length > 0 ? h('section', {}, h('h2', { class: 'abschnitt' }, 'Nächste Tage'), naechste.map((t) => tagZeile(app, t))) : null,
      bibliothek(app)]
    : [leereKarte(app), bibliothek(app)];
  const wurzel = h('main', { class: 'seite hell' }, kopfzeile('Rollentrainer', { rechts: einstellungen }), planMeldung(app), fortsetzenKarte(app), inhalt);
  return { wurzel, schliesse: () => aufraeumen.forEach((f) => f()) };
}
