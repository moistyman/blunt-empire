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

- [ ] **1.2 Spiel-Logik (ohne DOM)**
  - Dateien: `src/logic/state.js`, `src/logic/game.js`
  - Ziel: Zustand (Geld, Blunts, Produzenten-Anzahl), `klicken()`, `kaufe(id)` mit Preis
    × 1.15 pro Kauf, `update(vergangeneSekunden)` rechnet Produktion und Verkauf auf
    Zeitbasis (nicht pro Frame). Kein DOM-Zugriff in `src/logic`.
  - Test: `npm test` — Unit-Tests für Klick (+1 Blunt), Verkauf, Kauf (Preis steigt 1.15×),
    Produktion über Zeit.

- [ ] **1.3 Zahlenformat**
  - Dateien: `src/logic/format.js`, `tests/format.test.js`
  - Ziel: Große Zahlen als `1.2K`, `3.4M`, `5.6B` (und darunter normal, z. B. `950`).
  - Test: `npm test` — Format-Tests für alle Stufen (K, M, B).

- [ ] **1.4 UI: Anzeige + Kaufbuttons**
  - Dateien: `src/ui/render.js`, `index.html`, `src/styles.css`
  - Ziel: Grosser Klick-Blunt, Anzeige Geld + Blunts/s, Liste der zwei Produzenten mit
    Name, Preis, Anzahl und Kaufbutton; Buttons zeigen Kosten, grau wenn nicht bezahlbar.
    DOM-Zugriff nur in `src/ui`.
  - Test: Manuell im Browser: Klick erhöht Blunt-Anzahl, Anzeige aktualisiert sich.

- [ ] **1.5 Anbindung + Spielschleife**
  - Dateien: `src/main.js`
  - Ziel: Klick-Events und Kaufbuttons rufen die Logik auf; Tick (z. B. alle 250 ms)
    ruft `update()` mit vergangener Zeit auf; UI wird nach jedem Tick neu gezeichnet.
  - Test: Manuell im Browser: Blunt-Anzahl steigt auch ohne Klicks, Kauf von «Kumpel am
    Tisch» möglich, danach laufen 0.1 Blunts/s und Geld wächst.

- [ ] **1.6 Tests grün + Meilenstein-Check**
  - Dateien: `tests/*.test.js`
  - Ziel: `npm test` vollständig grün, Kernschleife vollständig spielbar, PLAN.md abgehakt.
  - Test: `npm test` + Browser-Test (Handy-Größe prüfen).

### Nach Meilenstein 1 (kein Schritt)
- Reviewer prüft Meilenstein 1 gegen SPIEL.md → dann Stopp für Benutzertest.