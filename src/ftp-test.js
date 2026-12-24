// FTP-Test über 20 min für die Fassung ohne Coach: Ablauf und Auswertung. Reine Rechnung, ohne DOM.
// Ablauf nach Allen und Coggan: 5 min hart, 10 min locker, 20 min gleichmäßig. Die 5 min vorweg nehmen einen Teil
// der kurzfristigen Kraftreserven aus dem Test, sonst käme die FTP zu hoch heraus.

export const FTP_TEST_ID = 'freunde-ftp-test';
export const FTP_ANTEIL = 0.95;
const TEST_S = 1200;
const MESSWERTE_MIN = 0.95;
const VIERTEL_MIN = 5;
const EINBRUCH = 0.92;
const RESERVE = 1.08;

const konstant = (name, zweck, dauer, pct) => ({ typ: 'konstant', name, zweck, dauer, pct });
const frei = (name, dauer, hinweis) => ({ typ: 'frei', name, zweck: 'belastung', dauer, hinweis });

export const FTP_TEST = {
  id: FTP_TEST_ID, name: 'FTP-Test 20 min', kategorie: 'Test', quelle: 'bibliothek',
  beschreibung: 'Ohne Wattvorgabe, danach rechnet die App deine FTP aus.',
  abschnitte: [
    { typ: 'rampe', name: 'Einrollen', zweck: 'einrollen', dauer: 600, vonPct: 45, bisPct: 70 },
    frei('5 min hart', 300, 'Widerstand passend einstellen'),
    konstant('Locker', 'pause', 600, 50),
    frei('20 min Test', TEST_S, 'So gleichmäßig wie möglich'),
    { typ: 'rampe', name: 'Ausrollen', zweck: 'ausrollen', dauer: 600, vonPct: 55, bisPct: 40 },
  ],
};

export const istFtpTest = (id) => id === FTP_TEST_ID;

function viertelSchnitte(minuten) {
  return [0, 1, 2, 3].map((i) => {
    const teil = minuten.slice(i * VIERTEL_MIN, (i + 1) * VIERTEL_MIN);
    const ms = teil.reduce((summe, m) => summe + m[1], 0);
    return ms > 0 ? Math.round(teil.reduce((summe, m) => summe + m[0], 0) / ms) : null;
  });
}

function einteilung(viertel) {
  const [erstes, , , letztes] = viertel;
  if (erstes === null || letztes === null) return 'unklar';
  if (letztes < erstes * EINBRUCH) return 'zu-schnell';
  return letztes > erstes * RESERVE ? 'zu-langsam' : 'gut';
}

/**
 * Wertet die 20 min aus. null, wenn die Fahrt kein FTP-Test war.
 * grund: null | abgebrochen | messwerte. Nur ohne Grund gibt es eine FTP.
 */
export function werteFtpTestAus(fahrt) {
  if (!istFtpTest(fahrt.training.id)) return null;
  const test = fahrt.historie.find((e) => e.frei && e.name === '20 min Test');
  if (!test || test.uebersprungen || test.dauerMs < TEST_S * 1000) return { ftp: null, grund: 'abgebrochen' };
  if (test.messMs < test.dauerMs * MESSWERTE_MIN) return { ftp: null, grund: 'messwerte' };
  const genau = test.wattMs / test.messMs;
  const viertel = viertelSchnitte(test.minuten ?? []);
  return { ftp: Math.round(genau * FTP_ANTEIL), schnitt: Math.round(genau), viertel, einteilung: einteilung(viertel), pausen: test.pausen ?? 0, grund: null };
}

/** Vorsichtige Startwerte in Watt je Kilogramm, bis der erste Test gefahren ist. */
export const NIVEAUS = [
  { text: 'Ich fahre selten', proKg: 1.6 },
  { text: 'Ich fahre regelmäßig', proKg: 2.2 },
  { text: 'Ich trainiere mehrmals pro Woche', proKg: 2.8 },
  { text: 'Ich fahre Rennen', proKg: 3.4 },
];
export const GEWICHT_KG = [35, 180];

export function schaetzeFtp(kg, proKg) {
  if (!Number.isFinite(kg) || kg < GEWICHT_KG[0] || kg > GEWICHT_KG[1]) return null;
  return Math.max(50, Math.round((kg * proKg) / 5) * 5);
}
