// Zugriff auf den macOS-Schlüsselbund. Der Code geht nie über die Befehlszeile und nie in eine Ausgabe.
import { spawnSync } from 'node:child_process';

export const DIENST = 'rollentrainer';
const NICHT_GEFUNDEN = 44;

const security = (argumente, eingabe) => spawnSync('security', argumente, { encoding: 'utf8', input: eingabe });

export function leseCode(dienst = DIENST, rufe = security) {
  const lauf = rufe(['find-generic-password', '-s', dienst, '-w']);
  const code = lauf.status === 0 ? lauf.stdout.trim() : '';
  if (!code) throw new Error(`Kein Code im Schlüsselbund (Dienst "${dienst}"). Einmalig anlegen mit: node tools/code-anlegen.mjs`);
  return code;
}

export function gibtEsCode(dienst = DIENST, rufe = security) {
  const { status } = rufe(['find-generic-password', '-s', dienst]);
  if (status === 0) return true;
  if (status === NICHT_GEFUNDEN) return false;
  throw new Error(`Der Schlüsselbund ist nicht lesbar (security meldet ${status}).`);
}

/** Legt den Code ab. Er wird über die Standardeingabe übergeben, damit er nicht in der Prozessliste steht. */
export function speichereCode(code, dienst = DIENST, rufe = security) {
  if (!/^[A-Z0-9]+$/.test(code)) throw new Error('Der Code enthält unzulässige Zeichen.');
  const befehl = `add-generic-password -a ${dienst} -s ${dienst} -l "Rollentrainer Code" -w ${code}\n`;
  rufe(['-i'], befehl);
  if (leseCode(dienst, rufe) !== code) throw new Error('Der Code wurde nicht korrekt im Schlüsselbund abgelegt.');
}
