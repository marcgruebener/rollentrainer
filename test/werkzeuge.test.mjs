import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { veroeffentliche, planHash } from '../tools/veroeffentlichen.mjs';
import { erzeugeCode, legeCodeAn } from '../tools/code-anlegen.mjs';
import { leseCode } from '../tools/schluesselbund.mjs';
import { entschluessele, istCodeGueltig } from '../src/krypto.js';
import { beispielplan, TESTCODE } from './hilfen.mjs';

function umgebung(t, { remote = true } = {}) {
  const wurzel = mkdtempSync(join(tmpdir(), 'rollentrainer-'));
  t.after(() => rmSync(wurzel, { recursive: true, force: true }));
  const repo = join(wurzel, 'repo');
  const fern = join(wurzel, 'fern.git');
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
  mkdirSync(repo);
  execFileSync('git', ['init', '--quiet', '-b', 'main', repo]);
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  writeFileSync(join(repo, '.gitignore'), '/privat/\n');
  writeFileSync(join(repo, 'app.js'), '1\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'Start');
  if (remote) {
    execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', fern]);
    git('remote', 'add', 'origin', fern);
    git('push', '--quiet', 'origin', 'main');
  }
  const planPfad = join(wurzel, 'plan.json');
  const schreibePlan = (plan) => writeFileSync(planPfad, JSON.stringify(plan));
  schreibePlan(beispielplan());
  const ausgaben = [];
  const merke = (text) => ausgaben.push(text);
  const lauf = (zusatz = {}) => veroeffentliche({ planPfad, repo, leseCode: () => TESTCODE, melde: merke, warne: merke, ...zusatz });
  const fernDatei = () => execFileSync('git', ['-C', fern, 'show', 'main:daten/plan.enc.json'], { encoding: 'utf8' });
  const fernCommits = () => Number(execFileSync('git', ['-C', fern, 'rev-list', '--count', 'main'], { encoding: 'utf8' }));
  return { repo, git, schreibePlan, ausgaben, lauf, fernDatei, fernCommits };
}

test('veröffentlicht verschlüsselt, ohne Klartext oder Code in Ausgabe und Datei', async (t) => {
  const u = umgebung(t);
  assert.equal(await u.lauf(), 0);
  const text = u.fernDatei();
  assert.deepEqual(JSON.parse(await entschluessele(JSON.parse(text), TESTCODE)), beispielplan());
  assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ['daten', 'iv', 'salt', 'v']);
  assert.ok(!text.includes('2026') && !text.includes('Einrollen'));
  assert.ok(!u.ausgaben.join('\n').includes(TESTCODE));
  assert.equal(u.git('status', '--porcelain'), '');
  assert.equal(u.git('show', '--name-only', '--format=', 'HEAD'), 'daten/plan.enc.json');
});

test('nur ein neuer Stand oder andere Feldreihenfolge ist keine Änderung', async (t) => {
  const u = umgebung(t);
  await u.lauf();
  const plan = { ...beispielplan(), stand: '2026-12-22T23:00:00+01:00' };
  u.schreibePlan(Object.fromEntries(Object.entries(plan).reverse()));
  assert.equal(await u.lauf(), 0);
  assert.equal(u.fernCommits(), 2);
  assert.match(u.ausgaben.at(-1), /unverändert/);
  assert.notEqual(planHash(plan), planHash({ ...plan, version: 2 }));
});

test('fremde Änderungen gehen nicht mit, weder vorgemerkt noch im Arbeitsordner', async (t) => {
  const u = umgebung(t);
  writeFileSync(join(u.repo, 'app.js'), 'vorgemerkt\n');
  u.git('add', 'app.js');
  writeFileSync(join(u.repo, 'neu.js'), 'offen\n');
  assert.equal(await u.lauf(), 0);
  assert.equal(u.git('show', '--name-only', '--format=', 'HEAD'), 'daten/plan.enc.json');
  assert.equal(u.git('diff', '--cached', '--name-only'), 'app.js');
  assert.ok(existsSync(join(u.repo, 'neu.js')));
});

test('unveröffentlichter fremder Commit: Exit 2, nichts gepusht', async (t) => {
  const u = umgebung(t);
  writeFileSync(join(u.repo, 'app.js'), '2\n');
  u.git('commit', '--quiet', '-am', 'Umbau');
  assert.equal(await u.lauf(), 2);
  assert.match(u.ausgaben.at(-1), /app\.js/);
  assert.equal(u.fernCommits(), 1);
  assert.ok(!existsSync(join(u.repo, 'daten/plan.enc.json')));
});

test('Push scheitert: Exit 2, der nächste Lauf holt es nach', async (t) => {
  const u = umgebung(t);
  const adresse = u.git('remote', 'get-url', 'origin');
  u.git('remote', 'set-url', '--push', 'origin', join(u.repo, 'gibt-es-nicht'));
  assert.equal(await u.lauf(), 2);
  u.git('remote', 'set-url', '--push', 'origin', adresse);
  assert.equal(await u.lauf(), 0);
  assert.deepEqual(JSON.parse(await entschluessele(JSON.parse(u.fernDatei()), TESTCODE)), beispielplan());
});

test('Fehlerfälle: Format 1, kein Remote 2, kein Code 2', async (t) => {
  const u = umgebung(t, { remote: false });
  assert.equal(await u.lauf(), 2);
  assert.match(u.ausgaben.at(-1), /Remote/);
  const kaputt = beispielplan();
  kaputt.trainings[0].abschnitte[0].dauer = 1;
  u.schreibePlan(kaputt);
  assert.equal(await u.lauf(), 1);
  assert.match(u.ausgaben.at(-1), /dauer/);
  assert.equal(await u.lauf({ planPfad: '/gibt/es/nicht.json' }), 1);
  assert.equal(await u.lauf({ planPfad: undefined }), 1);
  const mit = umgebung(t);
  assert.equal(await mit.lauf({ leseCode: () => leseCode('x', () => ({ status: 44, stdout: '' })) }), 2);
  assert.match(mit.ausgaben.at(-1), /Schlüsselbund/);
});

test('Probelauf ändert nichts und braucht weder Remote noch Code', async (t) => {
  const u = umgebung(t, { remote: false });
  const leseNie = () => assert.fail('Code darf nicht gelesen werden');
  assert.equal(await u.lauf({ dryRun: true, leseCode: leseNie }), 0);
  assert.equal(u.git('status', '--porcelain'), '');
  assert.ok(!existsSync(join(u.repo, 'privat')));
});

test('Aufruf über die Befehlszeile liefert den Exit-Code', () => {
  const werkzeug = new URL('../tools/veroeffentlichen.mjs', import.meta.url).pathname;
  assert.throws(() => execFileSync('node', [werkzeug, '/gibt/es/nicht.json', '--dry-run'], { stdio: 'pipe' }), (f) => f.status === 1);
  assert.throws(() => execFileSync('node', [werkzeug, '--probe'], { stdio: 'pipe' }), (f) => f.status === 1);
});

test('Code: Format, Zufall, nie überschreiben, nie in den Argumenten', () => {
  const codes = new Set(Array.from({ length: 200 }, erzeugeCode));
  assert.equal(codes.size, 200);
  assert.ok([...codes].every(istCodeGueltig));
  const bund = new Map();
  const aufrufe = [];
  const rufe = (argumente, eingabe) => {
    aufrufe.push(argumente.join(' '));
    if (argumente[0] === '-i') {
      bund.set(eingabe.match(/-s (\S+)/)[1], eingabe.match(/-w (\S+)/)[1]);
      return { status: 0, stdout: '' };
    }
    const wert = bund.get(argumente[2]);
    return wert ? { status: 0, stdout: `${wert}\n` } : { status: 44, stdout: '' };
  };
  assert.equal(legeCodeAn('testdienst', rufe), true);
  const code = bund.get('testdienst');
  assert.ok(istCodeGueltig(code));
  assert.equal(legeCodeAn('testdienst', rufe), false);
  assert.equal(bund.get('testdienst'), code);
  assert.ok(!aufrufe.join('\n').includes(code));
  assert.throws(() => legeCodeAn('x', () => ({ status: 36, stdout: '' })), /nicht lesbar/);
});

test('App-Dateien enthalten keinen Code und keine echten Pläne', () => {
  const ignoriert = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
  assert.match(ignoriert, /^\/privat\/$/m);
});
