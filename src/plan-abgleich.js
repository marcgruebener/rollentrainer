// Holt den verschlüsselten Plan, entschlüsselt und prüft ihn. Bei jedem Fehler bleibt der letzte gute Stand.

import { entschluessele, FalscherCodeFehler } from './krypto.js';
import { pruefePlan } from './format.js';
import { geltendeFtp } from './plan-logik.js';

const DATEI = 'daten/plan.enc.json';
const FRIST_MS = 15000;

async function hole(abrufen) {
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), FRIST_MS);
  try {
    return await abrufen(`${DATEI}?t=${Date.now()}`, { cache: 'no-store', signal: abbruch.signal }).then(async (antwort) => ({
      status: antwort.status, text: antwort.ok ? await antwort.text() : '',
    }));
  } finally {
    clearTimeout(uhr);
  }
}

async function oeffne(text, code) {
  try {
    const plan = JSON.parse(await entschluessele(JSON.parse(text), code));
    return pruefePlan(plan).fehler.length === 0 ? { ergebnis: 'neu', plan } : { ergebnis: 'ungueltig' };
  } catch (fehler) {
    return { ergebnis: fehler instanceof FalscherCodeFehler ? 'code' : 'ungueltig' };
  }
}

/** ergebnis: neu | gleich | ohneCode | offline | fehlt | code | ungueltig */
export async function gleicheAb(speicher, abrufen = globalThis.fetch.bind(globalThis)) {
  const code = speicher.lies('code');
  if (!code) return { ergebnis: 'ohneCode' };
  let antwort;
  try {
    antwort = await hole(abrufen);
  } catch {
    return { ergebnis: 'offline' };
  }
  if (antwort.status === 404) return { ergebnis: 'fehlt' };
  if (antwort.text === '') return { ergebnis: 'offline' };
  if (speicher.lies('plan') && speicher.lies('planQuelle') === antwort.text) return { ergebnis: 'gleich' };
  const geoeffnet = await oeffne(antwort.text, code);
  if (geoeffnet.ergebnis === 'neu') {
    speicher.schreibe('plan', geoeffnet.plan);
    speicher.schreibe('planQuelle', antwort.text);
    if (geltendeFtp(geoeffnet.plan, speicher.lies('ftpHand')).quelle !== 'hand') speicher.loesche('ftpHand');
  }
  return geoeffnet;
}
