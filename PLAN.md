# PLAN — Blunt Empire

## Meilenstein 1: Klicken, Geld, erste zwei Produzenten, Anzeige

Kernschleife: Grosser Blunt anklickbar (+1 gedreht), Blunts werden automatisch zu 1 $ verkauft,
Geld kauft die ersten zwei Produzenten (Kumpel am Tisch, Drehmaschine), alles sichtbar.

### Schritte

- [x] **1.1 Projektgerüst + Konfiguration**
  - Dateien: `index.html`, `src/main.js`, `src/styles.css`, `src/logic/config.js`
  - Ziel: ES-Module ohne Build-Tools, Start über `index.html`; alle Spielwerte (Klickstärke,
    Verkaufspreis 1 $, Produzenten «Kumpel am Tisch» 10 $ / 0.1 per s und «Drehmaschine»
    120 $ / 1 per s, Preisfaktor 1.15) in `config.js`. Mobile Viewport.
  - Test: `index.html` im Browser lädt, Konsole ohne Fehler; `node -e "import('./src/logic/config.js').then(m => console.log(m))"` zeigt die Werte.

- [x] **1.2 Spiel-Logik (ohne DOM)**
  - Dateien: `src/logic/state.js`, `src/logic/game.js`
  - Ziel: Zustand (Geld, Blunts, Produzenten-Anzahl), `klicken()`, `kaufe(id)` mit Preis
    × 1.15 pro Kauf, `update(vergangeneSekunden)` rechnet Produktion und Verkauf auf
    Zeitbasis (nicht pro Frame). Kein DOM-Zugriff in `src/logic`.
  - Test: `npm test` — Unit-Tests für Klick (+1 Blunt), Verkauf, Kauf (Preis steigt 1.15×),
    Produktion über Zeit.

- [x] **1.3 Zahlenformat**
  - Dateien: `src/logic/format.js`, `tests/format.test.js`
  - Ziel: Große Zahlen als `1.2K`, `3.4M`, `5.6B` (und darunter normal, z. B. `950`).
  - Test: `npm test` — Format-Tests für alle Stufen (K, M, B).

- [x] **1.4 UI: Anzeige + Kaufbuttons**
  - Dateien: `src/ui/render.js`, `index.html`, `src/styles.css`
  - Ziel: Grosser Klick-Blunt, Anzeige Geld + Blunts/s, Liste der zwei Produzenten mit
    Name, Preis, Anzahl und Kaufbutton; Buttons zeigen Kosten, grau wenn nicht bezahlbar.
    DOM-Zugriff nur in `src/ui`.
  - Test: Manuell im Browser: Klick erhöht Blunt-Anzahl, Anzeige aktualisiert sich.

- [x] **1.5 Anbindung + Spielschleife**
  - Dateien: `src/main.js`
  - Ziel: Klick-Events und Kaufbuttons rufen die Logik auf; Tick (z. B. alle 250 ms)
    ruft `update()` mit vergangener Zeit auf; UI wird nach jedem Tick neu gezeichnet.
  - Test: Manuell im Browser: Blunt-Anzahl steigt auch ohne Klicks, Kauf von «Kumpel am
    Tisch» möglich, danach laufen 0.1 Blunts/s und Geld wächst.

- [x] **1.6 Tests grün + Meilenstein-Check**
  - Dateien: `tests/*.test.js`
  - Ziel: `npm test` vollständig grün, Kernschleife vollständig spielbar, PLAN.md abgehakt.
  - Test: `npm test` + Browser-Test (Handy-Größe prüfen).

- [x] **1.7 Review-Nacharbeit: kumulative Blunts-Anzeige**
  - Dateien: `src/logic/state.js`, `src/logic/game.js`, `src/ui/render.js`, `tests/game.test.js`, `tests/ui.smoke.test.js`
  - Ziel: State bekommt einen kumulativen Zähler «insgesamt gedreht»; die UI zeigt diese
    Summe statt des Reservoirs (Reservoir bleibt intern für denAuto-Verkauf).
  - Test: `node --test` grün (bestehende Tests angepasst + neue für den Zähler).

### Backlog (Review Meilenstein 1, kosmetisch — für später)
- Preisanzeige rundet, Kauf-Check nutzt volle Floats (ab Meilenstein 3 relevant)
- `format.js`: trimZeros-Regex fragil, «-0» möglich
- «1 Blunts/s» → Singular
- Veralteter Kommentar `render.js:61` (Placeholder)

### Nach Meilenstein 1 (kein Schritt)
- Reviewer prüft Meilenstein 1 gegen SPIEL.md → dann Stopp für Benutzertest.
- ERLEDIGT: Review «bestanden mit Anmerkungen», Befund 1 in Schritt 1.7 behoben.

## Meilenstein 2: Alle Produzenten, Speichern, Offline-Ertrag

Die übrigen drei Produzenten (Growbox, Gewächshaus, Blunt-Fabrik), Autosave alle 10 s in
localStorage, beim Laden Offline-Ertrag bis max. 8 h.

### Schritte

- [x] **2.1 Alle fünf Produzenten in der Konfiguration**
  - Dateien: `src/logic/config.js` (ggf. `tests/ui.smoke.test.js` anpassen)
  - Ziel: Drei neue Einträge: Growbox (1400 $, 9/s), Gewächshaus (16000 $, 60/s),
    Blunt-Fabrik (200000 $, 500/s) — Werte exakt aus SPIEL.md. Logik/UI leiten alles aus
    `PRODUCERS` ab (keine Hardcodierungen in game.js/render.js).
  - Test: Config-Import zeigt 5 Produzenten; `node --test` grün; UI-Stub zeigt 5 Karten.

- [x] **2.2 Save-/Load-Logik (rein, ohne DOM)**
  - Dateien: `src/logic/save.js`, `tests/save.test.js`
  - Ziel: `SAVE_VERSION`, `serialize(state)` (JSON inkl. Zeitstempel), `deserialize(json)`
    (validiert; korrupt/falsche Version → `initialState()`), `applyOffline(state, sekunden)`
    mit Cap 8 h (28800 s): Produktion zu aktuellem bps, Auto-Verkauf zu SELL_PRICE_BASE,
    zählt auf bluntsTotal. Kein localStorage in src/logic — reine Funktionen.
  - Test: `node --test` — Serialisierungsrunde, Korruption, Version mismatch, Cap 8 h,
    negative/NaN-Zeiten.

- [x] **2.3 Browser-Anbindung: Autosave + Offline beim Laden**
  - Dateien: `src/main.js` (Storage-Glue; DOM/localStorage nur hier und in src/ui)
  - Ziel: Save alle 10 s in localStorage + beim `pagehide`; beim Start: Save laden →
    deserialize → vergangene Zeit ermitteln → `applyOffline` → Tick starten.
    Node-Zweig (Smoke) läuft weiterhin ohne Fehler und ohne Storage.
  - Test: Statisch geprüft (Tester); Browser-Manualtest gehört dem Benutzer.

- [x] **2.4 Tests grün + Meilenstein-Check**
  - Dateien: `tests/*.test.js`
  - Ziel: `node --test` vollständig grün, Meilenstein 2 komplett (5 Produzenten kaufbar,
    Speichern/Load, Offline-Cap), PLAN.md abgehakt.
  - Test: `node --test` + Browser-Test.

- [x] **2.5 Review-Nacharbeit: Tick-Delta deckeln (8 h)**
  - Datei: `src/main.js`
  - Ziel: Vergangene Sekunden pro Tick werden vor `update()` auf `OFFLINE_CAP_SECONDS`
    (aus config) gedeckelt — ein eingefrorener Tab darf nicht mehr einbringen als der
    Offline-Cap beim Neuladen. Entscheidung im Kommentar dokumentieren.
  - Test: `node --test` grün; statische Verifikation; Browser-Manualtest gehört dem Benutzer.

### Backlog (Review Meilenstein 2, kosmetisch — für später)
- F2: Korruptes `savedAt` verwirrt ansonsten rettbaren State (`save.js:95-97`)
- F3: Multi-Tab: letzter Save gewinnt (LWW) — für M2 akzeptabel, später prüfen
- F4: Keine Migrationsstrategie für Save-Versionen (vor M3 nötig)
- F5: Glue-Redundanzen in `main.js` (savedAt-Parsing, Listener)

### Nach Meilenstein 2 (kein Schritt)
- Reviewer prüft Meilenstein 2 gegen SPIEL.md → dann Stopp für Benutzertest.