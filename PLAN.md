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
- F4: Keine Migrationsstrategie für Save-Versionen (M3 hat gezeigt: additive Felder brauchen
  keine Migration — Version bleibt 1; Punkt gilt ab jetzt «vor M4 nötig», Prestige erzwingt
  die Versions-Entscheidung)
- F5: Glue-Redundanzen in `main.js` (savedAt-Parsing, Listener)

### Nach Meilenstein 2 (kein Schritt)
- Reviewer prüft Meilenstein 2 gegen SPIEL.md → dann Stopp für Benutzertest.
- ERLEDIGT: Review «bestanden mit Anmerkungen», F1 (Tick-Cap) in 2.5 behoben, Benutzertest ok.

## Meilenstein 3: Upgrades und Sorten

Klick-Upgrades (je ×2), Produzenten-Boni bei 10/25/50 Stück (je ×2), und Sorten mit
Fantasienamen, die den Verkaufspreis erhöhen.

### Design-Entscheidungen (Lead — SPIEL.md nennt keine Preise; alle Werte in config.js)
- Klick-Upgrades sind Einmal-Käufe: «Bessere Papers» 50 $, «Flinke Finger» 500 $ —
  je ×2 Klickstärke (1 → 2 → 4 Blunts pro Klick).
- Produzenten-Boni sind AUTOMATISCH bei 10/25/50 Stück erreicht (kein Kauf):
  Rate des Produzenten ×2 je erreichter Stufe (max. ×8). UI zeigt den Fortschritt.
- Sorten sind Einmal-Käufe, je ×2 Verkaufspreis: «Blauer Samt» 500 $, «Sonnenschein» 5K $,
  «Mondwasser» 50K $, «Drachenhauch» 500K $ (1 $ → max. 16 $ pro Blunt).

### Schritte

- [x] **3.1 Upgrade-Logik (ohne DOM)**
  - Dateien: `src/logic/config.js`, `src/logic/state.js`, `src/logic/game.js`, `src/logic/save.js`
  - Ziel: Config-Definitionen (`CLICK_UPGRADES`, `PRODUCER_MILESTONES = [10, 25, 50]`,
    `SORTEN` mit Fantasienamen/Preisen); State bekommt gekaufte Upgrades;
    `clickPower(state)`, `salePrice(state)`, `bluntsPerSecond()` mit Stufen-Multiplikator;
    `buyUpgrade(state, id)` mit Geld-Check. serialize/deserialize erhalten die neuen Felder.
  - Test: `node --test` bleibt grün (bestehende Tests angepasst, wo Shape betroffen).

- [x] **3.2 Unit-Tests für Upgrade-Logik**
  - Dateien: `tests/upgrades.test.js`, ggf. `tests/save.test.js` ergänzen
  - Ziel: Klick ×2 stapelt; Stufen-Grenzen exakt (9/10, 24/25, 49/50 →Multiplier
    1/2/4/8); Verkaufspreis ×2^Sorten; buyUpgrade Erfolg/Misserfolg/doppelt/unbekannte id;
    Save-Round-Trip behält Upgrades; deserialize-Fallbacks für neue Felder.
  - Test: `node --test` grün.

- [x] **3.3 UI: Upgrade-Bereiche + Stufen-Badges**
  - Dateien: `src/ui/render.js`, `src/styles.css`, `tests/ui.smoke.test.js`
  - Ziel: Upgrade-Fläche mit Klick-Upgrades und Sorten (Name, Preis, Kaufbutton,
    «besitzt»-Zustand); Produzenten-Karten zeigen Stufen-Fortschritt
    («Nächste ×2 bei 10 Stück: 7/10») bzw. erreichte Badges; disabled wenn nicht bezahlbar.
  - Test: DOM-Stub-Tests (ui.smoke) ergänzt.

- [x] **3.4 Anbindung (main.js)**
  - Dateien: `src/main.js`
  - Ziel: onBuyUpgrade-Handler → `buyUpgrade` + `updateUI`; Node-Smoke um Upgrade-Demo
    erweitert; Node-Zweig bleibt storage-/DOM-frei.
  - Test: `node --test` grün; `node src/main.js` Exit 0.

- [x] **3.5 Tests grün + Meilenstein-Check**
  - Dateien: `tests/*.test.js`
  - Ziel: `node --test` vollständig grün, Meilenstein 3 komplett (Upgrades kaufbar,
    Stufen-Boni wirken, Sorten erhöhen Verkaufspreis, Saves enthalten Upgrades),
    PLAN.md abgehakt.
  - Test: `node --test` + Browser-Test.

### Backlog (Review Meilenstein 3, kosmetisch — für später)
- N31: `ownedUpgrades` deserialize ist all-or-nothing (serialize filtert per id) —
  Angleichungs-Entscheidung + Duplikate-Toleranz (`save.js:50-52` vs. `save.js:129-132`)
- N32: erreicht-Derivation der Stufen doppelt (`render.js:38` vs. `game.js:86`) —
  Helper `erreichteStufen(count)` aus game.js exportieren
- N33: Klickstärke ohne UI-Anzeige (Parallele zur Verkaufspreis-Zeile) — M5-Feinschliff
- N34: Test-Helfer (assertApprox, snapshot, FIXED_NOW) in drei Dateien dupliziert —
  `tests/helpers.js` extrahieren
- N35 (optional): `ALL_UPGRADES`-Export aus config.js statt zweifacher Union-Kenntnis
  (`save.js:26-29`, `game.js:38-44`)
- Bestätigt: M1-Punkt «Preisanzeige rundet» ab jetzt konkret erreichbar (49.996 $ zeigt
  «50 $», Button bleibt disabled) — bei M4-Balance ggf. priorisieren

### Nach Meilenstein 3 (kein Schritt)
- Reviewer prüft Meilenstein 3 gegen SPIEL.md → dann Stopp für Benutzertest.
- ERLEDIGT: Review «bestanden mit Anmerkungen» (keine kritischen/wichtigen Funde,
  N31–N35 im Backlog). Benutzertest: übersprungen — der Nutzer ging direkt auf
  Meilenstein 4 (implizite Freigabe).

## Meilenstein 4: Prestige «Neue Stadt»

SPIEL.md:24-27 — Ruf = floor(sqrt(insgesamt verdientes Geld / 1000000)), jeder Rufpunkt
gibt dauerhaft +10 % Einnahmen, Reset von Geld, Produzenten und Upgrades.

### Design-Entscheidungen (Lead — SPIEL.md nennt keine Details; alle Werte in config.js)
- **Basis «insgesamt verdientes Geld»:** neuer State-Feld `lifetimeMoney` — die Summe
  aller Einnahmen aus Auto-Verkauf (Produktion + Klicks), wächst in `update()`
  (und damit in `applyOffline`), wird NIE zurückgesetzt. `state.money` ist gekauftes
  Geld und daher keine taugliche Basis.
- **Ruf-Formel:** Gesamt-Ruf = floor(sqrt(lifetimeMoney / 1.000.000)).
  Prestige-Gewinn = Gesamt-Ruf − bereits besessener Ruf. Button erst aktiv ab
  Gewinn ≥ 1 (d. h. lifetimeMoney ≥ 1M).
- **Was Prestige zurücksetzt:** money → 0, producerCounts → alle 0, ownedUpgrades → [],
  Reservoir → 0. **Was bleibt:** reputation (akkumuliert dauerhaft), lifetimeMoney,
  bluntsTotal (Statistik, konsistent zu «wird nie zurückgesetzt» in state.js).
- **+10 % Einnahmen:** `PRESTIGE_BONUS = 0.1`; effektiver Verkaufspreis =
  salePrice(state) × (1 + 0.1 × Ruf) — gilt für JEDEN Auto-Verkauf (Klicks und
  Produktion). UI zeigt den effektiven Preis in der «Verkaufspreis»-Zeile plus
  Ruf-Anzeige («Ruf: 3 · +30 % Einnahmen»).
- **Save-Kompatibilität (Backlog F4):** Beide neuen Felder sind additiv mit Default 0
  (`reputation`, `lifetimeMoney`) → SAVE_VERSION bleibt 1, alte Saves laden mit Defaults.
  Versions-Erhöhung erst nötig, wenn je ein Feld ENTFÄLLT/geändert wird — im Code
  dokumentieren.
- **Zweistufige Bestätigung in der UI** (kein window.confirm — mobil unzuverlässig):
  Button «Neue Stadt gründen» zeigt den Gewinn an; nach erstem Klick wird daraus
  «Wirklich zurücksetzen?» mit Abbrechen-Option.

### Schritte

- [x] **4.1 Prestige-Logik (ohne DOM)**
  - Dateien: `src/logic/config.js`, `src/logic/state.js`, `src/logic/game.js`, `src/logic/save.js`
  - Ziel: Config (`PRESTIGE_DIVISOR = 1000000`, `PRESTIGE_BONUS = 0.1`,
    `PRESTIGE_NAME = 'Neue Stadt'`); State (`reputation: 0`, `lifetimeMoney: 0`);
    game.js: `lifetimeMoney`-Akkumulation im `update()`-Verkauf, effektiver Verkaufspreis
    mit Prestige-Multiplikator, `prestigeGain(state)`, `canPrestige(state)`,
    `prestige(state)` (Reset wie oben, nur bei Gewinn ≥ 1, sonst false + unverändert),
    `prestigeMultiplier(state)`; save.js: neue Felder in serialize/deserialize
    (additiv, Version bleibt 1, Kommentar zur Versions-Strategie).
  - Test: `node --test` bleibt grün (bestehende Tests ggf. minimal anpassen, Begründung).

- [x] **4.2 Unit-Tests für Prestige-Logik**
  - Dateien: `tests/prestige.test.js`, ggf. `tests/save.test.js` ergänzen
  - Ziel: lifetimeMoney wächst nur über Einnahmen (nicht über Käufe); Ruf-Formel exakt
    (1M → 1, 4M → 2, 9.999M → 3, floor-Verhalten); Gewinn = Delta; prestige-Reset
    vollständig (money/producerCounts/ownedUpgrades/blunts) aber reputation/lifetimeMoney/
    bluntsTotal bleiben; Prestige-Multiplikator auf Einnahmen (+10 %/Punkt, Klicks UND
    Produktion); canPrestige-Grenze (999.999 $ → false); applyOffline counted
    lifetimeMoney + Prestige-Wirkung; Save-Round-Trip behält reputation/lifetimeMoney;
    alter Save ohne Felder → 0.
  - Test: `node --test` grün.

- [x] **4.3 UI: Prestige-Bereich**
  - Dateien: `src/ui/render.js`, `src/styles.css`, `tests/ui.smoke.test.js`
  - Ziel: Eigenen Bereich «Neue Stadt» mit Ruf-Anzeige («Ruf: X · +Y % Einnahmen»),
    Gewinn-Vorschau («Beim Neustart: +Z Ruf»), Button mit zweistufiger Bestätigung
    (erster Klick → «Wirklich zurücksetzen?» + Abbrechen), disabled bei Gewinn < 1;
    «Verkaufspreis»-Zeile zeigt den effektiven Preis (inkl. Prestige). Keine
    Hardcodierung (Werte/Name aus config).
  - Test: DOM-Stub-Tests (ui.smoke) ergänzt.

- [x] **4.4 Anbindung (main.js)**
  - Dateien: `src/main.js`
  - Ziel: onPrestige-Handler (zweistufige UI-Logik) → `prestige(state)` + `updateUI`;
    Node-Smoke um Prestige-Demo erweitert (lifetimeMoney setzen → Prestige → Reset
    prüfen → Ruf-Wirkung auf Einnahmen); Node-Zweig bleibt storage-/DOM-frei.
  - Test: `node --test` grün; `node src/main.js` Exit 0.

- [x] **4.5 Tests grün + Meilenstein-Check**
  - Dateien: `tests/*.test.js`
  - Ziel: `node --test` vollständig grün, Meilenstein 4 komplett (Ruf-Formel,
    +10 %/Punkt, Reset-Umfang, Saves enthalten Prestige-Felder), PLAN.md abgehakt.
  - Test: `node --test` + Browser-Test.

- [x] **4.6 Review-Nacharbeit: Schwellwert-Hinweis + .stat-hint CSS**
  - Dateien: `src/ui/render.js`, `src/styles.css`, `tests/ui.smoke.test.js`
  - Ziel (Review-Befund 1, Wichtig): Der Fallback-Text bei `!canPrestige` leitet den
    Schwellwert aus `state.reputation` ab: «Verdiene insgesamt X $ Einnahmen für den
    nächsten Rufpunkt» mit X = (reputation+1)² × PRESTIGE_DIVISOR (formatiert).
    Aktuell: starr 1M — nach dem ersten Prestige (Gain 0 bei lifetimeMoney ≥ 1M)
    widersprüchlich.
  - Ziel (Review-Befund 2, Kosmetisch): CSS-Regel für `.stat-hint` (klein, gedämpft —
    Analog `.stat-label`), damit «inkl. +X % Ruf» die Stat-Hierarchie nicht stört.
  - Test: `node --test` grün; ui.smoke ergänzt (rep 2, Gain 0 → Hinweis zeigt «9M»).

### Backlog (Review Meilenstein 4, kosmetisch — für später)
- N41: F3 (Multi-Tab-LWW) durch Prestige verschärft — zweiter Tab kann reputation/
  lifetimeMoney eines Prestige überschreiben (Rollback); Priorität vor/mit M5
- N42: Reservoir beim Prestige ohne Vergütung zerstört (game.js:328) — M5-UX-Option:
  Vorwarnung im Bestätigungstext oder Auto-Verkauf vor Reset
- N43: Keine Plausibilitätsobergrenze für Prestige-Felder in deserialize
  (reputation: 1e308 durchgelassen; konsistent zur money-Behandlung) — optional

### Nach Meilenstein 4 (kein Schritt)
- Reviewer prüft Meilenstein 4 gegen SPIEL.md → dann Stopp für Benutzertest.
- ERLEDIGT: Review «bestanden mit Anmerkungen», Wichtig-Befund (Schwellwert-Text) in
  4.6 behoben. Benutzertest: übersprungen — der Nutzer ging direkt auf Meilenstein 5
  (implizite Freigabe).

## Meilenstein 5: Animationen, Erfolge, Feinschliff

SPIEL.md nennt nur das Stichwort — die Details sind Design-Entscheidungen (Lead).
Aufräumen des Backlogs: M1-Kosmetik, N31–N43, F2/F3/F5.

### Design-Entscheidungen (Lead — alle Werte in config.js)
- **Erfolge (10 Stück):** Datengetrieben in config (`ACHIEVEMENTS` je id/name/desc +
  Prüftyp/Ziel): «Der erste Zug» (1 Blunt), «Händig gedreht» (100), «Blunt-Veteran»
  (1000), «Nicht mehr allein» (1 Produzent), «Crew gestartet» (25 Produzenten),
  «Blunt-Imperium» (1 Fabrik), «Erstes Upgrade» (1 Upgrade/Sorte), «Sommelier»
  (alle Sorten), «Erste Million» (1M lifetimeMoney), «Neuanfang» (Ruf 1).
  Prüf-Funktionen in NEUEM Modul `src/logic/achievements.js` (rein, DOM-frei);
  State-Feld `unlockedAchievements: []` (additiv, Save-Default []); Aufruf von
  `checkAchievements(state)` im main.js-Tick + einmal beim Laden ( NICHT in update(),
  damit Logik-Tests unverändert bleiben); neue Freischaltungen → Toast.
- **Toast-System:** eine Komponente in render.js, Warteschlange (neuester zuerst),
  Auto-Verschwinden nach ~4 s; geteilt für Erfolgs-Freischaltungen UND
  Offline-Ertrag.
- **Offline-Toast:** Beim Laden, wenn `applyOffline` Erlös brachte → «Während du weg
  warst: +X $»; Erlös via lifetimeMoney-Differenz in main.js (keine API-Änderung an
  save.js nötig).
- **Animationen:** nur transform/opacity (Klick-Puls am Blunt, Stat-Pop bei Änderung,
  Toast slide-in); `@media (prefers-reduced-motion: reduce)` schaltet ab; die
  «keine Animationen (M5)»-Kommentare in styles.css aktualisieren.
- **Cleanup-Entscheidungen:** N31 ownedUpgrades-Deserialize per-id-Rettung +
  Duplikat-Toleranz; F2 ungültiges `savedAt` rettet State (savedAt → jetzt,
  KEINE Offline-Nachzahlung — sonst wäre Manipulation auf 0 ein 8h-Bonus; kein
  Total-Fallback — nur strukturelle Korruption/falsche Version fällt auf
  initialState()); N43 alle Zahl-Felder in deserialize auf
  Number.MAX_SAFE_INTEGER geclamped; Kauf-Check mit Epsilon (config
  `PURCHASE_EPSILON = 1e-9`) — Anzeige und Check stimmen überein; N33 Stats-Zeile
  «Klickstärke»; N42 Prestige-Bestätigungstext warnt vor Verfall (kein Auto-Verkauf);
  F3/N41 Multi-Tab: `storage`-Event → State durch neueren Fremdsave ersetzen
  (keine Offline-Verrechnung — der andere Tab läuft); F5 Glue-Redundanzen in
  main.js bündeln.

### Schritte

- [x] **5.1 Erfolgs-Logik (ohne DOM)**
  - Dateien: `src/logic/config.js`, `src/logic/state.js`, `src/logic/achievements.js` (NEU),
    `src/logic/save.js`
  - Ziel: Config-Liste `ACHIEVEMENTS` (10 Einträge, Datengetrieben); achievements.js mit
    `checkAchievements(state)` → gibt neu freigeschaltete ids zurück, markiert in
    `state.unlockedAchievements`; State-Feld (additiv); serialize/deserialize mit
    per-id-Validierung + Dedup.
  - Test: `node --test` bleibt grün (bestehende Tests ggf. minimal anpassen, Begründung).

- [x] **5.2 Erfolgs-Unit-Tests**
  - Dateien: `tests/achievements.test.js` (NEU), ggf. `tests/save.test.js` ergänzen
  - Ziel: Jeder Prüftyp (bluntsTotal, produzentenGesamt, produzentId, upgradesAnzahl,
    sortenAlle, lifetimeMoney, reputation) mit Grenzwerten; idempotent (kein
    Doppel-Freischalten); Reihenfolge stabil (config); Save-Round-Trip + Altsave-Default
    [] + Manipulation (unbekannte ids/Duplikate).
  - Test: `node --test` grün.

- [x] **5.3 Toast-System + Erfolge-UI + Offline-Toast**
  - Dateien: `src/ui/render.js`, `src/styles.css`, `src/main.js`, `tests/ui.smoke.test.js`
  - Ziel: Toast-Komponente (Warteschlange, Auto-Verschwinden) in render.js;
    Erfolge-Panel («Erfolge X/10», Liste mit ✓/gesperrt, Namen/Beschreibungen aus
    config); main.js: `checkAchievements` im Tick + beim Laden, neue Freischaltungen →
    Toast; Offline-Ertrag beim Laden → Willkommens-Toast (lifetimeMoney-Differenz);
    Klick-/Kauf-Handler unverändert.
  - Test: DOM-Stub-Tests (ui.smoke) ergänzt.

- [x] **5.4 Animationen**
  - Dateien: `src/styles.css`, ggf. `src/ui/render.js` (Klassen-Toggles)
  - Ziel: CSS-Keyframes (Klick-Puls, Stat-Pop, Toast slide-in/fade); nur
    transform/opacity; `prefers-reduced-motion`-Fallback; «keine Animationen»-
    Kommentare aktualisieren; keine Logik-Änderung.
  - Mini-Fix (Tester-Beobachtung 5.3): Panel-Zähler «Erfolge X/10» hinkt dem
    Freischalt-Toast einen Tick (≤ 250 ms) hinterher — checkAchievements und
    updateUI so anordnen, dass Zähler und Toast im selben Tick synchron sind.
  - Test: statisch geprüft (Tester); Browser-Manualtest gehört dem Benutzer.

- [x] **5.5 Save-/Logik-Robustheit + Cleanup**
  - Dateien: `src/logic/{save,game,config,format}.js`, `tests/**` (inkl. NEU
    `tests/helpers.js` für N34)
  - Ziel: N31 (ownedUpgrades per-id-Rettung + Dedup), F2 (savedAt-Korruption rettet
    State), N43 (Zahl-Cap MAX_SAFE_INTEGER), Epsilon-Kaufchecks (`PURCHASE_EPSILON`
    in config, buy/buyUpgrade), N32 (`erreichteStufen(count)`-Export aus game.js —
    die Umnahme in render.js folgt in 5.6), N35 (`ALL_UPGRADES`
    aus config), N34 (Test-Helfer extrahiert).
  - Test: `node --test` grün; neue Robustheits-Tests (F2-Rettung, Epsilon-Grenze,
    Cap-Clamp, Dedup).

- [x] **5.6 UI-/Format-Cleanup + Multi-Tab**
  - Dateien: `src/ui/render.js`, `src/logic/format.js`, `src/main.js`,
    `src/styles.css`, `tests/**`
  - Ziel: N32-Umnahme (render.js nutzt `erreichteStufen` aus game.js statt
   duplikater Stufen-Logik); N44 (Tester-Befund 5.4): Toast-Container kann auf
    schmalen Screens den Seitenboden überdecken — `#app` padding-bottom an
    Toast-Footprint anpassen; N33 Stats-Zeile «Klickstärke» (clickPower formatiert); M1-Kosmetik:
    «1 Blunt/s»-Singular, trimZeros «-0»-Guard, veralteter Placeholder-Kommentar
    entfernen; N42 Prestige-Bestätigung warnt vor Verfall (Text, kein Auto-Verkauf);
    F3/N41 `storage`-Event-Listener (State-Sync aus fremdem Tab, neuere savedAt);
    F5 Glue-Redundanzen in main.js bündeln + `savedAt`-Plausibilitätsprüfung
    (nur 0 < savedAt ≤ jetzt zählt, sonst 0 s Offline-Fenster — schließt die
    dokumentierte Restkante aus 5.5: manipuliertes savedAt 0/negativ gewährt
    sonst das Cap-Fenster).
  - Test: DOM-Stub-Tests ergänzt (Toast-Texte, Singular, Prestige-Warnung,
    Multi-Tab-Sync, savedAt-Plausibilität).

- [x] **5.7 Tests grün + Meilenstein-Check**
  - Dateien: `tests/*.test.js`
  - Ziel: `node --test` vollständig grün, Meilenstein 5 komplett (Erfolge freischaltbar
    + sichtbar, Toasts, Animationen ohne Reduced-Motion-Verstoß, Backlog abgearbeitet),
    PLAN.md abgehakt.
  - Test: `node --test` + Browser-Test.

- [x] **5.8 Review-Nacharbeit: Epsilon-UI-Guard + Verfall-Singular**
  - Dateien: `src/ui/render.js`, `tests/ui.smoke.test.js`
  - Ziel (Review-Befund 1, Wichtig): Kauf-Button-Disabled-Logik nutzt `PURCHASE_EPSILON`
    (render.js:699 Producer-Zeile, :712 Upgrade-Zeile — nur der Nicht-owned-Zweig),
    damit UI und `buy()`/`buyUpgrade()`-Check (game.js:187/:218) deckungsgleich sind.
    Test: money knapp unter dem Preis (innerhalb Epsilon) → Button aktiv.
  - Ziel (Review-Befund 2, Kosmetisch): Verfall-Warnung (render.js:754) nutzt
    `bluntsText()` — «1 unverkaufter Blunt verfällt.» statt «1 unverkaufte Blunts
    verfallen». Grammatik Singular/Plural korrekt (Anzeigetext-Regel wie M1a).
  - Test: `node --test` grün.

### Backlog (Review Meilenstein 5 — für später)
- N45: Multi-Tab-Gleichstand: zwei Tabs schreiben in derselben Millisekunde → zweiter
  Tab verwirft eigenen Stand stillschweigend (main.js:227-243, dokumentierte Randkante
  mit Ping-Pong-Argument — kein Handlungsbedarf außer Awareness)
- N46: Toast-Stapel bei simultanen Freischaltungen (bis 10 + Offline-Toast) kann auf
  schmalen Viewports hoch ragen — im Browser-Test visuell verifizieren, ggf. Deckel
  auf max. 3 sichtbare Toasts

### Nach Meilenstein 5 (kein Schritt)
- Reviewer prüft Meilenstein 5 gegen SPIEL.md → dann Stopp für Benutzertest.
- ERLEDIGT: Tester-Abnahme 5.6/5.7 — Teil A 8/8 OK, E2E-Zyklus exakt
  (Erfolge-Kette bis 6/10 im Szenario, Save-Round-Trip behält Erfolge),
  Backlog M1/N31-N44/F2/F3/F5 nachgewiesen abgearbeitet; 240/240 Tests grün.
- ERLEDIGT: Review «bestanden mit Anmerkungen» — Wichtig-Befund 1 (Epsilon-UI-Guard)
  und Kosmetik-Befund 2 (Verfall-Singular) in 5.8 behoben (faa617e) und vom Tester
  verifiziert (6/6 OK; 5474-Paare-Sweep ohne Divergenz, Kaufketten + ULP-Grenzfälle,
  242/242 Tests); Befunde 3-4 → Backlog N45/N46.
- **MEILENSTEIN 5 KOMPLETT — damit ist das Spiel nach SPIEL.md-Fahrplan
  feature-vollstaendig (M1 Kernschleife, M2 Speichern, M3 Upgrades, M4 Prestige,
  M5 Animationen/Erfolge/Feinschliff).** Benutzertest (Browser) steht aus.