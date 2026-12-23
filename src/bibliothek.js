// Eingebaute Trainings, in jeder Ansicht sichtbar, auch ohne Code und in der Demo. Allgemeine Formate in Prozent
// der FTP, nichts Persönliches: Diese Datei ist öffentlich. Führt der Coach ein Training mit gleichem Namen,
// gilt seine Fassung (siehe alleTrainings in plan-logik.js).

const PAUSE_PCT = 50;

const dauerText = (s) => (s < 60 ? `${s} s` : s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`);
const konstant = (name, zweck, dauer, pct, zusatz = {}) => ({ typ: 'konstant', name, zweck, dauer, pct, ...zusatz });
const rampe = (name, zweck, dauer, vonPct, bisPct) => ({ typ: 'rampe', name, zweck, dauer, vonPct, bisPct });
const last = (dauer, pct, art, zusatz) => konstant(`${dauerText(dauer)} ${art}`, 'belastung', dauer, pct, zusatz);
const pause = (dauer, pct = PAUSE_PCT) => konstant(`${dauerText(dauer)} locker`, 'pause', dauer, pct);
const block = (name, wiederholungen, schritte, zusatz = {}) => ({ typ: 'block', name, gruppe: 'haupt', wiederholungen, schritte, ...zusatz });
const training = (kategorie, name, beschreibung, abschnitte) => ({
  id: `app-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`, name, kategorie, quelle: 'bibliothek', beschreibung, abschnitte,
});

// ---------- Bausteine ----------

const ausrollen = (dauer = 600) => rampe('Ausrollen', 'ausrollen', dauer, 60, 45);
const ruhigEin = (dauer = 900) => rampe('Einrollen', 'einrollen', dauer, 50, 75);

/** 15 min mit drei Openern, vor allem, was hart wird. */
const hartEin = () => [
  rampe('Einrollen', 'einrollen', 570, 50, 72),
  { ...block('Opener', 3, [konstant('30 s Opener', 'einrollen', 30, 110), konstant('60 s locker', 'einrollen', 60, 50)]), gruppe: 'opener' },
  konstant('Locker bis Start', 'einrollen', 60, 55),
];

/** Mehrere Blöcke mit Blockpause. schritteFuer(i) liefert die Schritte einer Wiederholung in Block i. */
function saetze(anzahl, wiederholungen, schritteFuer, pausenDauer = 300) {
  return Array.from({ length: anzahl }, (_, i) => i).flatMap((i) => [
    ...(i > 0 ? [konstant('Blockpause', 'pause', pausenDauer, PAUSE_PCT)] : []),
    block(anzahl > 1 ? `Block ${i + 1}` : 'Block', wiederholungen, schritteFuer(i)),
  ]);
}

/** Lange Intervalle als ein Block, die letzte Pause entfällt. */
const intervalle = (name, wiederholungen, schritte, zusatz = {}) => block(name, wiederholungen, schritte, { letztePauseWeglassen: true, ...zusatz });

const hart = (kategorie, name, text, ...mitte) => training(kategorie, name, text, [...hartEin(), ...mitte, ausrollen()]);
const ruhig = (kategorie, name, text, ...mitte) => training(kategorie, name, text, [ruhigEin(), ...mitte, ausrollen()]);

// ---------- GA1 ----------

const ga1 = (minuten, pct) => training('GA1', `GA1 ${minuten} min`, 'Grundlage, gleichmäßig.', [
  rampe('Einrollen', 'einrollen', 600, 45, pct), konstant('GA1', 'belastung', (minuten - 15) * 60, pct), rampe('Ausrollen', 'ausrollen', 300, 55, 45),
]);

const GA1 = [
  training('GA1', 'Locker 45 min', 'Aktive Erholung, bewusst unter GA1.', [
    rampe('Einrollen', 'einrollen', 300, 40, 54), konstant('Locker', 'belastung', 2100, 54), rampe('Ausrollen', 'ausrollen', 300, 50, 45),
  ]),
  ga1(45, 62), ga1(60, 62), ga1(75, 61), ga1(90, 61), ga1(120, 60),
  training('GA1', 'GA1 progressiv 90 min', 'Drei Stufen, die letzte am oberen Rand der Grundlage.', [
    rampe('Einrollen', 'einrollen', 600, 45, 60), konstant('Stufe 1', 'belastung', 1500, 60), konstant('Stufe 2', 'belastung', 1500, 64),
    konstant('Stufe 3', 'belastung', 1500, 68), rampe('Ausrollen', 'ausrollen', 300, 55, 45),
  ]),
  training('GA1', 'GA1 mit Sprints 75 min', 'Grundlage mit 8 kurzen Antritten, dazwischen voll erholt.', [
    rampe('Einrollen', 'einrollen', 600, 45, 62), konstant('GA1', 'belastung', 1200, 62),
    block('Antritte', 8, [last(10, 180, 'Antritt'), konstant('3:50 min GA1', 'pause', 230, 60)]),
    konstant('GA1', 'belastung', 480, 62), rampe('Ausrollen', 'ausrollen', 300, 55, 45),
  ]),
];

// ---------- SST und Schwelle ----------

const sst = (wdh, minuten, pct, pausenMinuten = 5) => ruhig('SST', `SST ${wdh}x${minuten}`, `${wdh} × ${minuten} min Sweetspot, gleichmäßig.`,
  intervalle('SST', wdh, [last(minuten * 60, pct, 'SST'), pause(pausenMinuten * 60)]));
const schwelle = (wdh, minuten, pct, pausenMinuten) => hart('SST', `Schwelle ${wdh}x${minuten}`, `${wdh} × ${minuten} min an der Schwelle.`,
  intervalle('Schwelle', wdh, [last(minuten * 60, pct, 'Schwelle'), pause(pausenMinuten * 60)]));

const SST = [
  sst(1, 20, 91), sst(1, 40, 88), sst(2, 15, 91), sst(2, 20, 90), sst(2, 30, 88), sst(3, 12, 91), sst(3, 15, 90), sst(3, 20, 88),
  sst(4, 10, 92, 3), sst(6, 8, 91, 2),
  ruhig('SST', 'SST-Treppe 3x15', 'Je Intervall drei Stufen zu 5 min, von unten nach oben.',
    intervalle('Treppe', 3, [last(300, 86, 'Stufe 1'), last(300, 90, 'Stufe 2'), last(300, 94, 'Stufe 3'), pause(300)])),
  ruhig('SST', 'SST-Wellen 3x12', 'Je Block 4 × (2 min ruhig / 1 min knapp unter der Schwelle).',
    ...saetze(3, 4, () => [last(120, 86, 'SST ruhig'), last(60, 97, 'SST hoch')])),
  ruhig('SST', 'SST mit Antritten 3x12', 'Alle 3 min ein Antritt von 10 s, danach zurück in den Sweetspot.',
    ...saetze(3, 4, () => [last(170, 89, 'SST'), last(10, 150, 'Antritt')])),
  hart('SST', 'SST mit VO2-Finish 2x15', '13 min Sweetspot, dann 2 min über der Schwelle.',
    intervalle('SST', 2, [last(780, 89, 'SST'), last(120, 108, 'Finish'), pause(360)])),
  schwelle(2, 20, 96, 5), schwelle(3, 10, 99, 4), schwelle(4, 8, 100, 3),
];

// ---------- Over-Under ----------

function overUnder(bloecke, paare, unter, ueber, text) {
  const minuten = (paare * (unter[0] + ueber[0])) / 60;
  return hart('Over-Under', `Over-Unders ${bloecke}x${minuten}`,
    `Je Block ${paare} × (${dauerText(ueber[0])} drüber / ${dauerText(unter[0])} drunter). ${text}`,
    ...saetze(bloecke, paare, () => [last(...ueber, 'drüber'), last(...unter, 'drunter')]));
}

const OVER_UNDER = [
  overUnder(3, 3, [120, 88], [60, 108], 'Kurz und spritzig.'),
  overUnder(2, 3, [120, 85], [120, 103], 'Der Einstieg.'),
  overUnder(3, 3, [120, 85], [120, 103], 'Der Klassiker mit drittem Block.'),
  overUnder(2, 4, [120, 85], [120, 103], 'Längere Blöcke.'),
  overUnder(3, 3, [180, 88], [120, 103], 'Mehr Zeit im Sweetspot.'),
  overUnder(2, 4, [180, 88], [120, 103], 'Lange Blöcke.'),
  overUnder(2, 4, [240, 88], [120, 103], 'Sehr lange Blöcke.'),
  overUnder(2, 5, [240, 87], [120, 102], 'Die längste Fassung, 60 min Belastung.'),
];

// ---------- VO2max ----------

const kurz = (an, ab, wdh, stufen, text) => hart('VO2max', `${an}/${ab} ${stufen.length}x${wdh}`, text,
  ...saetze(stufen.length, wdh, (i) => [last(an, stufen[i], 'hart'), pause(ab, 48)]));
const lang = (wdh, minuten, pct, pausenMinuten, text) => hart('VO2max', `${wdh}x${minuten} min`, text,
  intervalle('VO2max', wdh, [last(minuten * 60, pct, 'hart'), pause(pausenMinuten * 60)]));

/** Stufen als [Sekunden, Prozent, Pause danach]. Die letzte Pause ist die Satzpause. */
const pyramide = (name, wdh, stufen, text) => hart('VO2max', name, text,
  intervalle('Pyramide', wdh, stufen.flatMap(([dauer, pct, danach]) => [last(dauer, pct, 'hart'), pause(danach)])));

/** Harter Start: teile als [Sekunden, Prozent, Name], ohne Pause aneinander. */
const teilig = (name, wdh, teile, pausenDauer, text) => hart('VO2max', name, text,
  intervalle('VO2max', wdh, [...teile.map((t) => last(...t)), pause(pausenDauer)]));

const VO2 = [
  kurz(30, 30, 10, [119], 'Ein Block, voller Reiz in kurzer Zeit.'),
  kurz(30, 30, 10, [116, 119], 'Zwei Blöcke, leicht steigend.'),
  kurz(30, 30, 8, [116, 119, 122], 'Drei kürzere Blöcke, leicht steigend.'),
  kurz(30, 30, 10, [116, 119, 122], 'Drei Blöcke, leicht steigend.'),
  kurz(30, 30, 13, [115, 117, 119], 'Viel Umfang, dafür etwas tiefer.'),
  kurz(30, 30, 8, [115, 117, 119, 121], 'Vier kurze Blöcke.'),
  kurz(40, 20, 10, [112, 115], 'Mehr Zeit an der VO2max als 30/30.'),
  kurz(40, 20, 8, [112, 114, 116], 'Drei kürzere Blöcke.'),
  kurz(40, 20, 10, [111, 113, 115], 'Drei volle Blöcke, sehr fordernd.'),
  kurz(30, 15, 13, [111, 111], 'Einstieg in 30/15.'),
  kurz(30, 15, 10, [111, 111, 111], 'Drei kürzere Blöcke.'),
  kurz(30, 15, 13, [110, 110, 110], 'Härtestes kurzes Format, nur bei guter Form.'),
  kurz(15, 15, 16, [120, 120, 120], 'Schnelle Wechsel, 8 min je Block.'),
  kurz(20, 10, 8, [125, 125, 125], 'Tabata-Form, 4 min je Block.'),
  kurz(60, 60, 8, [112, 112], 'Übergang zu den langen Intervallen.'),
  lang(8, 2, 116, 2, 'Kurze Intervalle mit gleich langer Pause.'),
  lang(5, 3, 113, 3, 'Einstieg in die langen VO2-Intervalle.'),
  lang(6, 3, 112, 3, '18 min an der VO2max.'),
  lang(4, 4, 110, 3, 'Der Klassiker.'),
  lang(5, 4, 108, 3, 'Klassiker mit fünftem Intervall.'),
  lang(4, 5, 107, 3, '20 min Belastung.'),
  lang(5, 5, 106, 3, '25 min Belastung, gleichmäßig einteilen.'),
  lang(4, 8, 103, 3, '32 min knapp über der Schwelle.'),
  pyramide('Pyramide 1-2-3-4-3-2-1 min', 1, [[60, 118, 60], [120, 114, 120], [180, 110, 180], [240, 107, 180], [180, 110, 180], [120, 114, 120], [60, 118, 300]],
    '16 min Belastung, in der Mitte am längsten.'),
  pyramide('Pyramide 2x 1-2-3-2-1 min', 2, [[60, 118, 60], [120, 114, 120], [180, 110, 180], [120, 114, 120], [60, 118, 300]], 'Zwei kleine Pyramiden, 18 min Belastung.'),
  pyramide('Pyramide 3x 30-60-90-60-30 s', 3, [[30, 122, 30], [60, 117, 60], [90, 114, 90], [60, 117, 60], [30, 122, 300]], 'Kurze Stufen, Pause so lang wie die Belastung.'),
  pyramide('Pyramide abwärts 2x 4-3-2-1 min', 2, [[240, 106, 180], [180, 109, 120], [120, 113, 120], [60, 118, 300]], 'Wird kürzer und dafür härter.'),
  teilig('Harter Start 6x3 min', 6, [[45, 125, 'harter Start'], [135, 107, 'halten']], 180, 'Schnell an die VO2max, dann halten.'),
  teilig('Harter Start 4x4 min', 4, [[60, 122, 'harter Start'], [180, 105, 'halten']], 180, 'Erste Minute hart, dann halten.'),
  teilig('Harter Start 5x5 min', 5, [[60, 120, 'harter Start'], [240, 102, 'halten']], 180, 'Erste Minute hart, dann knapp über der Schwelle.'),
  teilig('Harter Start absteigend 4x5 min', 4, [[60, 120, 'harter Start'], [120, 108, 'halten'], [120, 101, 'ausfahren']], 180, 'Drei Stufen abwärts ohne Pause.'),
  teilig('XCO-Start 3x6 min', 3, [[20, 170, 'Startsprint'], [100, 112, 'Positionskampf'], [240, 100, 'Renntempo']], 300, 'Wie im Rennen: Sprint, hart weiter, dann Tempo finden.'),
  teilig('Tempowechsel 5x5 min', 5, [[30, 118, 'hart'], [60, 97, 'Schwelle'], [30, 118, 'hart'], [60, 97, 'Schwelle'], [30, 118, 'hart'], [90, 97, 'Schwelle']], 180,
    'Je Intervall drei Antritte aus der Schwelle heraus.'),
];

// ---------- K3 ----------

const k3 = (wdh, minuten, pct) => ruhig('K3', `K3 ${wdh}x${minuten}`, 'Kraftausdauer mit 50–55 U/min.',
  intervalle('K3', wdh, [last(minuten * 60, pct, 'K3', { kadenz: [50, 55], hinweis: 'Sitzen bleiben, ruhiger Oberkörper' }), pause(240)]));
const K3 = [k3(4, 5, 85), k3(3, 8, 83), k3(4, 8, 83), k3(3, 10, 82)];

// ---------- SIT ----------

const sit = (wdh, dauer, pct, pausenDauer, text, pausenPct) => hart('SIT', `SIT ${wdh}x${dauer} s`, text,
  intervalle('Sprints', wdh, [last(dauer, pct, 'Sprint'), pause(pausenDauer, pausenPct)]));
const kurzeSprints = (name, anzahl, wdh, dauer, pct, pausenDauer, text) => hart('SIT', name, text,
  ...saetze(anzahl, wdh, () => [last(dauer, pct, 'Sprint'), pause(pausenDauer, 48)], 360));

const SIT = [
  kurzeSprints('sSIT 2x10x10 s', 2, 10, 10, 200, 50, 'Kurze Sprints, Einstieg mit zwei Sätzen.'),
  kurzeSprints('sSIT 3x10x10 s', 3, 10, 10, 200, 50, 'Kurze Sprints für XCO: 3 Sätze mit 10 × 10 s.'),
  kurzeSprints('SIT 3x5x15 s', 3, 5, 15, 185, 45, 'Drei Sätze mit kurzer Pause zwischen den Sprints.'),
  kurzeSprints('SIT 3x4x20 s', 3, 4, 20, 175, 40, 'Pause doppelt so lang wie der Sprint.'),
  sit(10, 10, 220, 170, 'Maximale Antritte mit voller Erholung.'),
  sit(12, 15, 180, 45, 'Zwölf kurze Sprints mit aktiver Pause.', 56),
  sit(8, 20, 185, 120, 'Mittlere Sprints, 2 min Erholung.'),
  sit(4, 30, 175, 240, 'Einstieg in die langen Sprints, 4 min Erholung.'),
  sit(5, 30, 175, 240, 'Fünf lange Sprints mit 4 min Erholung.'),
  sit(6, 30, 175, 240, 'Sechs lange Sprints mit 4 min Erholung.'),
  sit(6, 45, 150, 240, 'Sehr lange Sprints, brennt.'),
  hart('SIT', 'SIT-Pyramide 2x 10-20-30-20-10 s', 'Zwei Sätze, Pause wächst mit der Sprintlänge.',
    intervalle('Pyramide', 2, [[10, 200, 60], [20, 185, 120], [30, 175, 180], [20, 185, 120], [10, 200, 360]].flatMap(([d, p, danach]) => [last(d, p, 'Sprint'), pause(danach)]))),
];

// ---------- Priming ----------

const litPriming = (minuten) => training('Priming', `LIT-Priming ${minuten} min`, 'Nur locker rollen, am Tag vor einer harten Einheit.', [
  konstant('Einrollen', 'einrollen', 300, 50), konstant('LIT', 'belastung', (minuten - 10) * 60, 60), konstant('Ausrollen', 'ausrollen', 300, 52),
]);

const PRIMING = [
  litPriming(30), litPriming(45), litPriming(60),
  training('Priming', 'LIT-Priming mit Antritten 60 min', 'Locker mit 4 Antritten von 10 s, ermüdet nicht.', [
    rampe('Einrollen', 'einrollen', 600, 45, 60), konstant('LIT', 'belastung', 1800, 60),
    block('Antritte', 4, [last(10, 150, 'Antritt'), pause(170, 56)]), rampe('Ausrollen', 'ausrollen', 480, 55, 45),
  ]),
  training('Priming', 'LIT-Priming mit Openern 45 min', 'Locker mit 3 × 1 min an der Schwelle.', [
    rampe('Einrollen', 'einrollen', 600, 45, 60), konstant('LIT', 'belastung', 1080, 60),
    block('Opener', 3, [last(60, 100, 'zügig'), pause(120, 55)]), rampe('Ausrollen', 'ausrollen', 480, 55, 45),
  ]),
  training('Priming', 'Priming mit Openern 40 min', 'Beine wecken, 1–2 Tage vor Rennen oder Test.', [
    konstant('Einrollen', 'einrollen', 300, 50), konstant('GA1', 'belastung', 1500, 62),
    block('Antritte', 3, [last(10, 150, 'Antritt'), pause(120, 56)]), konstant('Ausrollen', 'ausrollen', 210, 50),
  ]),
  training('Priming', 'Opener 20 min', 'Kurz und ohne Ermüdung, für den Vortag.', [
    rampe('Einrollen', 'einrollen', 600, 45, 62), block('Opener', 3, [last(30, 116, 'zügig'), pause(60)]), rampe('Ausrollen', 'ausrollen', 330, 55, 45),
  ]),
];

// ---------- Tests ----------

const RAMPE_START = 46;
const RAMPE_STUFE = 6;
const RAMPE_STUFEN = 20;
const frei = (minuten) => ({ typ: 'frei', name: `${minuten} min Test`, zweck: 'belastung', dauer: minuten * 60 });
const vorTest = () => [...hartEin().slice(0, 2), konstant('Locker bis Start', 'einrollen', 300, 55)];

const TESTS = [
  training('Test', 'FTP-Test 20 min', 'Ohne ERG, so gleichmäßig wie möglich. FTP = 95 % des Durchschnitts.', [...vorTest(), frei(20), ausrollen()]),
  training('Test', '5-min-Test', 'Ohne ERG, alles in 5 min. Zeigt die Leistung an der VO2max.', [...vorTest(), frei(5), ausrollen()]),
  training('Test', 'Rampentest', 'Jede Minute eine Stufe mehr, bis nichts mehr geht. FTP = 75 % der besten Minute.', [
    rampe('Einrollen', 'einrollen', 600, 40, 50),
    ...Array.from({ length: RAMPE_STUFEN }, (_, i) => konstant(`Stufe ${i + 1}`, 'belastung', 60, RAMPE_START + i * RAMPE_STUFE)),
    ausrollen(),
  ]),
];

export const BIBLIOTHEK = [...GA1, ...SST, ...OVER_UNDER, ...VO2, ...K3, ...SIT, ...PRIMING, ...TESTS];
