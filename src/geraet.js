// Erkennt das Gerät nur für passende Hinweistexte, nie für Funktionen.

export const BLUEFY_ADRESSE = 'https://apps.apple.com/de/app/bluefy-web-ble-browser/id1492822055';

/** iPads geben sich als Mac aus und verraten sich nur über die Touchpunkte. */
export function geraeteArt({ userAgent = '', maxTouchPoints = 0 } = globalThis.navigator ?? {}) {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios';
  return 'computer';
}
