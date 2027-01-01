// Trainingslogik ohne DOM und ohne Bluetooth. Eine Fahrt ist ein reines JSON-Objekt, das die Funktionen
// hier direkt verändern. Zeiten sind ganze Millisekunden, "jetzt" kommt immer von außen.

export const OFFSET_STUFE = 5;
export const OFFSET_MAX = 100;
export const SPRINT_OFFSET_STUFE = 25;
export const SPRINT_OFFSET_MAX = 300;
export const WIDERSTAND_STUFE = 2;
export const WIDERSTAND_START = 30;
export const STILLSTAND_MS = 5000;
export const SCHONFRIST_MS = 10000;
export const DATEN_ALT_MS = 3000;
export const MAX_SPRUNG_MS = 120000;
export const DAUER_STUFE_MIN = 10;
const AUSROLLEN_PLUS_MAX_S = 2 * 3600;
const GA_MAX_S = 5 * 3600;
const GA_PCT = 60;
const GA_MIN_S = 600;
const GA_REST_MIN_S = 60;
const INTENSIV_AB_PCT = 75;
const PAUSE_PCT = 40;
const WDH_MAX = 40;
const BLOECKE_MAX = 12;
const TRITT_WATT = 15;
const ERSATZAUSROLLEN = { typ: 'rampe', name: 'Ausrollen', zweck: 'ausrollen', dauer: 300, vonPct: 55, bisPct: 45 };
const ERSATZPAUSE = { typ: 'konstant', name: 'Blockpause', zweck: 'pause', dauer: 300, pct: 50 };

const kopiere = (wert) => JSON.parse(JSON.stringify(wert));
const begrenze = (wert, min, max) => Math.min(max, Math.max(min, wert));
const leereSummen = () => ({ messMs: 0, wattMs: 0, kadenzMessMs: 0, kadenzMs: 0, sollMs: 0 });

// ---------- Anlegen und Wiederherstellen ----------

/** Vorgaben am Block gelten für seine Belastungsschritte, solange dort nichts Eigenes steht. */
function vererbeVorgaben(block) {
  const { kadenz, hinweis: text } = block;
  const erbe = (s) => (s.zweck === 'belastung' ? { ...s, kadenz: s.kadenz ?? kadenz, hinweis: s.hinweis ?? text } : s);
  return { ...block, schritte: block.schritte.map(erbe), wdhPlan: block.wiederholungen };
}

export function erstelleFahrt(training, ftp) {
  const { abschnitte, ...kopf } = kopiere(training);
  return {
    v: 1,
    training: kopf,
    ftp,
    offset: 0,
    sprintOffset: 0,
    widerstand: WIDERSTAND_START,
    abschnitte: abschnitte.map((a) => (a.typ === 'block' ? vererbeVorgaben(a) : a)),
    pos: { a: 0, w: 0, s: 0 },
    imSchrittMs: 0,
    summen: leereSummen(),
    historie: [],
    status: 'bereit',
    pauseGrund: null,
    ende: null,
    begonnen: null,
    beendet: null,
    letzterTick: null,
    schonfristBis: 0,
    stehtSeit: null,
    messung: null,
  };
}

/** Gespeicherte Fahrt nach Neuladen: steht immer auf Pause, die Lücke zählt nicht als Trainingszeit. */
export function stelleFahrtWiederHer(gespeichert) {
  const fahrt = kopiere(gespeichert);
  if (fahrt.status === 'laeuft') pausiereFahrt(fahrt);
  if (fahrt.status === 'pausiert') fahrt.pauseGrund = 'hand';
  fahrt.letzterTick = null;
  fahrt.stehtSeit = null;
  fahrt.messung = null;
  fahrt.sprintOffset ??= 0;
  return fahrt;
}

/** Gespeicherten Stand nur übernehmen, wenn die Engine damit rechnen kann. Sonst null statt Absturz beim Start. */
export function oeffneGespeicherteFahrt(gespeichert) {
  try {
    if (gespeichert.v !== 1 || !Number.isFinite(gespeichert.ftp) || typeof gespeichert.training.name !== 'string') return null;
    const fahrt = stelleFahrtWiederHer(gespeichert);
    if (fahrt.status !== 'pausiert' || !Number.isFinite(gesamtMs(fahrt))) return null;
    steuerung(fahrt);
    blockStand(fahrt);
    zusammenfassung(fahrt);
    return fahrt;
  } catch {
    return null;
  }
}

// ---------- Aufbau des Trainings ----------

/** Schritte einer Wiederholung. Bei letztePauseWeglassen entfällt die Pause am Ende der letzten. */
function schritteDerRunde(abschnitt, w) {
  if (abschnitt.typ !== 'block') return [abschnitt];
  if (!abschnitt.letztePauseWeglassen || w < abschnitt.wiederholungen - 1) return abschnitt.schritte;
  let laenge = abschnitt.schritte.length;
  while (laenge > 1 && abschnitt.schritte[laenge - 1].zweck === 'pause') laenge -= 1;
  return abschnitt.schritte.slice(0, laenge);
}

function rundenZahl(abschnitt) {
  return abschnitt.typ === 'block' ? abschnitt.wiederholungen : 1;
}

function schrittAn(fahrt, pos) {
  const abschnitt = fahrt.abschnitte[pos.a];
  if (!abschnitt) return null;
  return abschnitt.typ === 'block' ? abschnitt.schritte[pos.s] : abschnitt;
}

function naechstePos(fahrt, pos) {
  const abschnitt = fahrt.abschnitte[pos.a];
  if (pos.s + 1 < schritteDerRunde(abschnitt, pos.w).length) return { ...pos, s: pos.s + 1 };
  if (pos.w + 1 < rundenZahl(abschnitt)) return { a: pos.a, w: pos.w + 1, s: 0 };
  return pos.a + 1 < fahrt.abschnitte.length ? { a: pos.a + 1, w: 0, s: 0 } : null;
}

export function aktuellerSchritt(fahrt) {
  return fahrt.status === 'fertig' ? null : schrittAn(fahrt, fahrt.pos);
}

function pctBei(schritt, ms) {
  if (schritt.typ !== 'rampe') return schritt.pct;
  const sekunde = Math.floor(ms / 1000);
  return schritt.vonPct + (schritt.bisPct - schritt.vonPct) * Math.min(1, sekunde / (schritt.grundDauer ?? schritt.dauer));
}

/** Sprints haben einen eigenen Offset, alle anderen Belastungen teilen sich den normalen. */
function offsetFuer(fahrt, schritt) {
  if (schritt.zweck !== 'belastung') return 0;
  return schritt.sprint ? fahrt.sprintOffset : fahrt.offset;
}

/** Zielwatt eines Schritts. Der Offset wirkt nur auf Belastung, frei hat kein Ziel. */
export function wattBei(fahrt, schritt, ms) {
  if (schritt.typ === 'frei') return null;
  const basis = Math.round((pctBei(schritt, ms) * fahrt.ftp) / 100);
  return Math.max(0, basis + offsetFuer(fahrt, schritt));
}

export function zielwatt(fahrt) {
  const schritt = aktuellerSchritt(fahrt);
  return schritt ? wattBei(fahrt, schritt, fahrt.imSchrittMs) : null;
}

/** Was die Rolle gerade tun soll. null heißt: nichts senden. */
export function steuerung(fahrt) {
  if (fahrt.status === 'bereit') return null;
  if (fahrt.status === 'fertig') return { modus: 'leer' };
  const ziel = zielwatt(fahrt);
  const pausenlast = Math.round((fahrt.ftp * PAUSE_PCT) / 100);
  if (fahrt.status !== 'laeuft') return { modus: 'erg', wert: Math.min(ziel ?? pausenlast, pausenlast) };
  return ziel === null ? { modus: 'widerstand', wert: fahrt.widerstand } : { modus: 'erg', wert: ziel };
}

// ---------- Ablauf ----------

export function starteFahrt(fahrt, jetzt) {
  if (fahrt.status !== 'bereit') return;
  Object.assign(fahrt, { status: 'laeuft', begonnen: jetzt, letzterTick: jetzt, schonfristBis: jetzt + SCHONFRIST_MS, stehtSeit: null });
}

export function pausiereFahrt(fahrt, grund = 'hand') {
  if (fahrt.status !== 'laeuft' && fahrt.status !== 'pausiert') return;
  if (fahrt.status === 'laeuft') fahrt.summen.pausen = (fahrt.summen.pausen ?? 0) + 1;
  fahrt.status = 'pausiert';
  fahrt.pauseGrund = grund;
}

export function setzeFahrtFort(fahrt, jetzt) {
  if (fahrt.status !== 'pausiert') return;
  Object.assign(fahrt, { status: 'laeuft', pauseGrund: null, letzterTick: jetzt, schonfristBis: jetzt + SCHONFRIST_MS, stehtSeit: null });
}

/** Im freien Abschnitt je Minute [Wattmillisekunden, Millisekunden], daraus liest der FTP-Test die Einteilung. */
function zaehleMinute(fahrt, wattMs, ms) {
  const minuten = (fahrt.summen.minuten ??= []);
  const nr = Math.floor(fahrt.imSchrittMs / 60000);
  while (minuten.length <= nr) minuten.push([0, 0]);
  minuten[nr][0] += wattMs;
  minuten[nr][1] += ms;
}

function zaehleMessung(fahrt, ms, jetzt) {
  const { messung, summen } = fahrt;
  if (!messung || jetzt - messung.zeit > DATEN_ALT_MS) return;
  if (messung.watt !== null) {
    summen.messMs += ms;
    summen.wattMs += messung.watt * ms;
    if (aktuellerSchritt(fahrt).typ === 'frei') zaehleMinute(fahrt, messung.watt * ms, ms);
  }
  if (messung.kadenz !== null) {
    summen.kadenzMessMs += ms;
    summen.kadenzMs += messung.kadenz * ms;
  }
}

function historieneintrag(fahrt, uebersprungen) {
  const { a, w, s } = fahrt.pos;
  const abschnitt = fahrt.abschnitte[a];
  const schritt = schrittAn(fahrt, fahrt.pos);
  return {
    a, w, s,
    imBlock: abschnitt.typ === 'block',
    name: schritt.name,
    zweck: schritt.zweck,
    frei: schritt.typ === 'frei',
    ga: schritt.ga === true,
    dauerMs: fahrt.imSchrittMs,
    vonWatt: wattBei(fahrt, schritt, 0),
    bisWatt: wattBei(fahrt, schritt, fahrt.imSchrittMs),
    offset: schritt.sprint ? fahrt.sprintOffset : fahrt.offset,
    uebersprungen,
    ...fahrt.summen,
  };
}

function schliesseSchrittAb(fahrt, uebersprungen, jetzt) {
  if (fahrt.imSchrittMs > 0 || uebersprungen) fahrt.historie.push(historieneintrag(fahrt, uebersprungen));
  const danach = naechstePos(fahrt, fahrt.pos);
  fahrt.imSchrittMs = 0;
  fahrt.summen = leereSummen();
  if (danach) fahrt.pos = danach;
  else Object.assign(fahrt, { status: 'fertig', ende: 'komplett', beendet: jetzt });
}

function schreiteFort(fahrt, deltaMs, jetzt) {
  const zaehlt = deltaMs <= DATEN_ALT_MS;
  let offen = deltaMs;
  while (offen > 0 && fahrt.status === 'laeuft') {
    const schritt = aktuellerSchritt(fahrt);
    const teil = Math.min(offen, schritt.dauer * 1000 - fahrt.imSchrittMs);
    if (zaehlt) zaehleMessung(fahrt, teil, jetzt);
    fahrt.summen.sollMs += (zielwatt(fahrt) ?? 0) * teil;
    fahrt.imSchrittMs += teil;
    offen -= teil;
    if (fahrt.imSchrittMs >= schritt.dauer * 1000) schliesseSchrittAb(fahrt, false, jetzt);
  }
}

function stehtZuLange(fahrt, jetzt) {
  if (fahrt.stehtSeit === null || jetzt < fahrt.schonfristBis) return false;
  return jetzt - fahrt.messung.zeit <= DATEN_ALT_MS && jetzt - fahrt.stehtSeit >= STILLSTAND_MS;
}

/** Zeit weiterführen. Darf beliebig unregelmäßig kommen, zählt immer die echte Uhrzeit. */
export function tickeFahrt(fahrt, jetzt) {
  const vorher = fahrt.letzterTick ?? jetzt;
  fahrt.letzterTick = jetzt;
  if (fahrt.status !== 'laeuft') return;
  const deltaMs = Math.max(0, Math.round(jetzt - vorher));
  if (deltaMs > MAX_SPRUNG_MS) {
    pausiereFahrt(fahrt, 'unterbrochen');
    return;
  }
  schreiteFort(fahrt, deltaMs, jetzt);
  if (fahrt.status === 'laeuft' && stehtZuLange(fahrt, jetzt)) pausiereFahrt(fahrt, 'auto');
}

/** Messwert der Rolle übernehmen: { watt, kadenz }, fehlende Werte sind null. */
export function nimmMesswert(fahrt, { watt = null, kadenz = null }, jetzt) {
  if (watt === null && kadenz === null) return;
  const luecke = fahrt.messung === null || jetzt - fahrt.messung.zeit > DATEN_ALT_MS;
  fahrt.messung = { watt, kadenz, zeit: jetzt };
  const tritt = (kadenz ?? 0) > 0 || (watt ?? 0) >= TRITT_WATT;
  if (!tritt) {
    if (luecke || fahrt.stehtSeit === null) fahrt.stehtSeit = jetzt;
    return;
  }
  fahrt.stehtSeit = null;
  if (fahrt.status === 'pausiert' && fahrt.pauseGrund !== 'hand') setzeFahrtFort(fahrt, jetzt);
}

export function ueberspringeSchritt(fahrt, jetzt) {
  if (fahrt.status !== 'laeuft' && fahrt.status !== 'pausiert') return;
  schliesseSchrittAb(fahrt, true, jetzt);
}

export function beendeFahrt(fahrt, jetzt) {
  if (fahrt.status === 'fertig') return;
  if (fahrt.imSchrittMs > 0) fahrt.historie.push(historieneintrag(fahrt, true));
  Object.assign(fahrt, { status: 'fertig', ende: 'abgebrochen', beendet: jetzt, imSchrittMs: 0, summen: leereSummen() });
}

// ---------- Eingriffe während der Fahrt ----------

export function aendereOffset(fahrt, delta) {
  fahrt.offset = begrenze(fahrt.offset + delta, -OFFSET_MAX, OFFSET_MAX);
}

export function aendereSprintOffset(fahrt, delta) {
  fahrt.sprintOffset = begrenze(fahrt.sprintOffset + delta, -SPRINT_OFFSET_MAX, SPRINT_OFFSET_MAX);
}

export function hatSprints(fahrt) {
  return fahrt.abschnitte.some((a) => (a.schritte ?? [a]).some((s) => s.sprint));
}

/** Im Sprint und in der Pause davor gelten die Wattknöpfe dem Sprint, sonst der normalen Belastung. */
export function istSprintPhase(fahrt) {
  let pos = fahrt.status === 'fertig' ? null : fahrt.pos;
  while (pos && schrittAn(fahrt, pos).zweck === 'pause') pos = naechstePos(fahrt, pos);
  return pos !== null && schrittAn(fahrt, pos).sprint === true;
}

/** Worauf der Offset als Nächstes wirkt: 'jetzt', 'spaeter' (Einrollen, Pause) oder null, wenn keine Wattvorgabe mehr kommt. */
export function offsetWirkt(fahrt) {
  let pos = fahrt.status === 'fertig' ? null : fahrt.pos;
  const wirkt = (schritt) => schritt.zweck === 'belastung' && schritt.typ !== 'frei';
  if (pos && wirkt(schrittAn(fahrt, pos))) return 'jetzt';
  while (pos && !wirkt(schrittAn(fahrt, pos))) pos = naechstePos(fahrt, pos);
  return pos ? 'spaeter' : null;
}

// ---------- Umstieg auf GA und Dauer ----------

function* offeneSchritte(fahrt) {
  let pos = fahrt.status === 'fertig' ? null : fahrt.pos;
  while (pos) {
    yield schrittAn(fahrt, pos);
    pos = naechstePos(fahrt, pos);
  }
}

const istIntensiv = (s) => s.zweck === 'belastung' && (s.typ === 'frei' || Math.max(s.pct ?? 0, s.vonPct ?? 0, s.bisPct ?? 0) > INTENSIV_AB_PCT);

/** Was ein Umstieg jetzt ergäbe: { dauer in s, watt }. null, wenn nichts Intensives mehr kommt oder die Fahrt nicht läuft. */
export function gaVorschau(fahrt) {
  if (fahrt.status !== 'laeuft' && fahrt.status !== 'pausiert') return null;
  const offen = [...offeneSchritte(fahrt)];
  if (!offen.some(istIntensiv)) return null;
  const geplant = offen.filter((s) => s.zweck !== 'ausrollen').reduce((summe, s) => summe + s.dauer, 0);
  const dauer = Math.max(GA_MIN_S, Math.ceil(geplant - fahrt.imSchrittMs / 1000));
  return { dauer, watt: Math.round((fahrt.ftp * GA_PCT) / 100) };
}

/** Ersetzt alles Offene durch GA in der verbleibenden Zeit, das geplante Ausrollen bleibt. Gefahrenes bleibt gewertet. */
export function steigeAufGaUm(fahrt, jetzt) {
  const vorschau = gaVorschau(fahrt);
  if (!vorschau) return false;
  const nachMs = gefahreneMs(fahrt);
  if (fahrt.imSchrittMs > 0) fahrt.historie.push(historieneintrag(fahrt, true));
  const { a } = fahrt.pos;
  const ausrollen = fahrt.abschnitte.slice(a + 1).filter((x) => x.zweck === 'ausrollen');
  const ga = { typ: 'konstant', name: 'GA', zweck: 'belastung', dauer: vorschau.dauer, pct: GA_PCT, ga: true };
  fahrt.abschnitte.splice(a + 1, Infinity, ga, ...(ausrollen.length > 0 ? ausrollen : [{ ...ERSATZAUSROLLEN }]));
  Object.assign(fahrt, { pos: { a: a + 1, w: 0, s: 0 }, imSchrittMs: 0, summen: leereSummen(), umstieg: { nachMs, offset: fahrt.offset }, offset: 0 });
  setzeFahrtFort(fahrt, jetzt);
  return true;
}

/** Abschnitt, dessen Dauer die Knöpfe gerade verstellen: 'ga', 'ausrollen' oder null. */
export function dauerArt(fahrt) {
  const schritt = aktuellerSchritt(fahrt);
  if (!schritt) return null;
  if (schritt.ga) return 'ga';
  return schritt.zweck === 'ausrollen' ? 'ausrollen' : null;
}

/** Ausrollen wird nie kürzer als geplant, GA behält mindestens eine Restminute. */
export function kannDauer(fahrt, richtung) {
  const art = dauerArt(fahrt);
  if (art === null) return false;
  const schritt = aktuellerSchritt(fahrt);
  const neu = schritt.dauer + richtung * DAUER_STUFE_MIN * 60;
  const gefahren = fahrt.imSchrittMs / 1000;
  if (art === 'ga') return neu <= GA_MAX_S && neu >= gefahren + GA_REST_MIN_S;
  const geplant = schritt.grundDauer ?? schritt.dauer;
  return neu >= geplant && neu <= geplant + AUSROLLEN_PLUS_MAX_S && neu > gefahren;
}

/** Eine Rampe läuft wie geplant zu Ende, die Zusatzzeit hält ihren letzten Wert. So springen die Watt nicht. */
export function aendereDauer(fahrt, richtung) {
  if (!kannDauer(fahrt, richtung)) return false;
  const schritt = aktuellerSchritt(fahrt);
  schritt.grundDauer ??= schritt.dauer;
  schritt.dauer += richtung * DAUER_STUFE_MIN * 60;
  return true;
}

export function zusatzMinuten(fahrt) {
  const schritt = aktuellerSchritt(fahrt);
  return schritt ? Math.round((schritt.dauer - (schritt.grundDauer ?? schritt.dauer)) / 60) : 0;
}

export function aendereWiderstand(fahrt, delta) {
  fahrt.widerstand = begrenze(fahrt.widerstand + delta, 0, 100);
}

/** Nur Blöcke mit Belastung sind verstellbar. Opener im Einrollen bleiben, wie sie geplant sind. */
const istSatzBlock = (a) => a.typ === 'block' && a.schritte.some((s) => s.zweck === 'belastung');

/** Gruppen in Reihenfolge des Trainings, für die Regler vor dem Start. */
export function gruppen(fahrt) {
  return [...new Set(fahrt.abschnitte.filter(istSatzBlock).map((a) => a.gruppe))];
}

const istBegonnen = (fahrt, index) => fahrt.status !== 'bereit' && index <= fahrt.pos.a;

/** Block, auf den die Knöpfe wirken: der laufende, sonst der nächste. Vor dem Start der erste der Gruppe. */
export function zielBlock(fahrt, gruppe = null) {
  if (fahrt.status === 'fertig') return -1;
  return fahrt.abschnitte.findIndex((a, i) => i >= fahrt.pos.a && istSatzBlock(a) && (gruppe === null || a.gruppe === gruppe));
}

export function kannWiederholung(fahrt, delta, gruppe = null) {
  const index = zielBlock(fahrt, gruppe);
  if (index < 0) return false;
  const mindestens = istBegonnen(fahrt, index) ? fahrt.pos.w + 1 : 1;
  const neu = fahrt.abschnitte[index].wiederholungen + delta;
  return neu >= mindestens && neu <= WDH_MAX;
}

export function aendereWiederholung(fahrt, delta, gruppe = null) {
  if (!kannWiederholung(fahrt, delta, gruppe)) return false;
  const index = zielBlock(fahrt, gruppe);
  const name = fahrt.abschnitte[index].gruppe;
  fahrt.abschnitte.forEach((a, i) => {
    if (i >= index && a.typ === 'block' && a.gruppe === name) a.wiederholungen = begrenze(a.wiederholungen + delta, 1, WDH_MAX);
  });
  return true;
}

function bloeckeDerGruppe(fahrt, gruppe) {
  return fahrt.abschnitte.flatMap((a, i) => (a.typ === 'block' && a.gruppe === gruppe ? [i] : []));
}

/** Index der ersten Pause unmittelbar vor dem Block, sonst der Block selbst. */
function pausenbeginnVor(fahrt, index) {
  let von = index;
  while (von > 0 && fahrt.abschnitte[von - 1].typ !== 'block' && fahrt.abschnitte[von - 1].zweck === 'pause') von -= 1;
  return von;
}

function pauseFuerZusatzblock(fahrt, index) {
  const vorhanden = fahrt.abschnitte.slice(pausenbeginnVor(fahrt, index), index);
  if (vorhanden.length > 0) return kopiere(vorhanden);
  const block = fahrt.abschnitte[index];
  const letzter = block.schritte[block.schritte.length - 1];
  if (block.letztePauseWeglassen && letzter.zweck === 'pause') return [{ ...kopiere(letzter), name: 'Blockpause' }];
  return [kopiere(ERSATZPAUSE)];
}

function naechsterName(name) {
  return /\d+$/.test(name) ? name.replace(/\d+$/, (zahl) => String(Number(zahl) + 1)) : `${name} 2`;
}

export function kannBlock(fahrt, delta, gruppe = null) {
  const index = zielBlock(fahrt, gruppe);
  if (index < 0) return false;
  const alle = bloeckeDerGruppe(fahrt, fahrt.abschnitte[index].gruppe);
  if (delta > 0) return alle.length < BLOECKE_MAX;
  return alle.length > 1 && !istBegonnen(fahrt, alle[alle.length - 1]);
}

export function aendereBlock(fahrt, delta, gruppe = null) {
  if (!kannBlock(fahrt, delta, gruppe)) return false;
  const alle = bloeckeDerGruppe(fahrt, fahrt.abschnitte[zielBlock(fahrt, gruppe)].gruppe);
  const letzter = alle[alle.length - 1];
  if (delta > 0) {
    const block = { ...kopiere(fahrt.abschnitte[letzter]), wdhPlan: null };
    block.name = naechsterName(block.name);
    fahrt.abschnitte.splice(letzter + 1, 0, ...pauseFuerZusatzblock(fahrt, letzter), block);
    return true;
  }
  // Eine bereits laufende Pause bleibt stehen, sie geht danach in den nächsten Abschnitt über.
  const fruehestens = fahrt.status === 'bereit' ? 0 : fahrt.pos.a + 1;
  const von = Math.max(fruehestens, pausenbeginnVor(fahrt, letzter));
  fahrt.abschnitte.splice(von, letzter - von + 1);
  return true;
}

// ---------- Sichten für die Oberfläche ----------

function istErsteBelastung(abschnitt, s) {
  return abschnitt.typ !== 'block' || abschnitt.schritte.findIndex((x) => x.zweck === 'belastung') === s;
}

function hinweisStufe(art, sekunden) {
  if (sekunden <= 3) return sekunden;
  if (art === 'satz' && sekunden <= 5) return 5;
  return art === 'satz' && sekunden <= 10 ? 10 : null;
}

/** Ankündigung vor Belastung: vor einem Satz ab 10 s, vor jeder Wiederholung und jeder Stufe nach einer Pause nur 3-2-1. */
export function hinweis(fahrt) {
  if (fahrt.status !== 'laeuft') return null;
  const pos = naechstePos(fahrt, fahrt.pos);
  if (!pos) return null;
  const abschnitt = fahrt.abschnitte[pos.a];
  if (schrittAn(fahrt, pos).zweck !== 'belastung') return null;
  const erste = istErsteBelastung(abschnitt, pos.s);
  if (!erste && aktuellerSchritt(fahrt).zweck !== 'pause') return null;
  const art = abschnitt.typ === 'block' && (pos.w > 0 || !erste) ? 'wiederholung' : 'satz';
  const sekunden = restSekunden(fahrt);
  const stufe = hinweisStufe(art, sekunden);
  return stufe === null ? null : { art, stufe, sekunden };
}

export function restSekunden(fahrt) {
  const schritt = aktuellerSchritt(fahrt);
  return schritt ? Math.ceil((schritt.dauer * 1000 - fahrt.imSchrittMs) / 1000) : 0;
}

export function naechsterSchritt(fahrt) {
  if (fahrt.status === 'fertig') return null;
  const pos = naechstePos(fahrt, fahrt.pos);
  if (!pos) return null;
  const schritt = schrittAn(fahrt, pos);
  const abschnitt = fahrt.abschnitte[pos.a];
  const neuerBlock = abschnitt.typ === 'block' && pos.a !== fahrt.pos.a;
  return {
    schritt,
    vonWatt: wattBei(fahrt, schritt, 0),
    bisWatt: wattBei(fahrt, schritt, schritt.dauer * 1000),
    blockName: neuerBlock ? abschnitt.name : null,
  };
}

/** Wiederholung x/y und Block x/y. laeuft ist false, solange der gemeinte Block erst noch kommt. */
export function blockStand(fahrt) {
  const index = zielBlock(fahrt);
  if (index < 0) return null;
  const block = fahrt.abschnitte[index];
  const alle = bloeckeDerGruppe(fahrt, block.gruppe);
  const laeuft = istBegonnen(fahrt, index);
  return {
    laeuft,
    wiederholung: laeuft ? fahrt.pos.w + 1 : 0,
    wiederholungen: block.wiederholungen,
    block: alle.indexOf(index) + 1,
    bloecke: alle.length,
  };
}

/** Alle Teilstücke für das Profil: Gefahrenes mit echter Dauer, Laufendes und Offenes wie geplant. */
export function zeitleiste(fahrt) {
  const stuecke = [];
  let startMs = 0;
  const dazu = (stueck) => {
    stuecke.push({ startMs, ...stueck });
    startMs += stueck.dauerMs;
  };
  for (const h of fahrt.historie) {
    dazu({ dauerMs: h.dauerMs, vonWatt: h.vonWatt, bisWatt: h.bisWatt, zweck: h.zweck, frei: h.frei, zustand: 'gefahren', a: h.a });
  }
  let pos = fahrt.status === 'fertig' ? null : fahrt.pos;
  while (pos) {
    const schritt = schrittAn(fahrt, pos);
    const dauerMs = schritt.dauer * 1000;
    const rampeMs = schritt.typ === 'rampe' ? Math.min(dauerMs, (schritt.grundDauer ?? schritt.dauer) * 1000) : dauerMs;
    const rest = { zweck: schritt.zweck, frei: schritt.typ === 'frei', zustand: pos === fahrt.pos ? 'laufend' : 'offen', a: pos.a };
    const bisWatt = wattBei(fahrt, schritt, dauerMs);
    dazu({ dauerMs: rampeMs, vonWatt: wattBei(fahrt, schritt, 0), bisWatt, ...rest });
    if (dauerMs > rampeMs) dazu({ dauerMs: dauerMs - rampeMs, vonWatt: bisWatt, bisWatt, ...rest });
    pos = naechstePos(fahrt, pos);
  }
  return stuecke;
}

export function gefahreneMs(fahrt) {
  return fahrt.historie.reduce((summe, h) => summe + h.dauerMs, 0) + fahrt.imSchrittMs;
}

export function gesamtMs(fahrt) {
  return zeitleiste(fahrt).reduce((summe, stueck) => summe + stueck.dauerMs, 0);
}

// ---------- Zusammenfassung ----------

const mittel = (summe, menge) => (menge > 0 ? Math.round(summe / menge) : null);

function fasseZusammen(eintraege) {
  const summe = (feld) => eintraege.reduce((s, e) => s + e[feld], 0);
  return {
    dauerMs: summe('dauerMs'),
    schnittWatt: mittel(summe('wattMs'), summe('messMs')),
    sollWatt: eintraege.some((e) => e.frei) ? null : mittel(summe('sollMs'), summe('dauerMs')),
    schnittKadenz: mittel(summe('kadenzMs'), summe('kadenzMessMs')),
  };
}

function fasseWiederholungenZusammen(belastungen, block) {
  const nummern = [...new Set(belastungen.map((e) => e.w))];
  const erwartet = block.schritte.filter((s) => s.zweck === 'belastung').length;
  return nummern.map((w) => {
    const teile = belastungen.filter((e) => e.w === w);
    const vollstaendig = teile.length === erwartet && teile.every((e) => !e.uebersprungen);
    return { nr: w + 1, vollstaendig, ...fasseZusammen(teile) };
  });
}

function fasseSatzZusammen(fahrt, a) {
  const abschnitt = fahrt.abschnitte[a];
  const belastungen = fahrt.historie.filter((e) => e.a === a && e.zweck === 'belastung');
  const satz = { name: abschnitt.name, block: abschnitt.typ === 'block', offset: belastungen[belastungen.length - 1].offset, ...fasseZusammen(belastungen) };
  if (!satz.block) return { ...satz, vollstaendig: belastungen.every((e) => !e.uebersprungen) };
  const wiederholungen = fasseWiederholungenZusammen(belastungen, abschnitt);
  return { ...satz, wiederholungen, gefahren: wiederholungen.filter((w) => w.vollstaendig).length, geplant: abschnitt.wdhPlan };
}

/** Durchschnitt des laufenden Schritts, solange es Messwerte gibt. */
export function schnittImSchritt(fahrt) {
  return mittel(fahrt.summen.wattMs, fahrt.summen.messMs);
}

export function zusammenfassung(fahrt) {
  const belastungen = fahrt.historie.filter((e) => e.zweck === 'belastung');
  const intervalle = belastungen.filter((e) => !e.ga); // GA nach einem Umstieg würde den Intervallschnitt verwässern
  const indizes = [...new Set(belastungen.map((e) => e.a))];
  return {
    trainingId: fahrt.training.id,
    name: fahrt.training.name,
    kategorie: fahrt.training.kategorie,
    begonnen: fahrt.begonnen,
    beendet: fahrt.beendet,
    ende: fahrt.ende,
    ftp: fahrt.ftp,
    offset: fahrt.umstieg ? fahrt.umstieg.offset : fahrt.offset,
    umstieg: fahrt.umstieg ? { nachMs: fahrt.umstieg.nachMs, gaOffset: fahrt.offset } : null,
    sprintOffset: hatSprints(fahrt) ? fahrt.sprintOffset : null,
    dauerMs: gefahreneMs(fahrt),
    belastung: fasseZusammen(intervalle.length > 0 ? intervalle : belastungen),
    saetze: indizes.map((a) => fasseSatzZusammen(fahrt, a)),
  };
}
