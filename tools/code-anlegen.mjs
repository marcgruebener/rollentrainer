#!/usr/bin/env node
// Erzeugt einmalig den Zugangscode und legt ihn im Schlüsselbund ab. Gibt ihn nie aus, überschreibt nie.
import { randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { CODE_ALPHABET, CODE_LAENGE } from '../src/krypto.js';
import { DIENST, gibtEsCode, speichereCode } from './schluesselbund.mjs';

export function erzeugeCode() {
  return Array.from({ length: CODE_LAENGE }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

/** Liefert true, wenn neu angelegt, false, wenn schon einer da war. */
export function legeCodeAn(dienst = DIENST, rufe = undefined) {
  if (gibtEsCode(dienst, rufe)) return false;
  speichereCode(erzeugeCode(), dienst, rufe);
  return true;
}

function main() {
  try {
    const neu = legeCodeAn();
    console.log(neu ? 'Code angelegt.' : 'Es gibt schon einen Code, nichts geändert.');
    console.log(`Ansehen: Schlüsselbundverwaltung öffnen, nach "${DIENST}" suchen, "Passwort anzeigen".`);
  } catch (fehler) {
    console.error(`Fehler: ${fehler.message}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
