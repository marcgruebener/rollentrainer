#!/usr/bin/env node
// Prüft plan.json, verschlüsselt es und veröffentlicht daten/plan.enc.json. Vertrag: docs/datenformat.md
// Aufruf: node tools/veroeffentlichen.mjs <pfad-zu-plan.json> [--dry-run]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pruefePlan } from '../src/format.js';
import { verschluessele } from '../src/krypto.js';
import { leseCode as leseAusSchluesselbund } from './schluesselbund.mjs';

export const EXIT = { OK: 0, FORMAT: 1, VEROEFFENTLICHUNG: 2 };
const ZIEL = 'daten/plan.enc.json';
const HASHDATEI = 'privat/veroeffentlicht.json';
const ZWEIG = 'main';
const STANDARD_REPO = join(dirname(fileURLToPath(import.meta.url)), '..');

class Abbruch extends Error {
  constructor(code, zeilen) {
    super([].concat(zeilen).join('\n'));
    this.code = code;
  }
}

function sortiere(wert) {
  if (Array.isArray(wert)) return wert.map(sortiere);
  if (wert === null || typeof wert !== 'object') return wert;
  return Object.fromEntries(Object.keys(wert).sort().map((k) => [k, sortiere(wert[k])]));
}

/** Hash über den Inhalt ohne "stand", unabhängig von der Reihenfolge der Felder. */
export function planHash(plan) {
  const { stand, ...inhalt } = plan;
  return createHash('sha256').update(JSON.stringify(sortiere(inhalt))).digest('hex');
}

function lesePlan(pfad, warne) {
  if (!pfad) throw new Abbruch(EXIT.FORMAT, 'Aufruf: node tools/veroeffentlichen.mjs <pfad-zu-plan.json> [--dry-run]');
  let plan;
  try {
    plan = JSON.parse(readFileSync(pfad, 'utf8'));
  } catch (fehler) {
    throw new Abbruch(EXIT.FORMAT, `Plan nicht lesbar: ${fehler.message}`);
  }
  const { fehler, warnungen } = pruefePlan(plan);
  warnungen.forEach((w) => warne(`Warnung: ${w}`));
  if (fehler.length > 0) throw new Abbruch(EXIT.FORMAT, [`Plan ungültig, ${fehler.length} Fehler:`, ...fehler.map((f) => `- ${f}`)]);
  return plan;
}

function letzterHash(repo) {
  try {
    return JSON.parse(readFileSync(join(repo, HASHDATEI), 'utf8')).hash;
  } catch {
    return null;
  }
}

function erstelleGit(repo) {
  return (argumente, { eingabe, darfScheitern = false } = {}) => {
    const lauf = spawnSync('git', ['-C', repo, ...argumente], {
      encoding: 'utf8', input: eingabe, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    if (lauf.status !== 0 && !darfScheitern) {
      throw new Abbruch(EXIT.VEROEFFENTLICHUNG, `git ${argumente[0]} fehlgeschlagen: ${(lauf.stderr || lauf.stdout || '').trim()}`);
    }
    return { ok: lauf.status === 0, text: (lauf.stdout ?? '').trim() };
  };
}

/** Stellt sicher, dass ein Push nur die Plan-Datei hinausträgt und nichts Fremdes. */
function pruefeRepo(git) {
  if (!git(['remote', 'get-url', 'origin'], { darfScheitern: true }).ok) {
    throw new Abbruch(EXIT.VEROEFFENTLICHUNG, 'Kein Remote "origin" eingerichtet, Veröffentlichung nicht möglich.');
  }
  const zweig = git(['symbolic-ref', '--short', 'HEAD'], { darfScheitern: true }).text;
  if (zweig !== ZWEIG) throw new Abbruch(EXIT.VEROEFFENTLICHUNG, `Das Repo steht auf "${zweig || 'keinem Zweig'}" statt auf "${ZWEIG}".`);
  git(['fetch', '--quiet', 'origin']);
  if (!git(['rev-parse', '--verify', '--quiet', `origin/${ZWEIG}`], { darfScheitern: true }).ok) {
    throw new Abbruch(EXIT.VEROEFFENTLICHUNG, `"origin/${ZWEIG}" gibt es noch nicht. Bitte das Repo einmal von Hand pushen.`);
  }
  if (git(['rev-list', '--count', `HEAD..origin/${ZWEIG}`]).text !== '0') git(['merge', '--ff-only', '--quiet', `origin/${ZWEIG}`]);
  const dateien = git(['log', '--name-only', '--format=', `origin/${ZWEIG}..HEAD`]).text.split('\n').filter(Boolean);
  const fremd = [...new Set(dateien)].filter((datei) => datei !== ZIEL);
  if (fremd.length > 0) {
    throw new Abbruch(EXIT.VEROEFFENTLICHUNG, ['Es gibt unveröffentlichte Commits mit anderen Dateien, die hier nicht mitgehen dürfen:', ...fremd.map((f) => `- ${f}`), 'Bitte erst von Hand pushen.']);
  }
}

function schreibeJson(pfad, wert) {
  mkdirSync(dirname(pfad), { recursive: true });
  writeFileSync(pfad, `${JSON.stringify(wert)}\n`);
}

function committeUndPushe(git) {
  git(['add', '--', ZIEL]);
  git(['commit', '--quiet', '-F', '-', '--only', '--', ZIEL], { eingabe: 'Plan aktualisiert\n' });
  git(['push', '--quiet', 'origin', `${ZWEIG}:${ZWEIG}`]);
}

/** Kompletter Ablauf. Liefert den Exit-Code, wirft nicht. */
export async function veroeffentliche({ planPfad, dryRun = false, repo = STANDARD_REPO, leseCode = leseAusSchluesselbund, melde = console.log, warne = console.error }) {
  try {
    const plan = lesePlan(planPfad, warne);
    const hash = planHash(plan);
    const unveraendert = hash === letzterHash(repo) && existsSync(join(repo, ZIEL));
    if (dryRun) {
      melde(`Probelauf: Plan gültig, ${plan.trainings.length} Trainings, ${unveraendert ? 'unverändert' : 'würde veröffentlicht'}.`);
      return EXIT.OK;
    }
    if (unveraendert) {
      melde('Plan unverändert, nichts veröffentlicht.');
      return EXIT.OK;
    }
    const git = erstelleGit(repo);
    pruefeRepo(git);
    schreibeJson(join(repo, ZIEL), await verschluessele(JSON.stringify(plan), leseCode()));
    committeUndPushe(git);
    schreibeJson(join(repo, HASHDATEI), { hash, stand: plan.stand });
    melde(`Plan veröffentlicht, ${plan.trainings.length} Trainings.`);
    return EXIT.OK;
  } catch (fehler) {
    warne(fehler.message);
    return fehler instanceof Abbruch ? fehler.code : EXIT.VEROEFFENTLICHUNG;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argumente = process.argv.slice(2);
  const unbekannt = argumente.filter((a) => a.startsWith('--') && a !== '--dry-run');
  if (unbekannt.length > 0) {
    console.error(`Unbekannte Option: ${unbekannt.join(', ')}`);
    process.exitCode = EXIT.FORMAT;
  } else {
    const planPfad = argumente.find((a) => !a.startsWith('--'));
    process.exitCode = await veroeffentliche({ planPfad, dryRun: argumente.includes('--dry-run') });
  }
}
