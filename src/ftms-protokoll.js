// Kodierung nach Bluetooth FTMS 1.0 und Cycling Power Service, dazu das ältere Wahoo-Merkmal.
// Nur Bytes, keine Verbindung.

export const UUID = {
  ftms: '00001826-0000-1000-8000-00805f9b34fb',
  indoorBikeData: '00002ad2-0000-1000-8000-00805f9b34fb',
  widerstandsbereich: '00002ad6-0000-1000-8000-00805f9b34fb',
  wattbereich: '00002ad8-0000-1000-8000-00805f9b34fb',
  steuerpunkt: '00002ad9-0000-1000-8000-00805f9b34fb',
  status: '00002ada-0000-1000-8000-00805f9b34fb',
  leistung: '00001818-0000-1000-8000-00805f9b34fb',
  leistungsmessung: '00002a63-0000-1000-8000-00805f9b34fb',
  wahooSteuerung: 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b',
};

export const OP = { KONTROLLE: 0x00, WIDERSTAND: 0x04, ZIELWATT: 0x05, START: 0x07, STOPP: 0x08, ANTWORT: 0x80 };
export const ERGEBNIS = { OK: 0x01, NICHT_UNTERSTUETZT: 0x02, UNGUELTIG: 0x03, FEHLGESCHLAGEN: 0x04, NICHT_ERLAUBT: 0x05 };
export const STATUS = { ZURUECKGESETZT: 0x01, GESTOPPT: 0x02, NOTAUS: 0x03, KONTROLLE_VERLOREN: 0xff };

const WAHOO_WIDERSTAND_MAX = 16383;
const KURBELZEIT_TAKT = 1024;

const klemme = (wert, min, max) => Math.min(max, Math.max(min, Math.round(wert)));

function mitInt16(opcode, wert) {
  const sicht = new DataView(new ArrayBuffer(3));
  sicht.setUint8(0, opcode);
  sicht.setInt16(1, wert, true);
  return new Uint8Array(sicht.buffer);
}

export const kodiereKontrolle = () => Uint8Array.of(OP.KONTROLLE);
export const kodiereStart = () => Uint8Array.of(OP.START);
export const kodiereStopp = () => Uint8Array.of(OP.STOPP, 0x01);
export const kodiereZielwatt = (watt) => mitInt16(OP.ZIELWATT, klemme(watt, 0, 4000));

/** Rohwert in 0,1er-Schritten. Die Spezifikation nennt ein Byte, viele Rollen erwarten sint16. */
export function kodiereWiderstand(roh, einByte) {
  return einByte ? Uint8Array.of(OP.WIDERSTAND, klemme(roh, 0, 255)) : mitInt16(OP.WIDERSTAND, klemme(roh, -32768, 32767));
}

export function dekodiereBereich(sicht) {
  if (sicht.byteLength < 6) return null;
  return { min: sicht.getInt16(0, true), max: sicht.getInt16(2, true), stufe: sicht.getUint16(4, true) };
}

export function dekodiereAntwort(sicht) {
  if (sicht.byteLength < 3 || sicht.getUint8(0) !== OP.ANTWORT) return null;
  return { opcode: sicht.getUint8(1), ergebnis: sicht.getUint8(2) };
}

// Felder von Indoor Bike Data in fester Reihenfolge: [Flag-Bit, Länge in Byte].
const FELDER = [
  [1, 2, 'schnittTempo'], [2, 2, 'kadenz'], [3, 2, 'schnittKadenz'], [4, 3, 'strecke'], [5, 2, 'widerstand'],
  [6, 2, 'watt'], [7, 2, 'schnittWatt'],
];

/** Watt und Trittfrequenz aus 0x2AD2. Fehlende Werte sind null. Bit 0 ist umgekehrt: 0 = Tempo vorhanden. */
export function dekodiereIndoorBikeData(sicht) {
  const werte = { watt: null, kadenz: null };
  if (sicht.byteLength < 2) return werte;
  const flags = sicht.getUint16(0, true);
  let ort = (flags & 1) === 0 ? 4 : 2;
  for (const [bit, laenge, name] of FELDER) {
    if ((flags >> bit) & 1) {
      if (ort + laenge > sicht.byteLength) return werte;
      if (name === 'kadenz') werte.kadenz = sicht.getUint16(ort, true) / 2;
      if (name === 'watt') werte.watt = sicht.getInt16(ort, true);
      ort += laenge;
    }
  }
  return werte;
}

/** Cycling Power Measurement 0x2A63: Watt plus Kurbelzähler, falls vorhanden. */
export function dekodiereLeistungsmessung(sicht) {
  if (sicht.byteLength < 4) return { watt: null, kurbel: null };
  const flags = sicht.getUint16(0, true);
  const watt = sicht.getInt16(2, true);
  let ort = 4;
  if (flags & 0x01) ort += 1;
  if (flags & 0x04) ort += 2;
  if (flags & 0x10) ort += 6;
  if (!(flags & 0x20) || ort + 4 > sicht.byteLength) return { watt, kurbel: null };
  return { watt, kurbel: { umdrehungen: sicht.getUint16(ort, true), zeit: sicht.getUint16(ort + 2, true) } };
}

/** Trittfrequenz aus zwei Kurbelständen mit Überlauf bei 65536. null, wenn sich nichts bewegt hat. */
export function kadenzAusKurbel(vorher, jetzt) {
  if (!vorher || !jetzt) return null;
  const umdrehungen = (jetzt.umdrehungen - vorher.umdrehungen) & 0xffff;
  const takte = (jetzt.zeit - vorher.zeit) & 0xffff;
  if (umdrehungen === 0 || takte === 0) return null;
  return Math.round((umdrehungen * 60 * KURBELZEIT_TAKT) / takte);
}

// Wahoo-Merkmal A026E005: Opcodes und Freischaltung wie in Flux und anderen offenen Projekten belegt.
export const kodiereWahooFreischaltung = () => Uint8Array.of(0x20, 0xee, 0xfc);
export const kodiereWahooZielwatt = (watt) => mitInt16(0x42, klemme(watt, 0, 4000));

/** Widerstand 0 bis 100 %. Das Merkmal zählt rückwärts: 16383 ist frei, 0 ist voll gebremst. */
export function kodiereWahooWiderstand(prozent) {
  return mitInt16(0x40, klemme((1 - prozent / 100) * WAHOO_WIDERSTAND_MAX, 0, WAHOO_WIDERSTAND_MAX));
}
