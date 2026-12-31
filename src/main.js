// Einstiegspunkt (ES-Module, ohne Build-Tools).
// Ab Schritt 1.5 bekommt dieses File DOM-Code (Klick-Events, Tick-Schleife) —
// Zugriff auf Anzeige/Umgebung gehört NUR hier bzw. in src/render, niemals in src/logic.
// Bis dahin: Smoke-Test der reinen Logik, lauffähig mit `node src/main.js`.

import { initialState } from './logic/state.js';
import { click, buy, update, producerPrice, bluntsPerSecond } from './logic/game.js';

console.log('--- Smoke-Test Schritt 1.2 (Logik, ohne UI) ---');

// 1) Frischer Zustand
const state = initialState();
console.log('Startzustand:', state);

// 2) Klicken füllt das Reservoir
click(state);
click(state);
click(state);
console.log('Nach 3 Klicks: blunts =', state.blunts, '(money unverändert:', state.money + ')');

// 3) 10 s vergehen: keine Produzenten → keine Produktion, aber Reservoir wird verkauft
update(state, 10);
console.log('Nach update(10 s): blunts =', state.blunts, ', money =', state.money, '(3 Blunts à 1 $ verkauft)');

// 4) Kaufversuch mit zu wenig Geld: false, State unverändert
const vorKauf = JSON.parse(JSON.stringify(state));
const erfolg = buy(state, 'kumpel');
console.log('buy("kumpel") bei', state.money, '$ (Preis', producerPrice(state, 'kumpel'), '):', erfolg);
console.log('State unverändert bei Misserfolg:', JSON.stringify(state) === JSON.stringify(vorKauf));

// 5) Etwas klicken und warten, dann Kaufen gelingen
for (let i = 0; i < 10; i++) click(state);
update(state, 60); // 10 gedrehte Blunts → +10 $
console.log('Nach 10 Klicks + update(60 s): money =', state.money);

const erfolg2 = buy(state, 'kumpel'); // 10 $ → Preis 10 $, knapp bezahlt
console.log('buy("kumpel"):', erfolg2, '→ money =', state.money, ', Anzahl kumpel =', state.producerCounts.kumpel);
console.log('Neuer Preis kumpel (10 * 1.15):', producerPrice(state, 'kumpel'));
console.log('Neuer Preis maschine:', producerPrice(state, 'maschine'));

// 6) Produktion über Zeit: 1 Kumpel = 0.1 Blunts/s → nach 30 s + 3 $
update(state, 30);
console.log('Nach update(30 s) mit 1 Kumpel: money =', state.money, ', blunts =', state.blunts);
console.log('bluntsPerSecond:', bluntsPerSecond(state));

// 7) Bruchteil-Sekunden funktioniert (kein Rundung in der Logik)
update(state, 0.25);
console.log('Nach update(0.25 s): money =', state.money, '(exakt:', state.money + ')');

console.log('Endzustand:', state);
console.log('--- Smoke-Test vorbei ---');
