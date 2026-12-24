// Prüfung von plan.json nach docs/datenformat.md. Läuft unverändert in Browser und Node.

export const ARTEN = ['rolle', 'draussen', 'kraft', 'lauf', 'off'];
export const KATEGORIEN = ['GA1', 'SST', 'VO2max', 'Over-Under', 'K3', 'SIT', 'Priming', 'Test'];
export const QUELLEN = ['coach', 'bibliothek'];
export const ZWECKE = ['einrollen', 'belastung', 'pause', 'ausrollen'];

const PCT_MIN = 20;
const PCT_MAX = 250;
const DAUER_MIN = 5;
const DAUER_MAX = 21600;
const WDH_MAX = 40;
const FTP_MIN = 50;
const FTP_MAX = 600;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const ZEITSTEMPEL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

const FELDER = {
  plan: ['version', 'stand', 'ftp', 'tage', 'trainings'],
  ftp: ['watt', 'seit'],
  tag: ['datum', 'art', 'titel', 'hinweis', 'trainingId', 'vorlaeufig'],
  training: ['id', 'name', 'kategorie', 'quelle', 'beschreibung', 'abschnitte', 'hfBand'],
  rampe: ['typ', 'name', 'zweck', 'dauer', 'vonPct', 'bisPct', 'kadenz', 'hinweis'],
  konstant: ['typ', 'name', 'zweck', 'dauer', 'pct', 'kadenz', 'hinweis', 'sprint'],
  frei: ['typ', 'name', 'zweck', 'dauer', 'kadenz', 'hinweis'],
  block: ['typ', 'name', 'gruppe', 'wiederholungen', 'schritte', 'letztePauseWeglassen', 'kadenz', 'hinweis'],
};

const istObjekt = (w) => w !== null && typeof w === 'object' && !Array.isArray(w);
const istText = (w) => typeof w === 'string' && w.trim() !== '';
const istGanz = (w, min, max) => Number.isInteger(w) && w >= min && w <= max;
const fehlt = (w) => w === undefined || w === null;

export function istDatum(text) {
  if (typeof text !== 'string' || !DATUM.test(text)) return false;
  const [jahr, monat, tag] = text.split('-').map(Number);
  const d = new Date(Date.UTC(jahr, monat - 1, tag));
  return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat - 1 && d.getUTCDate() === tag;
}

/** Folgetag als JJJJ-MM-TT, unabhängig von Zeitzone und Sommerzeit. */
export function plusTage(datum, tage) {
  const [jahr, monat, tag] = datum.split('-').map(Number);
  return new Date(Date.UTC(jahr, monat - 1, tag + tage)).toISOString().slice(0, 10);
}

function meldeUnbekannt(objekt, art, pfad, bericht) {
  for (const feld of Object.keys(objekt)) {
    if (!FELDER[art].includes(feld)) bericht.warnungen.push(`${pfad}.${feld}: unbekanntes Feld, wird ignoriert`);
  }
}

function pruefePct(wert, pfad, fehler) {
  if (typeof wert !== 'number' || !Number.isFinite(wert) || wert < PCT_MIN || wert > PCT_MAX) {
    fehler.push(`${pfad}: muss eine Zahl von ${PCT_MIN} bis ${PCT_MAX} sein (Prozent der FTP)`);
  } else if (Math.abs(wert * 10 - Math.round(wert * 10)) > 1e-6) {
    fehler.push(`${pfad}: höchstens eine Nachkommastelle erlaubt`);
  }
}

function pruefeZusatz(objekt, pfad, fehler) {
  if (!fehlt(objekt.kadenz)) {
    const k = objekt.kadenz;
    const gueltig = Array.isArray(k) && k.length === 2 && k.every((w) => istGanz(w, 20, 200)) && k[0] <= k[1];
    if (!gueltig) fehler.push(`${pfad}.kadenz: muss [von, bis] in U/min sein`);
  }
  if (!fehlt(objekt.hinweis) && typeof objekt.hinweis !== 'string') fehler.push(`${pfad}.hinweis: muss Text sein`);
}

function pruefeSchritt(schritt, pfad, bericht) {
  const { fehler } = bericht;
  meldeUnbekannt(schritt, schritt.typ, pfad, bericht);
  if (!istText(schritt.name)) fehler.push(`${pfad}.name: fehlt`);
  if (!ZWECKE.includes(schritt.zweck)) fehler.push(`${pfad}.zweck: muss ${ZWECKE.join(' | ')} sein`);
  if (!istGanz(schritt.dauer, DAUER_MIN, DAUER_MAX)) {
    fehler.push(`${pfad}.dauer: muss eine ganze Zahl von ${DAUER_MIN} bis ${DAUER_MAX} Sekunden sein`);
  }
  if (schritt.typ === 'konstant') {
    pruefePct(schritt.pct, `${pfad}.pct`, fehler);
    if (!fehlt(schritt.sprint) && typeof schritt.sprint !== 'boolean') fehler.push(`${pfad}.sprint: muss true oder false sein`);
    if (schritt.sprint && schritt.zweck !== 'belastung') fehler.push(`${pfad}.sprint: nur bei zweck belastung erlaubt`);
  }
  if (schritt.typ === 'rampe') {
    pruefePct(schritt.vonPct, `${pfad}.vonPct`, fehler);
    pruefePct(schritt.bisPct, `${pfad}.bisPct`, fehler);
  }
  if (schritt.typ === 'frei' && schritt.zweck !== 'belastung') fehler.push(`${pfad}.zweck: muss bei "frei" belastung sein`);
  pruefeZusatz(schritt, pfad, fehler);
}

function pruefeBlock(block, pfad, bericht) {
  const { fehler } = bericht;
  meldeUnbekannt(block, 'block', pfad, bericht);
  if (!istText(block.name)) fehler.push(`${pfad}.name: fehlt`);
  if (!istText(block.gruppe)) fehler.push(`${pfad}.gruppe: fehlt`);
  if (!istGanz(block.wiederholungen, 1, WDH_MAX)) fehler.push(`${pfad}.wiederholungen: muss 1 bis ${WDH_MAX} sein`);
  if (!fehlt(block.letztePauseWeglassen) && typeof block.letztePauseWeglassen !== 'boolean') {
    fehler.push(`${pfad}.letztePauseWeglassen: muss true oder false sein`);
  }
  pruefeZusatz(block, pfad, fehler);
  if (!Array.isArray(block.schritte) || block.schritte.length === 0) {
    fehler.push(`${pfad}.schritte: muss eine nicht leere Liste sein`);
    return;
  }
  block.schritte.forEach((schritt, i) => {
    const ort = `${pfad}.schritte[${i}]`;
    if (!istObjekt(schritt) || schritt.typ !== 'konstant') fehler.push(`${ort}.typ: im Block ist nur "konstant" erlaubt`);
    else pruefeSchritt(schritt, ort, bericht);
  });
}

function pruefeAbschnitt(abschnitt, pfad, bericht) {
  if (!istObjekt(abschnitt)) bericht.fehler.push(`${pfad}: muss ein Objekt sein`);
  else if (abschnitt.typ === 'block') pruefeBlock(abschnitt, pfad, bericht);
  else if (['rampe', 'konstant', 'frei'].includes(abschnitt.typ)) pruefeSchritt(abschnitt, pfad, bericht);
  else bericht.fehler.push(`${pfad}.typ: muss rampe | konstant | block | frei sein`);
}

function pruefeTraining(training, pfad, bericht) {
  const { fehler } = bericht;
  if (!istObjekt(training)) {
    fehler.push(`${pfad}: muss ein Objekt sein`);
    return;
  }
  meldeUnbekannt(training, 'training', pfad, bericht);
  if (!istText(training.id)) fehler.push(`${pfad}.id: fehlt`);
  if (!istText(training.name)) fehler.push(`${pfad}.name: fehlt`);
  if (!KATEGORIEN.includes(training.kategorie)) fehler.push(`${pfad}.kategorie: muss ${KATEGORIEN.join(' | ')} sein`);
  if (!QUELLEN.includes(training.quelle)) fehler.push(`${pfad}.quelle: muss ${QUELLEN.join(' | ')} sein`);
  if (!fehlt(training.beschreibung) && typeof training.beschreibung !== 'string') fehler.push(`${pfad}.beschreibung: muss Text sein`);
  if (!fehlt(training.hfBand)) {
    const h = training.hfBand;
    const gueltig = Array.isArray(h) && h.length === 2 && h.every((w) => istGanz(w, 40, 230)) && h[0] <= h[1];
    if (!gueltig) fehler.push(`${pfad}.hfBand: muss [von, bis] sein`);
  }
  if (!Array.isArray(training.abschnitte) || training.abschnitte.length === 0) {
    fehler.push(`${pfad}.abschnitte: muss eine nicht leere Liste sein`);
    return;
  }
  training.abschnitte.forEach((a, i) => pruefeAbschnitt(a, `${pfad}.abschnitte[${i}]`, bericht));
}

function pruefeTag(tag, pfad, ids, bericht) {
  const { fehler } = bericht;
  if (!istObjekt(tag)) {
    fehler.push(`${pfad}: muss ein Objekt sein`);
    return;
  }
  meldeUnbekannt(tag, 'tag', pfad, bericht);
  if (!istDatum(tag.datum)) fehler.push(`${pfad}.datum: muss JJJJ-MM-TT sein`);
  if (!ARTEN.includes(tag.art)) fehler.push(`${pfad}.art: muss ${ARTEN.join(' | ')} sein`);
  if (!istText(tag.titel)) fehler.push(`${pfad}.titel: fehlt`);
  if (!fehlt(tag.hinweis) && typeof tag.hinweis !== 'string') fehler.push(`${pfad}.hinweis: muss Text sein`);
  if (!fehlt(tag.vorlaeufig) && typeof tag.vorlaeufig !== 'boolean') fehler.push(`${pfad}.vorlaeufig: muss true oder false sein`);
  const brauchtTraining = tag.art === 'rolle' || tag.art === 'draussen';
  if (brauchtTraining && !istText(tag.trainingId)) fehler.push(`${pfad}.trainingId: Pflicht bei art "${tag.art}"`);
  else if (brauchtTraining && !ids.has(tag.trainingId)) fehler.push(`${pfad}.trainingId: "${tag.trainingId}" gibt es in trainings nicht`);
  else if (!brauchtTraining && !fehlt(tag.trainingId)) fehler.push(`${pfad}.trainingId: muss bei art "${tag.art}" null sein`);
}

function pruefeTage(tage, ids, bericht) {
  if (!Array.isArray(tage)) {
    bericht.fehler.push('tage: muss eine Liste sein');
    return;
  }
  tage.forEach((tag, i) => pruefeTag(tag, `tage[${i}]`, ids, bericht));
  if (tage.length !== 8) bericht.fehler.push(`tage: muss heute plus die nächsten 7 Tage enthalten (8 Einträge, gefunden ${tage.length})`);
  const daten = tage.map((t) => t?.datum);
  if (!daten.every(istDatum)) return;
  for (let i = 1; i < daten.length; i += 1) {
    if (daten[i] !== plusTage(daten[i - 1], 1)) {
      bericht.fehler.push(`tage[${i}].datum: ${daten[i]} folgt nicht lückenlos auf ${daten[i - 1]}`);
    }
  }
}

function pruefeKopf(plan, bericht) {
  const { fehler } = bericht;
  if (plan.version !== 1) fehler.push('version: muss 1 sein');
  const standGueltig = typeof plan.stand === 'string' && ZEITSTEMPEL.test(plan.stand) && !Number.isNaN(Date.parse(plan.stand));
  if (!standGueltig) fehler.push('stand: muss ein ISO-Zeitstempel mit Zeitzone sein');
  if (!istObjekt(plan.ftp)) {
    fehler.push('ftp: fehlt');
    return;
  }
  meldeUnbekannt(plan.ftp, 'ftp', 'ftp', bericht);
  if (!istGanz(plan.ftp.watt, FTP_MIN, FTP_MAX)) fehler.push(`ftp.watt: muss eine ganze Zahl von ${FTP_MIN} bis ${FTP_MAX} sein`);
  if (!istDatum(plan.ftp.seit)) fehler.push('ftp.seit: muss JJJJ-MM-TT sein');
}

/** Liefert { fehler, warnungen }. Der Plan ist gültig, wenn fehler leer ist. */
export function pruefePlan(plan) {
  const bericht = { fehler: [], warnungen: [] };
  if (!istObjekt(plan)) {
    bericht.fehler.push('plan: muss ein JSON-Objekt sein');
    return bericht;
  }
  meldeUnbekannt(plan, 'plan', 'plan', bericht);
  pruefeKopf(plan, bericht);
  const ids = new Set();
  if (!Array.isArray(plan.trainings)) bericht.fehler.push('trainings: muss eine Liste sein');
  else {
    plan.trainings.forEach((training, i) => {
      pruefeTraining(training, `trainings[${i}]`, bericht);
      if (ids.has(training?.id)) bericht.fehler.push(`trainings[${i}].id: "${training.id}" kommt doppelt vor`);
      if (istText(training?.id)) ids.add(training.id);
    });
  }
  pruefeTage(plan.tage, ids, bericht);
  return bericht;
}

export function istFtpGueltig(watt) {
  return istGanz(watt, FTP_MIN, FTP_MAX);
}
