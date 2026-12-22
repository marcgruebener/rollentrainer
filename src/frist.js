// Warten mit Obergrenze. Fehler durch Zeitüberschreitung tragen istFrist = true.

export const warte = (ms) => new Promise((fertig) => { setTimeout(fertig, ms); });

export function mitFrist(versprechen, ms, text) {
  let uhr;
  const frist = new Promise((_, ablehnen) => {
    uhr = setTimeout(() => ablehnen(Object.assign(new Error(`Zeitüberschreitung: ${text}`), { istFrist: true })), ms);
  });
  return Promise.race([versprechen, frist]).finally(() => clearTimeout(uhr));
}
