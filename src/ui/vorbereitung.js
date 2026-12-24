// Vor dem Start: Umfang und Offset einstellen, Rolle verbinden.

import { h, setzeText } from './dom.js';
import { grossesProfil, kopfzeile, regler } from './bausteine.js';
import { rollenKarte } from './rolle.js';
import {
  OFFSET_MAX, OFFSET_STUFE, SPRINT_OFFSET_MAX, SPRINT_OFFSET_STUFE, aendereBlock, aendereOffset, aendereSprintOffset, aendereWiederholung,
  gesamtMs, gruppen, hatSprints, kannBlock, kannWiederholung, wattBei,
} from '../engine.js';
import { alsDauer, alsUhr, alsWatt, mitVorzeichen } from '../texte.js';

function reglerFuerGruppe(fahrt, gruppe, mehrere, nachAenderung) {
  const bloecke = () => fahrt.abschnitte.filter((a) => a.typ === 'block' && a.gruppe === gruppe);
  const zusatz = mehrere ? ` (${bloecke()[0].name.replace(/\s*\d+$/, '')})` : '';
  const wdhText = () => [...new Set(bloecke().map((b) => b.wiederholungen))].join(' / ');
  return [
    regler(`Wiederholungen${zusatz}`, () => ({ text: wdhText(), minus: kannWiederholung(fahrt, -1, gruppe), plus: kannWiederholung(fahrt, 1, gruppe) }),
      (d) => { aendereWiederholung(fahrt, d, gruppe); nachAenderung(); }),
    regler(`Blöcke${zusatz}`, () => ({ text: String(bloecke().length), minus: kannBlock(fahrt, -1, gruppe), plus: kannBlock(fahrt, 1, gruppe) }),
      (d) => { aendereBlock(fahrt, d, gruppe); nachAenderung(); }),
  ];
}

function schrittText(fahrt, schritt) {
  const watt = alsWatt(wattBei(fahrt, schritt, 0), wattBei(fahrt, schritt, schritt.dauer * 1000));
  const kadenz = schritt.kadenz ? ` · ${schritt.kadenz.join('–')} U/min` : '';
  return `${alsUhr(schritt.dauer)} · ${schritt.typ === 'frei' ? 'ohne ERG' : watt}${kadenz}${schritt.hinweis ? ` · ${schritt.hinweis}` : ''}`;
}

function ablauf(fahrt) {
  const zeile = (name, text, zweck) => h('li', { class: `ablauf-${zweck}` }, h('strong', {}, name), h('span', {}, text));
  return fahrt.abschnitte.map((a) => {
    if (a.typ !== 'block') return zeile(a.name, schrittText(fahrt, a), a.zweck);
    return h('li', { class: 'ablauf-belastung' }, h('strong', {}, `${a.name}, ${a.wiederholungen}x`), a.schritte.map((s) => h('span', {}, `${s.name}: ${schrittText(fahrt, s)}`)));
  });
}

/** Reine Tests ohne ERG haben nichts, worauf ein Offset wirken könnte. */
const hatZielwatt = (fahrt) => fahrt.abschnitte.some((a) => (a.schritte ?? [a]).some((s) => s.zweck === 'belastung' && s.typ !== 'frei'));

export function baueVorbereitung(app) {
  const { entwurf: fahrt } = app;
  const { training } = fahrt;
  const profil = grossesProfil(() => fahrt);
  const dauer = h('strong');
  const liste = h('ol', { class: 'ablauf' });
  const rolle = rollenKarte(app);
  const start = h('button', { class: 'knopf haupt riesig', onclick: () => app.starte() }, 'Start');
  const ohne = h('button', { class: 'knopf still', onclick: () => app.starte() }, 'Ohne Rolle starten');
  const namen = gruppen(fahrt);
  const alleRegler = [
    ...namen.flatMap((g) => reglerFuerGruppe(fahrt, g, namen.length > 1, () => aktualisiere())),
    ...(hatZielwatt(fahrt) ? [regler('Offset Belastung', () => ({ text: `${mitVorzeichen(fahrt.offset)} W`, minus: fahrt.offset > -OFFSET_MAX, plus: fahrt.offset < OFFSET_MAX }),
      (d) => { aendereOffset(fahrt, d * OFFSET_STUFE); aktualisiere(); })] : []),
    ...(hatSprints(fahrt) ? [regler('Offset Sprints', () => ({ text: `${mitVorzeichen(fahrt.sprintOffset)} W`, minus: fahrt.sprintOffset > -SPRINT_OFFSET_MAX, plus: fahrt.sprintOffset < SPRINT_OFFSET_MAX }),
      (d) => { aendereSprintOffset(fahrt, d * SPRINT_OFFSET_STUFE); aktualisiere(); })] : []),
  ];
  function aktualisiere() {
    alleRegler.forEach((r) => r.aktualisiere());
    setzeText(dauer, alsDauer(gesamtMs(fahrt)));
    liste.replaceChildren(...ablauf(fahrt));
    profil.zeichne();
  }
  function aktualisiereRolle() {
    const bereit = ['verbunden', 'neuverbinden'].includes(app.trainer.zustand);
    rolle.aktualisiere();
    start.disabled = !bereit;
    ohne.hidden = bereit;
  }
  aktualisiere();
  aktualisiereRolle();
  const wurzel = h('main', { class: 'seite hell' },
    kopfzeile(training.name, { zurueck: () => app.zeige('heute') }),
    h('p', { class: 'dauer' }, dauer, ` · ${training.kategorie} · FTP ${fahrt.ftp} W`, training.hfBand ? ` · Puls ${training.hfBand.join('–')}` : ''),
    training.beschreibung ? h('p', {}, training.beschreibung) : null,
    profil.kasten,
    alleRegler.length > 0 ? h('section', { class: 'karte' }, alleRegler.map((r) => r.element)) : null,
    rolle.element, start, ohne,
    h('h2', { class: 'abschnitt' }, 'Ablauf'), liste);
  return { wurzel, aktualisiereRolle, schliesse: profil.schliesse };
}
