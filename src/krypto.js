// Verschlüsselung des Plans nach docs/datenformat.md. Nur WebCrypto, läuft in Browser und Node.

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LAENGE = 20;
export const DURCHLAEUFE = 310000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const BASE64_STUECK = 0x8000;

export class FalscherCodeFehler extends Error {
  constructor() {
    super('Der Code passt nicht zum veröffentlichten Plan.');
    this.name = 'FalscherCodeFehler';
  }
}

export function normalisiereCode(eingabe) {
  return String(eingabe ?? '').toUpperCase().replace(/[\s\u2010-\u2015-]/g, '');
}

export function istCodeGueltig(eingabe) {
  const code = normalisiereCode(eingabe);
  return code.length === CODE_LAENGE && [...code].every((zeichen) => CODE_ALPHABET.includes(zeichen));
}

export function zuBase64(bytes) {
  let binaer = '';
  for (let i = 0; i < bytes.length; i += BASE64_STUECK) {
    binaer += String.fromCharCode(...bytes.subarray(i, i + BASE64_STUECK));
  }
  return btoa(binaer);
}

export function vonBase64(text) {
  return Uint8Array.from(atob(text), (zeichen) => zeichen.charCodeAt(0));
}

async function leiteSchluesselAb(code, salt, zweck) {
  const roh = new TextEncoder().encode(normalisiereCode(code));
  const basis = await crypto.subtle.importKey('raw', roh, 'PBKDF2', false, ['deriveKey']);
  const verfahren = { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: DURCHLAEUFE };
  return crypto.subtle.deriveKey(verfahren, basis, { name: 'AES-GCM', length: 256 }, false, [zweck]);
}

function istUmschlag(u) {
  return u !== null && typeof u === 'object' && u.v === 1
    && ['salt', 'iv', 'daten'].every((feld) => typeof u[feld] === 'string');
}

/** Klartext und Code zu { v, salt, iv, daten }. Salt und IV sind bei jedem Aufruf neu. */
export async function verschluessele(klartext, code) {
  if (!istCodeGueltig(code)) throw new Error('Der Code hat nicht das vereinbarte Format.');
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const schluessel = await leiteSchluesselAb(code, salt, 'encrypt');
  const daten = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, schluessel, new TextEncoder().encode(klartext));
  return { v: 1, salt: zuBase64(salt), iv: zuBase64(iv), daten: zuBase64(new Uint8Array(daten)) };
}

export async function entschluessele(umschlag, code) {
  if (!istUmschlag(umschlag)) throw new Error('Die Plan-Datei hat ein unbekanntes Format.');
  const schluessel = await leiteSchluesselAb(code, vonBase64(umschlag.salt), 'decrypt');
  const verfahren = { name: 'AES-GCM', iv: vonBase64(umschlag.iv) };
  let klar;
  try {
    klar = await crypto.subtle.decrypt(verfahren, schluessel, vonBase64(umschlag.daten));
  } catch {
    throw new FalscherCodeFehler();
  }
  return new TextDecoder().decode(klar);
}
