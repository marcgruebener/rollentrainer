// Kleine Helfer für DOM und SVG. Texte gehen immer über textContent, nie über innerHTML.

const SVG_NS = 'http://www.w3.org/2000/svg';

function setzeEigenschaften(element, eigenschaften) {
  for (const [name, wert] of Object.entries(eigenschaften)) {
    if (wert === null || wert === undefined || wert === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), wert);
    else element.setAttribute(name, wert === true ? '' : String(wert));
  }
}

function haengeAn(element, kinder) {
  for (const kind of kinder.flat(Infinity)) {
    if (kind === null || kind === undefined || kind === false) continue;
    element.append(kind instanceof Node ? kind : document.createTextNode(String(kind)));
  }
}

export function h(name, eigenschaften = {}, ...kinder) {
  const element = document.createElement(name);
  if (name === 'button') element.type = 'button';
  setzeEigenschaften(element, eigenschaften);
  haengeAn(element, kinder);
  return element;
}

export function s(name, eigenschaften = {}, ...kinder) {
  const element = document.createElementNS(SVG_NS, name);
  setzeEigenschaften(element, eigenschaften);
  haengeAn(element, kinder);
  return element;
}

/** Text nur anfassen, wenn er sich ändert. Spart Neuzeichnen im Vier-Hertz-Takt. */
export function setzeText(element, text) {
  const neu = String(text);
  if (element.textContent !== neu) element.textContent = neu;
}

export function setzeAttribut(element, name, wert) {
  if (wert === null) element.removeAttribute(name);
  else if (element.getAttribute(name) !== String(wert)) element.setAttribute(name, String(wert));
}

/** Rückfrage im eigenen Dialog. Liefert true bei Bestätigung. */
export function frage(text, ja, nein = 'Zurück') {
  return new Promise((aufloesen) => {
    const schliesse = (antwort) => {
      huelle.remove();
      aufloesen(antwort);
    };
    const huelle = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': text },
      h('div', { class: 'dialog-karte' },
        h('p', { class: 'dialog-text' }, text),
        h('button', { class: 'knopf haupt', onclick: () => schliesse(true) }, ja),
        h('button', { class: 'knopf', onclick: () => schliesse(false) }, nein)));
    document.body.append(huelle);
    huelle.querySelector('button').focus();
  });
}

/** Text in die Zwischenablage. Der zweite Weg greift, wo der Browser den ersten sperrt. */
export async function kopiere(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const feld = h('textarea', { class: 'unsichtbar', readonly: true }, text);
    document.body.append(feld);
    feld.select();
    feld.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    feld.remove();
    return ok;
  }
}
