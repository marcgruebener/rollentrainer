// App-Hülle für den Betrieb ohne Netz. Immer zuerst das Netz, damit Updates nie hängen bleiben. Der Speicher
// springt nur ein, wenn das Netz fehlt oder zu langsam ist. Der Plan läuft nie hierüber, das regelt die App.

const SPEICHER = 'rollentrainer-huelle';
const FRIST_MS = 4000;
const PLAN = '/daten/';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (ereignis) => ereignis.waitUntil(self.clients.claim()));

/** GitHub Pages erlaubt 10 Minuten Haltbarkeit. Ohne diese Angabe fragt der Browser jedes Mal hier nach. */
async function ohneHaltbarkeit(antwort) {
  const kopf = new Headers(antwort.headers);
  kopf.set('cache-control', 'no-cache');
  return new Response(await antwort.blob(), { status: antwort.status, headers: kopf });
}

async function ausDemNetz(anfrage, fristMs) {
  const abbruch = new AbortController();
  const uhr = fristMs === null ? null : setTimeout(() => abbruch.abort(), fristMs);
  try {
    const antwort = await fetch(anfrage.url, { cache: 'no-cache', signal: abbruch.signal });
    if (!antwort.ok) return antwort;
    const frisch = await ohneHaltbarkeit(antwort);
    const speicher = await caches.open(SPEICHER);
    await speicher.put(anfrage, frisch.clone());
    return frisch;
  } finally {
    clearTimeout(uhr);
  }
}

async function antworte(anfrage) {
  const ausDemSpeicher = () => caches.match(anfrage, { ignoreSearch: true });
  try {
    const antwort = await ausDemNetz(anfrage, FRIST_MS);
    return antwort.status >= 500 ? (await ausDemSpeicher()) ?? antwort : antwort;
  } catch {
    return (await ausDemSpeicher()) ?? ausDemNetz(anfrage, null); // nichts gespeichert: ohne Frist weiter warten
  }
}

self.addEventListener('fetch', (ereignis) => {
  const { request } = ereignis;
  const adresse = new URL(request.url);
  if (request.method !== 'GET' || adresse.origin !== self.location.origin || adresse.pathname.includes(PLAN)) return;
  ereignis.respondWith(antworte(request));
});
