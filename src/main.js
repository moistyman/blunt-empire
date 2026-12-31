// Einstiegspunkt (ES-Module, ohne Build-Tools).
// DOM-/Storage-Zugriff nur hier und in src/ui/render.js — src/logic bleibt
// DOM- und Storage-frei.
// - Browser (index.html): UI aufbauen, mit der Logik verdrahten, per
//   Spielschleife (Schritt 1.5) ticken sowie Speichern/Laden (Schritt 2.3):
//   Save laden -> Offline-Ertrag -> Autosave alle 10 s + bei pagehide/hidden.
// - Node (node src/main.js): Smoke-Test der reinen Logik, kein DOM, kein
//   Storage, kein Tick.

import { initialState } from './logic/state.js';
import { click, buy, update, producerPrice, bluntsPerSecond, buyUpgrade, clickPower, salePrice, prestige, canPrestige, prestigeGain, prestigeMultiplier } from './logic/game.js';
import { checkAchievements } from './logic/achievements.js';
import { formatNumber } from './logic/format.js';
import { OFFLINE_CAP_SECONDS } from './logic/config.js';
import { serialize, deserialize, applyOffline } from './logic/save.js';
import { buildUI, updateUI, zeigeToast, erfolgToastText, offlineToastText } from './ui/render.js';

if (typeof document !== 'undefined') {
  // --- Browser-Zweig ---

  // UI-/Browser-Timing- und Storage-Konstanten (Schritt 2.3) — bewusst hier und
  // nicht in src/logic/config.js: das sind Browser-/UI-Belange, keine Spielwerte.
  const SAVE_KEY = 'bluntEmpireSave';      // localStorage-Key für den Spielstand
  const AUTOSAVE_INTERVALL_MS = 10_000;    // Autosave alle 10 s (SPIEL.md)

  let storageWarned = false;
  // localStorage darf das Spiel nie crashen (Private Mode, Quota, Deaktivierung):
  // Stillschweigenscheitern, einmalige Warnung in der Konsole.
  function warnStorageFehler(fehler) {
    if (!storageWarned) {
      storageWarned = true;
      console.warn('Blunt Empire: localStorage nicht verfügbar — Spielstand wird nicht gespeichert.', fehler);
    }
  }

  /** Liest den rohen Save-String aus dem localStorage; null bei keinem/kaputtem/gesperrtem Zugriff. */
  function liesSave() {
    try {
      return localStorage.getItem(SAVE_KEY);
    } catch (fehler) {
      warnStorageFehler(fehler);
      return null;
    }
  }

  // Multi-Tab-Sync-Tracking (Schritt 5.6, F3/N41): Referenz-Zeitstempel fuer
  // die Adoptions-Entscheidung im storage-Listener unten.
  //   - letzterEigenerAutosave: Zeitpunkt des letzten EIGENEN Schreibtens in
  //     diesen Key (nur bei erfolgreichem setItem nachgezogen — ein
  //     fehlgeschlagener Write wurde von keinem fremden Tab gesehen);
  //   - stateSavedAt: savedAt des Saves, aus dem der AKTUELLE State stammt
  //     (beim Laden gesetzt, bei jeder Adoption nachgezogen).
  // Adoptiert wird nur bei STRENG neuer fremder savedAt gegen beide Werte.
  let letzterEigenerAutosave = 0;
  let stateSavedAt = 0;

  /** Schreibt den aktuellen State in den localStorage (savedAt = jetzt). */
  function speichere(state) {
    const jetzt = Date.now();
    try {
      localStorage.setItem(SAVE_KEY, serialize(state, jetzt));
      letzterEigenerAutosave = jetzt; // Multi-Tab-Tracking: nur erfolgreiche Writes zaehlen
    } catch (fehler) {
      warnStorageFehler(fehler);
    }
  }

  /**
   * Liest savedAt aus einem rohen Save-String (Schritt 5.6, F5-Buendelung:
   * geteilt fuer Start-Laden UND storage-Listener — kein doppelter
   * Parse-Guard mehr). JSON-Kaputt oder fehlendes/ungültiges savedAt (keine endliche
   * Zahl) -> null; der State-Fallback kommt dabei NICHT aus dieser Funktion
   * (deserialize liefert ihn, Schritt 5.5/F2) — hier geht es nur um den
   * Zeitstempel.
   *
   * @param {string} rohSave Save-String (localStorage-Wert oder newValue eines storage-Events)
   * @returns {number|null} numerisch gueltiges savedAt oder null
   */
  function savedAtAusRohSave(rohSave) {
    try {
      const savedAt = JSON.parse(rohSave).savedAt;
      return typeof savedAt === 'number' && Number.isFinite(savedAt) ? savedAt : null;
    } catch {
      return null;
    }
  }

  /**
   * Offline-Fenster in Sekunden aus savedAt (Schritt 5.6, F5-Buendelung +
   * Plausibilitaets-Guard — schliesst die dokumentierte 5.5-Restkante): nur
   * 0 < savedAt <= jetzt zaehlt als vergangene Zeit, alles andere (0,
   * negativ, Zukunft, null/NaN) -> 0 Sekunden. Vor 5.6 gewaehrte eine
   * Manipulation auf savedAt = 0/negativ ein Cap-Fenster (8 h Bonus) — der
   * bisherige typeof/finite-Guard liess numerisch gueltige, unsinnige Werte
   * durch. Zukunft (savedAt > jetzt) waere ein negatives Fenster und lief
   * bisher ohnehin ins applyOffline-No-op — hier jetzt explizit 0.
   *
   * @param {number|null} savedAt von savedAtAusRohSave (oder eine Zahl)
   * @param {number} jetzt Referenzzeitstempel (Date.now())
   * @returns {number} Sekunden (>= 0) fuer applyOffline
   */
  function offlineSekundenAusSavedAt(savedAt, jetzt) {
    if (!Number.isFinite(savedAt) || savedAt <= 0 || savedAt > jetzt) {
      return 0;
    }
    return (jetzt - savedAt) / 1000;
  }

  // Start-Reihenfolge (Schritt 2.3, seit 5.6/F5 via Helfer gebuendelt):
  // 1) Liegt ein Save im localStorage? -> deserialize() (robust, korrupt/Version
  //    abweichend -> initialState()-Fallback aus der Logik).
  // 2) Vergangene Zeit = jetzt - savedAt via savedAtAusRohSave() +
  //    offlineSekundenAusSavedAt() (Plausibilitaet: nur 0 < savedAt <= jetzt,
  //    sonst 0 s — siehe dort). deserialize() gibt nur den State zurueck,
  //    daher wird das JSON einmal extra geparst (kein Doppel-Taetseln).
  // 3) applyOffline(state, sekunden) rechnet den Offline-Ertrag — der Cap
  //    (OFFLINE_CAP_SECONDS = 28800 s) kommt aus src/logic, nicht aus main.js.
  //    Schritt 5.3: zusaetzlich wird lifetimeMoney VOR applyOffline
  //    festgehalten — die Differenz NACHHER ist der Offline-Erloes fuer den
  //    Offline-Toast (offlineToastText in render.js; keine API-Aenderung an
  //    save.js noetig, DESIGN-Entscheidung aus PLAN.md).
  // 4) Erst DANACH startet die Tick-Schleife (letzterTick = jetzt).
  // Kein Save bzw. kaputt: frischer initialState()-Zustand wie bisher.
  const rohSave = liesSave();
  let state;
  let lifetimeMoneyVorOffline = 0; // Basis fuer den Offline-Toast (Schritt 5.3)
  if (rohSave !== null) {
    state = deserialize(rohSave);
    lifetimeMoneyVorOffline = state.lifetimeMoney;
    const savedAt = savedAtAusRohSave(rohSave);
    applyOffline(state, offlineSekundenAusSavedAt(savedAt, Date.now()));
    // Multi-Tab-Tracking (Schritt 5.6/F3): der State stammt aus genau diesem
    // Save — savedAt als Adoptions-Referenz merken (ungültig -> 0, wie der
    // bisherige Guard; ein Save ohne verwertbares savedAt wird nie adoptiert).
    stateSavedAt = savedAt ?? 0;
  } else {
    state = initialState();
  }

  const root = document.getElementById('app');

  // Prueft Erfolge und meldet NEU freigeschaltete als Toast(s) (Schritt 5.3):
  // pro Erfolg einer, Text via erfolgToastText (Name aus config.ACHIEVEMENTS).
  // checkAchievements (src/logic/achievements.js) ist idempotent und liefert
  // nur neue ids — ein Aufruf ohne Aenderung ist ein billiges No-op ([]).
  function pruefeErfolgeUndToaste() {
    for (const id of checkAchievements(state)) {
      zeigeToast(erfolgToastText(id));
    }
  }

  buildUI(root, {
    onClick: () => {
      click(state);
      updateUI(root, state);
    },
    onBuy: (id) => {
      buy(state, id);
      updateUI(root, state);
    },
    // Schritt 3.4: Upgrade-Käufe verdrahten. buyUpgrade() wirft bewusst bei
    // unbekannter id (Konsistenz zu buy()/producerPrice()). Die UI-Leiste
    // schickt nur ids aus config.CLICK_UPGRADES/SORTEN, der Throw ist also
    // defensive Absicherung — try/catch hält den Klick-Handler crash-frei
    // (schlichteste Variante: ein Block statt Guard über beide Config-Listen).
    onBuyUpgrade: (id) => {
      try {
        buyUpgrade(state, id);
      } catch (fehler) {
        console.warn('Blunt Empire: Upgrade-Kauf abgelehnt (unbekannte id?):', id, fehler);
      }
      updateUI(root, state);
    },
    // Schritt 4.4: Prestige «Neue Stadt» verdrahten. Die zweistufige
    // Bestaetigung sitzt in render.js (buildUI) — onPrestige feuert erst nach
    // der zweiten Bestaetigung. Kein try/catch (anders als bei onBuyUpgrade,
    // dort wirft buyUpgrade bei unbekannter id): prestige() hat keine ids als
    // Argumente und wirft bewusst nicht — der False-Fall (Gewinn < 1, via UI
    // ohnehin nicht erreichbar: Button dort disabled) ist ein Still-Verzicht
    // ohne State-Mutation, updateUI ist dann ein harmloses Re-Render.
    onPrestige: () => {
      prestige(state);
      updateUI(root, state);
    },
  });

  // Erfolgs-Check + Toasts beim Laden (Schritt 5.3): der erste
  // checkAchievements-Aufruf holt auch Freischaltungen ab, die schon
  // durch die Offline-Zeit verdient wurden (z. B. «Erste Million» via
  // applyOffline). Mini-Fix (Schritt 5.4): Das Block laeuft VOR dem ersten
  // updateUI — Panel-Zaehler «Erfolge X/Y» und Freischalt-Toasts sind damit
  // im SELBEN Bildstand aktuell (zuvor renderte updateUI zuerst und der
  // Zaehler hinkte dem Toast einen Tick hinterher). zeigeToast braucht nur
  // den von buildUI gesetzten Container — updateUI ist fuer die Toasts
  // irrelevant. Reihenfolge-Entscheidung (deterministisch, bei JEDEM Laden
  // gleich): Der Offline-Toast wird ZULETZT emittiert — die Queue ist
  // newest-first, dadurch steht er GANZ OBEN im Stapel: die
  // Willkommens-Erloes-Zusammenfassung ist die wichtigste Meldung bei der
  // Rückkehr, die Erfolgs-Toasts (aus derselben Offline-Zeit gelöst) stehen
  // darunter als sekundärer Kontext.
  pruefeErfolgeUndToaste();
  const offlineText = offlineToastText(lifetimeMoneyVorOffline, state.lifetimeMoney);
  if (offlineText !== null) {
    zeigeToast(offlineText); // Differenz 0 -> offlineToastText null -> KEIN Toast
  }
  updateUI(root, state);

  // Multi-Tab-Sync (Schritt 5.6, F3/N41): Ein Fremder Tab schreibt den
  // Save -> storage-Event -> State adoptieren, NUR wenn der fremde savedAt
  // STRENG neuer ist als BEIDE eigenen Referenzen (letzter eigener Autosave
  // + savedAt des aktuellen States). Aeltere/gleichwertige fremde Saves
  // werden verworfen — ein eigener, neuerer Stand darf nicht zurueckgebaut
  // werden. Kein applyOffline beim Adoptieren: der andere Tab laeuft LIVE
  // (sein savedAt ist frischer, aber die Zeit ist schon in SEINEM Spiel
  // verrechnet — eine Offline-Nachzahlung hier wuerde die Zeit doppeln).
  // Kein buildUI-Neubau (nur updateUI): Events/Modi/Toasts bleiben stehen,
  // der Container wird nicht weggerendert. Erfolgs-Toasts holt der naechste
  // Tick (<= 250 ms) ohnehin per checkAchievements nach.
  //
  // Ping-Pong-Argument: Die Adoption selbst schreibt NICHT und storage-
  // Events feuern nur in ANDEREN Tabs — ein fremder Write loest hier also
  // hoechstens EINE Adoption aus, ohne Event-Verstaerkung. Der eigene
  // naechste Autosave ueberschreibt den adoptierten State nach normaler
  // Logik mit dem eigenen (fortgeschrittenen) Stand; da beide Tabs
  // denselben Spielstand halten, konvergieren sie gegenseitig — kein
  // Endlos-Loop, Taktung bleibt das normale Autosave-Intervall (10 s).
  window.addEventListener('storage', (event) => {
    // Nur unser Key und nur echte Writes (newValue null = Loeschung: kein
    // neuerer Spielstand, verwerfen).
    if (event.key !== SAVE_KEY || event.newValue === null) return;
    const fremdSavedAt = savedAtAusRohSave(event.newValue);
    // Kein verwertbarer Zeitstempel (korrupt/manipuliert): Recency nicht
    // bewertbar -> NICHT adoptieren (deserialize wuerde den State retten,
    // aber eine blinde Adoption wuerde einen neueren eigenen Stand
    // unbeabsichtigt ueberschreiben).
    if (fremdSavedAt === null) return;
    // Adoption nur bei STRENG neuer fremder savedAt gegen beide eigenen
    // Referenzen — gleichalt oder aelter wird verworfen.
    if (fremdSavedAt <= letzterEigenerAutosave || fremdSavedAt <= stateSavedAt) return;
    state = deserialize(event.newValue);
    stateSavedAt = fremdSavedAt; // Referenz nachziehen (Ping-Pong-Schutz)
    updateUI(root, state); // nur Anzeige — KEIN applyOffline, kein buildUI
  });

  // Spielschleife (Schritt 1.5): Tick alle 250 ms. Die Produktion wird nach
  // VERGANGENER ZEIT berechnet (Differenz von Date.now(), nicht pro Frame
  // akkumuliert — SPIEL.md): Faellt ein Tick aus (Tab-Wechsel, Shutdown),
  // rechnet der naechste Tick die ganze Differenz nach. Kein Doppel-Taetseln:
  // letzterTick wird bei jedem Tick auf jetzt gesetzt.
  const TICK_INTERVALL_MS = 250;
  let letzterTick = Date.now(); // bewusst ERST nach dem Laden/Offline-Verrechnen
  setInterval(() => {
    const jetzt = Date.now();
    const gemesseneSekunden = (jetzt - letzterTick) / 1000;
    letzterTick = jetzt;
    // Review-Befund M2/F1 (Schritt 2.5): Tick-Delta VOR update() auf
    // OFFLINE_CAP_SECONDS deckeln, damit das Tick-Catch-up konsistent zum
    // Offline-Cap beim Laden (applyOffline) ist — ein eingefrorener
    // Tab/Hintergrund darf nicht mehr einbringen als 8 h Offline. Verlorene
    // Zeit ueber den Cap hinaus ist bewusst nicht verguetet.
    const vergangenSekunden = Math.min(gemesseneSekunden, OFFLINE_CAP_SECONDS);
    update(state, vergangenSekunden);
    // Mini-Fix (Schritt 5.4): Erfolgs-Check VOR updateUI (zuvor danach) —
    // Panel-Zaehler «Erfolge X/Y» und Freischalt-Toast sind damit im SELBEN
    // Tick aktuell; vorher lief updateUI zuerst und der Zaehler hinkte dem
    // Toast einen Tick (<= 250 ms) hinterher (Tester-Beobachtung 5.3). Kein
    // Doppel-Re-Render: pruefeErfolgeUndToaste ist ohne Neuschaltung ein
    // billiges No-op ([]), updateUI laeuft pro Tick genau EINMAL.
    // Erfolgs-Check im Tick (Schritt 5.3): neu freigeschaltete Erfolge werden
    // als Toast(s) gemeldet (pro Erfolg einer — die Reihenfolge uebernimmt
    // die newest-first-Queue von zeigeToast). Nichts neu -> [] -> kein
    // Toast. Bewusst nicht in den Klick-/Kauf-Headern: der naechste Tick
    // hoert die State-Aenderung ohnehin auf.
    pruefeErfolgeUndToaste();
    updateUI(root, state);
  }, TICK_INTERVALL_MS);

  // Autosave (Schritt 2.3): alle 10 s sowie beim Verlassen/Verbergen der Seite
  // (pagehide; visibilitychange->hidden faengt auch den Handy-Tab-Wechsel und
  // App-Background, wo pagehide teils zu spaet/fehlend feuert).
  setInterval(() => speichere(state), AUTOSAVE_INTERVALL_MS);
  window.addEventListener('pagehide', () => speichere(state));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      speichere(state);
    }
  });
} else {
  // --- Node-Zweig: Smoke-Test der Logik, lauffaehig mit `node src/main.js` ---
  // Wichtig: kein setInterval hier — der Tick laeuft NUR im Browser-Zweig oben,
  // damit der Prozess nach dem Smoke-Test sofort endet.
  console.log('--- Smoke-Test Schritt 1.2 (Logik, ohne UI) ---');

  // 1) Frischer Zustand
  const state = initialState();
  console.log('Startzustand:', state);

  // 2) Klicken fuellt das Reservoir UND den kumulativen Zaehler bluntsTotal
  click(state);
  click(state);
  click(state);
  console.log(
    'Nach 3 Klicks: Reservoir blunts =', state.blunts,
    ', bluntsTotal =', state.bluntsTotal,
    '(money unveraendert:', state.money + ')',
  );

  // 3) 10 s vergehen: keine Produzenten -> keine Produktion, aber Reservoir wird verkauft
  update(state, 10);
  console.log(
    'Nach update(10 s): Reservoir blunts =', state.blunts,
    '(verkauft), bluntsTotal =', state.bluntsTotal,
    '(zaehlt weiter), money =', state.money, '(3 Blunts a 1 $ verkauft)',
  );

  // 4) Kaufversuch mit zu wenig Geld: false, State unveraendert
  const vorKauf = JSON.parse(JSON.stringify(state));
  const erfolg = buy(state, 'kumpel');
  console.log('buy("kumpel") bei', state.money, '$ (Preis', producerPrice(state, 'kumpel'), '):', erfolg);
  console.log('State unveraendert bei Misserfolg:', JSON.stringify(state) === JSON.stringify(vorKauf));

  // 5) Etwas klicken und warten, dann Kaufen gelingen
  for (let i = 0; i < 10; i++) click(state);
  update(state, 60); // 10 gedrehte Blunts -> +10 $
  console.log('Nach 10 Klicks + update(60 s): money =', state.money);

  const erfolg2 = buy(state, 'kumpel'); // 10 $ -> Preis 10 $, knapp bezahlt
  console.log('buy("kumpel"):', erfolg2, '-> money =', state.money, ', Anzahl kumpel =', state.producerCounts.kumpel);
  console.log('Neuer Preis kumpel (10 * 1.15):', producerPrice(state, 'kumpel'));
  console.log('Neuer Preis maschine:', producerPrice(state, 'maschine'));

  // 6) Produktion ueber Zeit: 1 Kumpel = 0.1 Blunts/s -> nach 30 s + 3 $
  update(state, 30);
  console.log('Nach update(30 s) mit 1 Kumpel: money =', state.money, ', Reservoir blunts =', state.blunts, ', bluntsTotal =', state.bluntsTotal);
  console.log('bluntsPerSecond:', bluntsPerSecond(state));

  // 7) Bruchteil-Sekunden funktioniert (kein Rundung in der Logik)
  update(state, 0.25);
  console.log('Nach update(0.25 s): money =', state.money, '(exakt:', state.money + ')');

  console.log('Endzustand:', state);

  // 8) Zahlenformat (Schritt 1.3): Kurzformat ab 1000, darunter normal
  console.log('--- Zahlenformat (Schritt 1.3) ---');
  console.log('formatNumber(950)   =', formatNumber(950));    // "950"
  console.log('formatNumber(12.5)  =', formatNumber(12.5));   // "12.5"
  console.log('formatNumber(0.5)   =', formatNumber(0.5));    // "0.5"
  console.log('formatNumber(1234)  =', formatNumber(1234));   // "1.2K"
  console.log('formatNumber(9999)  =', formatNumber(9999));   // "10K"
  console.log('formatNumber(3.4e6) =', formatNumber(3.4e6));  // "3.4M"
  console.log('formatNumber(5.6e9) =', formatNumber(5.6e9));  // "5.6B"
  console.log('formatNumber(1e12)  =', formatNumber(1e12));   // "1T"
  console.log('formatNumber(1e15)  =', formatNumber(1e15));   // "1Qa"
  console.log('formatNumber(-1234) =', formatNumber(-1234));  // "-1.2K" (kein Crash)

  // 9) Save-/Load-Logik (Schritt 2.2): Round-Trip, Korruption, Offline-Cap
  console.log('--- Save-/Load-Logik (Schritt 2.2) ---');

  // 9a) Round-Trip: State erzeugen, Werte setzen, serialize -> deserialize,
  //     Kernfelder im Deep-Vergleich pruefen
  const savedState = initialState();
  savedState.money = 1234.5;
  savedState.blunts = 7;
  savedState.bluntsTotal = 999;
  savedState.producerCounts.kumpel = 3;
  savedState.producerCounts.fabrik = 2;
  const saveString = serialize(savedState, 1700000000000);
  console.log('Save-String (Anfang):', saveString.slice(0, 72) + '...');
  const geladenerState = deserialize(saveString);
  const kernFelderGleich =
    geladenerState.money === savedState.money &&
    geladenerState.blunts === savedState.blunts &&
    geladenerState.bluntsTotal === savedState.bluntsTotal &&
    JSON.stringify(geladenerState.producerCounts) === JSON.stringify(savedState.producerCounts);
  console.log('Round-Trip serialize -> deserialize: Kernfelder identisch =', kernFelderGleich);
  console.log('Geladener State:', geladenerState);

  // 9b) Korrupte Saves -> Fallback initialState(), kein Throw
  const frischerState = JSON.stringify(initialState());
  console.log('deserialize("nicht-json")   -> Fallback initialState():',
    JSON.stringify(deserialize('nicht-json')) === frischerState);
  console.log('deserialize(\'{"version":999}\') -> Fallback initialState():',
    JSON.stringify(deserialize('{"version":999}')) === frischerState);

  // 9c) applyOffline: Cap 8 h (28800 s) — 1 Blunt-Fabrik (500/s) * 28800 s = 14.4M $
  const offlineState = initialState();
  offlineState.producerCounts.fabrik = 1;
  const verrechnet = applyOffline(offlineState, 999999);
  console.log('applyOffline(999999 s) -> effektiv verrechnet:', verrechnet, 's (Cap 28800 s = 8 h)');
  console.log('  money =', formatNumber(offlineState.money),
    '(500/s * 28800 s = 14.4M), bluntsTotal =', formatNumber(offlineState.bluntsTotal),
    ', Reservoir =', offlineState.blunts, '(verkauft)');

  // 9d) No-op: negative/ungueltige Sekunden lassen den State exakt unveraendert
  const vorNoop = JSON.stringify(offlineState);
  const r1 = applyOffline(offlineState, -5);
  const r2 = applyOffline(offlineState, NaN);
  console.log('applyOffline(-5) =', r1, ', applyOffline(NaN) =', r2,
    '-> State unveraendert:', JSON.stringify(offlineState) === vorNoop);

  // 10) Upgrade-Kaeufe (Schritt 3.4, gleiche Logik wie der Browser-Handler):
  //     Kauf wirkt, Einmal-Kauf, salePrice der Sorten, unbekannte id -> Error
  console.log('--- Upgrades (Schritt 3.4) ---');
  const upState = initialState();
  upState.money = 1000; // reicht fuer Papers (50 $) und Blauer Samt (500 $)
  const up1 = buyUpgrade(upState, 'papers');
  console.log('buyUpgrade("papers"):', up1, '-> money =', upState.money,
    ', clickPower =', clickPower(upState), '(1 -> 2)');
  click(upState);
  console.log('Nach 1 Klick mit "papers": Reservoir blunts =', upState.blunts, '(+2 statt +1)');
  const up2 = buyUpgrade(upState, 'blauerSamt');
  console.log('buyUpgrade("blauerSamt"):', up2, '-> money =', upState.money,
    ', salePrice =', salePrice(upState), '(1 -> 2)');
  const up3 = buyUpgrade(upState, 'papers');
  console.log('buyUpgrade("papers") nochmal (Einmal-Kauf):', up3,
    '-> money unveraendert:', upState.money);
  try {
    buyUpgrade(upState, 'gibtEsNicht');
    console.log('FEHLER: buyUpgrade(unbekannte id) hat NICHT geworfen!');
  } catch (fehler) {
    console.log('buyUpgrade("gibtEsNicht") wirft Error (wie erwartet):', fehler.message);
  }

  // 11) Prestige «Neue Stadt» (Schritt 4.4, gleiche Logik wie der
  //     Browser-Handler onPrestige: prestige(state) + UI-Update)
  console.log('--- Prestige (Schritt 4.4) ---');
  const prestigeState = initialState();
  // lifetimeMoney cheat-artig setzen (Simulation verdientes Geld): ein normaler
  // Spielverlauf bringt diese Summe mit der Zeit ueber Auto-Verkaeufe zustande;
  // hier direkt gesetzt, um die Ruf-Formel (floor(sqrt(4M / 1M)) = 2) zu zeigen.
  prestigeState.lifetimeMoney = 4_000_000;
  prestigeState.money = 5000;
  prestigeState.producerCounts.kumpel = 5;
  prestigeState.producerCounts.maschine = 2;
  prestigeState.ownedUpgrades = ['papers', 'blauerSamt']; // salePrice 2, clickPower 2

  console.log('Vorher: lifetimeMoney =', formatNumber(prestigeState.lifetimeMoney),
    ', reputation =', prestigeState.reputation,
    ', canPrestige =', canPrestige(prestigeState),
    ', prestigeGain =', prestigeGain(prestigeState), '(4M -> floor(sqrt(4)) = 2 bei Ruf 0)');

  click(prestigeState); // Reservoir fuellen + bluntsTotal zaehlen (fuer den Reset-Vergleich)
  const prestigeErfolg = prestige(prestigeState);
  console.log('prestige():', prestigeErfolg,
    '-> reputation =', prestigeState.reputation,
    ', money =', prestigeState.money,
    ', producerCounts =', JSON.stringify(prestigeState.producerCounts),
    ', ownedUpgrades =', JSON.stringify(prestigeState.ownedUpgrades));
  console.log('  bleibt erhalten: lifetimeMoney =', formatNumber(prestigeState.lifetimeMoney),
    ', bluntsTotal =', prestigeState.bluntsTotal, ', Reservoir =', prestigeState.blunts);

  // Wirkung des Rufs: Klick fuellt das Reservoir (clickPower zurueck auf 1,
  // weil die Upgrades mit dem Prestige weg sind), update() verkauft zum
  // EFFETTIVEN Preis salePrice (1) x prestigeMultiplier (1 + 0.1 x 2 = 1.2).
  click(prestigeState);
  console.log('prestigeMultiplier bei Ruf 2:', prestigeMultiplier(prestigeState), '(+10 % je Rufpunkt)');
  update(prestigeState, 1);
  console.log('Nach Klick + update(1 s) mit Ruf 2: money =', prestigeState.money,
    '(1 Blunt x 1 $ x 1.2 = 1.2 $; ohne Prestige waere es 1 $)');

  // Danach: lifetimeMoney 4M (+1.2 Erloes) bei Ruf 2 -> Gesamt-Ruf weiterhin 2,
  // Gewinn 0 -> canPrestige false und prestige() verweigert OHNE Mutation.
  const vorPrestige2 = JSON.stringify(prestigeState);
  console.log('Danach: canPrestige =', canPrestige(prestigeState),
    ', prestigeGain =', prestigeGain(prestigeState), '(4M bei Ruf 2 -> Gesamt-Ruf 2, Gewinn 0)');
  const prestigeNochmal = prestige(prestigeState);
  console.log('prestige() nochmal:', prestigeNochmal, '-> State unveraendert:',
    JSON.stringify(prestigeState) === vorPrestige2);

  console.log('--- Smoke-Test vorbei ---');
}
