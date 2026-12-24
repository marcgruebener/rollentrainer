# Datenformat Rollentrainer (Vertrag zwischen Coach-Export und App)

Klartext heisst `plan.json`, liegt nur lokal unter `privat/plan.json` (gitignored) und wird nie committet.
Veröffentlicht wird ausschliesslich `daten/plan.enc.json`.

## Zuständigkeit

- **App-Repo** (`99-SYSTEM/scripts/rollentrainer`): Format, Validierung, Verschlüsselung, Veröffentlichung, Oberfläche.
- **Coach** (`17-Trainingscoach_MTB`): erzeugt gültiges `plan.json` und ruft
  `node <app-repo>/tools/veroeffentlichen.mjs <pfad-zu-plan.json> [--dry-run]` auf.
  Exit 0 = veröffentlicht oder unverändert, 1 = ungültiges Format (Fehlerliste auf stderr), 2 = Push/Schlüssel fehlgeschlagen.

## plan.json

```json
{
  "version": 1,
  "stand": "2026-01-02T20:00:00+01:00",
  "ftp": { "watt": 300, "seit": "2026-01-01" },
  "tage": [
    { "datum": "2026-01-05", "art": "rolle", "titel": "30/30 3x10", "hinweis": "30 g KH/h", "trainingId": "2026-01-05-30-30", "vorlaeufig": true }
  ],
  "trainings": [
    {
      "id": "2026-01-05-30-30", "name": "30/30 3x10", "kategorie": "VO2max", "quelle": "coach",
      "beschreibung": "348 W",
      "abschnitte": [
        { "typ": "rampe", "name": "Einrollen", "zweck": "einrollen", "dauer": 600, "vonPct": 50, "bisPct": 70 },
        { "typ": "block", "name": "Block 1", "gruppe": "haupt", "wiederholungen": 10, "schritte": [
          { "typ": "konstant", "name": "30 s hart", "zweck": "belastung", "dauer": 30, "pct": 116 },
          { "typ": "konstant", "name": "30 s locker", "zweck": "pause", "dauer": 30, "pct": 48 } ] },
        { "typ": "konstant", "name": "Blockpause", "zweck": "pause", "dauer": 300, "pct": 50 },
        { "typ": "konstant", "name": "Ausrollen", "zweck": "ausrollen", "dauer": 600, "pct": 48 }
      ]
    }
  ]
}
```

### Regeln

- `art`: `rolle` | `draussen` | `kraft` | `lauf` | `off`. `tage` = heute plus die nächsten 7 Tage, je Datum genau ein Eintrag.
- `trainingId`: Pflicht bei `rolle`, bei `draussen` die empfohlene Rollenvariante, sonst `null`. Muss auf ein `trainings[].id` zeigen.
- `quelle`: `coach` (Tagesplan) oder `bibliothek` (Dauerbestand zum freien Umschalten).
- Die App bringt eigene Trainings mit (`src/bibliothek.js`, IDs beginnen mit `app-`). Trägt ein Training im Plan denselben
  Namen (Groß-/Kleinschreibung und Leerzeichen egal), ersetzt es das eingebaute. `trainingId` darf nur auf `trainings` zeigen.
- `kategorie`: `GA1` | `SST` | `VO2max` | `Over-Under` | `K3` | `SIT` | `Priming` | `Test`.
- Leistung immer in Prozent der FTP, eine Nachkommastelle, 20 bis 250. Nie Watt. Dauer in ganzen Sekunden, 5 bis 21600.
- Abschnittstypen: `rampe` (`vonPct`, `bisPct`), `konstant` (`pct`), `block` (`wiederholungen` 1 bis 40, `schritte` nur `konstant`),
  `frei` (ERG aus, Widerstand von Hand, `zweck` `belastung`, z. B. 20-min-Test).
- `zweck`: `einrollen` | `belastung` | `pause` | `ausrollen`. **Der Watt-Offset wirkt nur auf `belastung`.**
- `sprint: true` an einem `konstant` mit `zweck` `belastung`: eigener Offset in 25-W-Stufen statt des normalen. Die Knöpfe gelten
  im Sprint und in der Pause davor dem Sprint.
- GA1: Hauptteil ist ein `konstant` mit `zweck` `belastung`.
- `gruppe`: Blöcke derselben Gruppe gehören zusammen. „Wiederholung ±1“ wirkt auf den laufenden und alle folgenden Blöcke der Gruppe.
- Blöcke ohne `belastung`-Schritt (z. B. Opener beim Einrollen) sind erlaubt. Offset, Wiederholung ±1 und Block ±1 lassen sie unberührt.
- Lange Intervalle (SST 3x15) sind **ein** `block` mit `wiederholungen: 3` und `"letztePauseWeglassen": true`.
- Optional an Schritten und Abschnitten: `kadenz: [50, 55]`, `hinweis: "..."`. Optional am Training: `hfBand: [120, 135]` (nur Anzeige).

## Verschlüsselung

- Code: 20 Zeichen aus `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, zufällig, in der macOS-Schlüsselbundverwaltung unter Dienst `rollentrainer`.
  Eingabe wird normalisiert (Grossbuchstaben, ohne Leerzeichen und Bindestriche).
- PBKDF2-SHA-256, 310000 Durchläufe, 16 Byte Salt, daraus AES-256-GCM mit 12 Byte IV. Salt und IV bei jedem Lauf neu.
- `daten/plan.enc.json`: `{ "v": 1, "salt": "<b64>", "iv": "<b64>", "daten": "<b64>" }`. Kein Klartext, auch kein Datum.
- Nur veröffentlichen, wenn sich der Klartext ohne `stand` geändert hat (Hash lokal in `privat/`).
