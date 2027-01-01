// Zahlen, Zeiten und Texte auf Deutsch.

const zwei = (n) => String(n).padStart(2, '0');

/** Sekunden als 0:05, 12:34 oder 1:02:03. */
export function alsUhr(sekunden) {
  const s = Math.max(0, Math.round(sekunden));
  const [h, m, r] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  return h > 0 ? `${h}:${zwei(m)}:${zwei(r)}` : `${m}:${zwei(r)}`;
}

export function alsDauer(ms) {
  const minuten = Math.round(ms / 60000);
  return minuten < 60 ? `${minuten} min` : `${Math.floor(minuten / 60)} h ${zwei(minuten % 60)} min`;
}

export const mitVorzeichen = (zahl) => (zahl > 0 ? `+${zahl}` : zahl < 0 ? `−${-zahl}` : '±0');

export const alsWatt = (von, bis = von) => (von === null ? 'frei' : von === bis ? `${von} W` : `${von}–${bis} W`);

/** "Mo, 29.12." aus JJJJ-MM-TT, ohne Zeitzonenfalle. */
export function alsTag(datum) {
  const [jahr, monat, tag] = datum.split('-').map(Number);
  const wochentag = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(Date.UTC(jahr, monat - 1, tag)).getUTCDay()];
  return `${wochentag}, ${zwei(tag)}.${zwei(monat)}.`;
}

export function alsZeitpunkt(zeit) {
  const d = new Date(zeit);
  return `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.${d.getFullYear()}, ${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

export const ART_NAMEN = { rolle: 'Rolle', draussen: 'Draußen', kraft: 'Kraft', lauf: 'Lauf', off: 'Frei' };

const LANGE_WIEDERHOLUNG_MS = 60000;

export function satzText(satz) {
  const ziel = satz.sollWatt === null ? '' : ` (Ziel ${satz.sollWatt} W)`;
  const watt = satz.schnittWatt === null ? 'ohne Messwerte' : `Ø ${satz.schnittWatt} W${ziel}`;
  if (!satz.block) return `${satz.name}: ${alsUhr(satz.dauerMs / 1000)}${satz.vollstaendig ? '' : ', vorzeitig beendet'}, ${watt}`;
  const plan = satz.geplant === null ? ', Zusatzblock' : satz.geplant !== satz.gefahren ? `, geplant ${satz.geplant}` : '';
  return `${satz.name}: ${satz.gefahren} Wdh${plan}, ${watt}`;
}

/** Einzelwerte nur bei Intervallen ab einer Minute, sonst wird die Liste unlesbar. */
export function einzelwerte(satz) {
  if (!satz.block || satz.wiederholungen.length < 2) return null;
  if (!satz.wiederholungen.some((w) => w.dauerMs >= LANGE_WIEDERHOLUNG_MS)) return null;
  return satz.wiederholungen.map((w) => (w.schnittWatt === null ? '–' : `${w.schnittWatt}`)).join(' / ');
}

export const endeText = (z) => (z.ende !== 'komplett' ? 'vorzeitig beendet' : z.umstieg ? 'als GA zu Ende gefahren' : 'komplett');

/** Nur nach einem Umstieg aus laufenden Intervallen. */
export const umstiegText = (z) => `Nach ${alsUhr(z.umstieg.nachMs / 1000)} auf GA umgestiegen${z.umstieg.gaOffset === 0 ? '' : `, dort ${mitVorzeichen(z.umstieg.gaOffset)} W`}`;

export function coachText(z) {
  const kopf = `Rolle ${alsZeitpunkt(z.begonnen)}: ${z.name}`;
  const { schnittWatt, sollWatt, schnittKadenz } = z.belastung;
  const zeilen = [
    kopf,
    `Dauer ${alsUhr(z.dauerMs / 1000)}, FTP ${z.ftp} W, Offset ${mitVorzeichen(z.offset)} W${z.sprintOffset == null ? '' : `, Sprint-Offset ${mitVorzeichen(z.sprintOffset)} W`}, ${endeText(z)}`,
  ];
  if (z.umstieg) zeilen.push(umstiegText(z));
  if (schnittWatt !== null) {
    const ziel = sollWatt === null ? '' : ` (Ziel ${sollWatt} W)`;
    zeilen.push(`Belastung gesamt: Ø ${schnittWatt} W${ziel}${schnittKadenz === null ? '' : `, Ø ${schnittKadenz} U/min`}`);
  }
  for (const satz of z.saetze) {
    const einzeln = einzelwerte(satz);
    zeilen.push(`- ${satzText(satz)}${einzeln ? `, einzeln ${einzeln} W` : ''}`);
  }
  return zeilen.join('\n');
}
