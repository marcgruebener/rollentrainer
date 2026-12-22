import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const QUELLE = await readFile(new URL('../sw.js', import.meta.url), 'utf8');

/** Service Worker mit nachgebautem Speicher. netz(nr, signal) liefert die Antwort des n-ten Abrufs. */
function starte(netz, gespeichert = null) {
  const hoerer = {};
  const inhalt = new Map(gespeichert === null ? [] : [['datei', gespeichert]]);
  let nr = 0;
  const umgebung = {
    self: { addEventListener: (name, f) => { hoerer[name] = f; }, location: { origin: 'https://a.test' } },
    caches: {
      open: async () => ({ put: async (_, antwort) => { inhalt.set('datei', await antwort.text()); } }),
      match: async () => (inhalt.has('datei') ? new Response(inhalt.get('datei')) : undefined),
    },
    fetch: (_, { signal }) => { nr += 1; return netz(nr, signal); },
    setTimeout: (f) => setTimeout(f, 10), // die Frist läuft im Test sofort ab
    clearTimeout, Response, Headers, URL, AbortController,
  };
  vm.runInNewContext(QUELLE, umgebung);
  const hole = (pfad = '/src/app.js') => {
    let antwort = null;
    hoerer.fetch({ request: { method: 'GET', url: `https://a.test${pfad}` }, respondWith: (a) => { antwort = a; } });
    return antwort;
  };
  return { hole, inhalt };
}

const haengt = (signal) => new Promise((_, ablehnen) => { signal.addEventListener('abort', () => ablehnen(new Error('Frist'))); });
const text = async (antwort) => (await antwort).text();

test('Service Worker: Netz zuerst, Plan läuft nie darüber', async () => {
  const sw = starte(async () => new Response('neu'), 'alt');
  assert.equal(await text(sw.hole()), 'neu');
  assert.equal(sw.inhalt.get('datei'), 'neu');
  assert.equal(sw.hole('/daten/plan.enc.json'), null);
});

test('Service Worker: ohne Netz, bei Frist und bei Serverfehler gilt der Speicher', async () => {
  assert.equal(await text(starte(async () => { throw new TypeError('offline'); }, 'alt').hole()), 'alt');
  assert.equal(await text(starte((_, signal) => haengt(signal), 'alt').hole()), 'alt');
  assert.equal(await text(starte(async () => new Response('Störung', { status: 503 }), 'alt').hole()), 'alt');
  assert.equal((await starte(async () => new Response('Störung', { status: 503 })).hole()).status, 503);
});

test('Service Worker: langsames Netz ohne Speicher wartet weiter statt abzubrechen', async () => {
  const sw = starte((nr, signal) => (nr === 1 ? haengt(signal) : Promise.resolve(new Response('spät'))));
  assert.equal(await text(sw.hole()), 'spät');
});
