// Einstiegspunkt (ES-Module, ohne Build-Tools).
// DOM-Zugriff nur hier und in src/ui/render.js — src/logic bleibt DOM-frei.
// - Browser (index.html): UI aufbauen, mit der Logik verdrahten und per
//   Spielschleife (Schritt 1.5) ticken. Kein Speichern (Meilenstein 2).
// - Node (node src/main.js): Smoke-Test der reinen Logik, kein DOM, kein Tick.

import { initialState } from './logic/state.js';
import { click, buy, update, producerPrice, bluntsPerSecond } from './logic/game.js';
import { formatNumber } from './logic/format.js';
import { serialize, deserialize, applyOffline } from './logic/save.js';
import { buildUI, updateUI } from './ui/render.js';

if (typeof document !== 'undefined') {
  // --- Browser-Zweig ---
  const state = initialState();
  const root = document.getElementById('app');

  buildUI(root, {
    onClick: () => {
      click(state);
      updateUI(root, state);
    },
    onBuy: (id) => {
      buy(state, id);
      updateUI(root, state);
    },
  });
  updateUI(root, state);

  // Spielschleife (Schritt 1.5): Tick alle 250 ms. Die Produktion wird nach
  // VERGANGENER ZEIT berechnet (Differenz von Date.now(), nicht pro Frame
  // akkumuliert — SPIEL.md): Faellt ein Tick aus (Tab-Wechsel, Shutdown),
  // rechnet der naechste Tick die ganze Differenz nach. Kein Doppel-Taetseln:
  // letzterTick wird bei jedem Tick auf jetzt gesetzt.
  const TICK_INTERVALL_MS = 250;
  let letzterTick = Date.now();
  setInterval(() => {
    const jetzt = Date.now();
    const vergangenSekunden = (jetzt - letzterTick) / 1000;
    letzterTick = jetzt;
    update(state, vergangenSekunden);
    updateUI(root, state);
  }, TICK_INTERVALL_MS);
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

  console.log('--- Smoke-Test vorbei ---');
}
