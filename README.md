# Rollentrainer

Web-App für Rollentraining auf einer Wahoo KICKR (oder jeder Rolle mit Bluetooth FTMS). Läuft auf dem iPhone in
Bluefy und am Mac in Chrome. Kein Build, keine Abhängigkeiten, keine fremden Server. Der Trainingsplan liegt nur
verschlüsselt im Repo, Format und Zuständigkeiten stehen in [docs/datenformat.md](docs/datenformat.md).

## Einrichten auf dem iPhone

1. **Bluefy – Web BLE Browser** aus dem App Store laden und Bluetooth erlauben. Safari und Chrome können auf dem
   iPhone kein Web Bluetooth.
2. In Bluefy die Adresse der App öffnen und als Lesezeichen ablegen.
3. **Einstellungen > Code**: den 20-stelligen Code eingeben. Er steht am Mac in der Schlüsselbundverwaltung unter
   `rollentrainer`. Groß- und Kleinschreibung, Leerzeichen und Striche sind egal.
4. **Einstellungen > Bildschirm wachhalten > Wachhalten testen** einmal ausführen (siehe unten).

Reserve am Mac: dieselbe Adresse in Chrome öffnen, Code ebenfalls einmal eingeben.

## Fahren

1. Rolle einstecken und kurz antreten, damit sie aufwacht. Zwift, Wahoo-App und Ähnliches schließen.
2. Am Garmin Edge die Rolle nur als Sensor nutzen, nicht vom Edge steuern lassen. Zwei Geräte, die gleichzeitig
   Zielwatt setzen, arbeiten gegeneinander.
3. Training wählen, bei Bedarf Wiederholungen, Blöcke und Offset einstellen, **Rolle verbinden**, **Start**.

| Knopf | Wirkung |
|---|---|
| −5 / +5 | Offset ab jetzt für alle restlichen Belastungen, nie für Pause, Ein- und Ausrollen. Dort steht „Ab Belastung“ über den Knöpfen |
| −25 / +25 | erscheint bei kurzen Sprints (im Sprint und in der Pause davor), verstellt nur die Sprints |
| −1 / +1 | Wiederholungen im laufenden und in allen folgenden Blöcken. In der Blockpause gilt der nächste Block |
| Block − / + | letzten noch nicht begonnenen Block entfernen, bzw. einen samt Pause anhängen |
| GA | nach Rückfrage: restliche Intervalle werden zu GA (60 % FTP) in der verbleibenden Zeit, mindestens 10 min, das Ausrollen bleibt. −5 / +5 beginnt dort bei null, rechts −10 / +10 min |
| −10 / +10 | beim Ausrollen: in 10-min-Schritten verlängern. Die Rampe läuft wie geplant, danach bleibt der letzte Wert |
| Überspringen | nur den laufenden Schritt, also z. B. die 30 s oder das Einrollen |
| Pause | hält an und nimmt die Last herunter. Dort liegen auch Weiter und Beenden |
| Tipp auf den Verlauf | wechselt zwischen ganzem Training und 10-Minuten-Ausschnitt |

- **Auto-Pause** nach 5 s ohne Treten, weiter beim Lostreten. In den ersten 10 s nach dem Start greift sie nicht.
- **Verbindung weg:** Die Leiste oben wird gelb, das Training läuft weiter, die App verbindet sich von selbst neu und
  setzt den aktuellen Zielwert. Gelingt das nicht, öffnet ein Tipp auf die Leiste die Geräteauswahl.
- **Abschnitte ohne ERG** (20-min-Test): Aus −5 / +5 wird der Widerstand in 2-%-Stufen.
- **Neu geladen oder abgestürzt:** Der Startbildschirm bietet das Fortsetzen an. Danach Rolle verbinden und Weiter.
- Nach dem Training kopiert ein Knopf die Zusammenfassung für den Coach. Der Verlauf liegt nur auf dem Gerät.

## Fassung ohne Coach

`freunde/index.html` lädt dieselbe App mit `data-fassung="freunde"`: ohne Plan, ohne Code, mit eigener FTP, eigenem
Speicher (`rollentrainer.freunde.`), Erklärung je Trainingsgruppe und Hilfeseite. Auf Android läuft sie in Chrome, auf
dem iPhone in Bluefy. Der FTP-Test (`src/ftp-test.js`) rechnet 95 % des 20-min-Durchschnitts aus und übernimmt den Wert
auf Tipp. Er gilt nur, wenn die 20 min voll gefahren sind und mindestens 95 % der Wattwerte ankamen.

## Trainings

Die Bibliothek unter dem Wochenplan speist sich aus zwei Quellen: dem verschlüsselten Coach-Plan und den eingebauten
Trainings in `src/bibliothek.js`. Bei gleichem Namen gilt die Fassung des Coachs. Die eingebauten sind auch in der Demo
und ohne Code zu sehen, zum Fahren reicht dann eine von Hand eingetragene FTP. Neue Formate dort in Prozent der FTP
ergänzen, nichts Persönliches: Die Datei ist öffentlich.

## Bildschirm wachhalten

Die App fordert den Wake Lock des Browsers an und ruft in Bluefy zusätzlich `setScreenDimEnabled` auf. Was der
Parameter bedeutet, dokumentiert Bluefy nicht: Die Versionshinweise zu 3.8.1 nennen nur den Zweck („prevent the
device from sleep"). Im Netz stehen beide Lesarten. Für `true` = wach sprechen das Feldprojekt
[kallanreed/mesh-map](https://github.com/kallanreed/mesh-map) (ausdrücklicher Kommentar) und der Hersteller-Code in
[liadav/open420](https://github.com/liadav/open420). `false` findet sich in Projekten, die es selbst als ungeprüft
bezeichnen. Voreingestellt ist `true`.

So prüfst du es: iOS-Einstellungen, Anzeige, Automatische Sperre auf 30 Sekunden. In der App den Test starten und das
Handy zwei Minuten liegen lassen. Geht der Bildschirm aus, steht danach die Zeit da: Bluefy-Variante umstellen und
noch einmal testen. Hilft beides nicht, die automatische Sperre für das Training auf „Nie" stellen.

## Plan veröffentlichen (am Mac)

```bash
node tools/veroeffentlichen.mjs <pfad-zu-plan.json> --dry-run
```

```bash
node tools/veroeffentlichen.mjs <pfad-zu-plan.json>
```

- Prüft, verschlüsselt, committet nur `daten/plan.enc.json` und pusht. Exit 0 = veröffentlicht oder unverändert,
  1 = ungültiges Format, 2 = Push oder Schlüssel fehlgeschlagen.
- Liegen lokale Commits mit anderen Dateien ungepusht vor, bricht es mit Exit 2 ab, statt sie mitzunehmen.
- Der Code entsteht einmalig mit `node tools/code-anlegen.mjs`. Er wird nie ausgegeben und nie überschrieben.
- Nach einem Codewechsel `privat/veroeffentlicht.json` löschen, damit der unveränderte Plan neu verschlüsselt wird.

## Entwickeln

```bash
npm test
```

```bash
npm start
```

Danach `http://127.0.0.1:8123/?demo=1` öffnen: Beispielplan und simulierte Rolle. Die schwarze Leiste stellt Zeitraffer,
Treten und Verbindungsabbruch, `&leiste=0` blendet sie aus.

| Datei | Aufgabe |
|---|---|
| `src/engine.js` | Trainingslogik, ohne DOM und Bluetooth |
| `src/trainer-ftms.js`, `src/trainer-treiber.js`, `src/ftms-protokoll.js` | Verbindung, Befehlsfolge, Bytes. FTMS, als Reserve das ältere Wahoo-Merkmal |
| `src/trainer-simulator.js` | Rolle für den Demomodus |
| `src/bibliothek.js` | Eingebaute Trainings in Prozent der FTP |
| `src/freunde-inhalt.js`, `src/ftp-test.js`, `src/geraet.js` | Fassung ohne Coach: Texte, FTP-Test, Gerätehinweise |
| `src/format.js`, `src/krypto.js` | Prüfung und Verschlüsselung, von App und Werkzeugen genutzt |
| `src/ui/` | Bildschirme |
| `sw.js` | App-Hülle ohne Netz, holt immer zuerst die neueste Fassung |
