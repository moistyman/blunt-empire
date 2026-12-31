// Alle Spielwerte von Blunt Empire — einzige Quelle, keine Magic Numbers sonstwo.
// Nur Logik — kein Zugriff auf Anzeige/Umgebung, damit node --test funktioniert.

export const CLICK_POWER = 1;

export const SELL_PRICE_BASE = 1;

// Preis steigt pro Kauf um diesen Faktor.
export const PRICE_FACTOR = 1.15;

// Offline-Ertrag (SPIEL.md: «Offline-Ertrag max. 8 h»): Produktion während
// fehlender Spielzeit wird zeitlich auf diese Sekunden begrenzt. Verwendet in
// save.js (applyOffline, Schritt 2.2). Bewusst in config.js und nicht in main.js:
// Das ist ein Spielwert, kein UI-Timing (anders z. B. das Autosave-Intervall,
// das UI-Timing ist und in Schritt 2.3 in main.js definiert wird).
export const OFFLINE_CAP_SECONDS = 8 * 60 * 60; // = 28800 s

// Reihenfolge: aufsteigend nach basePrice (Anzeige-Reihenfolge der UI).
export const PRODUCERS = [
  { id: 'kumpel', name: 'Kumpel am Tisch', basePrice: 10, bluntsPerSecond: 0.1 },
  { id: 'maschine', name: 'Drehmaschine', basePrice: 120, bluntsPerSecond: 1 },
  { id: 'growbox', name: 'Growbox', basePrice: 1400, bluntsPerSecond: 9 },
  { id: 'gewachshaus', name: 'Gewächshaus', basePrice: 16000, bluntsPerSecond: 60 },
  { id: 'fabrik', name: 'Blunt-Fabrik', basePrice: 200000, bluntsPerSecond: 500 },
];

// --- Meilenstein 3: Upgrades und Sorten (Design-Entscheidungen aus PLAN.md) ---

// Klick-Upgrades: Einmal-Käufe (Ids landen in state.ownedUpgrades), je ×2
// Klickstärke. Ausgewertet in game.js clickPower(): CLICK_POWER × 2^Anzahl.
export const CLICK_UPGRADES = [
  { id: 'papers', name: 'Bessere Papers', price: 50 },
  { id: 'finger', name: 'Flinke Finger', price: 500 },
];

// Produzenten-Stufen: automatische Multiplikator-Schwellenwerte — KEIN Kauf,
// eine Stufe ist erreicht, sobald der Bestand des Produzenten den Wert
// erreicht/überschreitet. Je erreichte Stufe ×2 Rate des jeweiligen
// Produzenten (max. 3 Stufen → ×8). Wird NICHT im State gespeichert, sondern
// aus producerCounts abgeleitet (game.js bluntsPerSecond/milestoneMultiplier).
export const PRODUCER_MILESTONES = [10, 25, 50];

// Sorten: Einmal-Käufe (Ids landen in state.ownedUpgrades), je ×2
// Verkaufspreis. Ausgewertet in game.js salePrice(): SELL_PRICE_BASE × 2^Anzahl.
export const SORTEN = [
  { id: 'blauerSamt', name: 'Blauer Samt', price: 500 },
  { id: 'sonnenschein', name: 'Sonnenschein', price: 5000 },
  { id: 'mondwasser', name: 'Mondwasser', price: 50000 },
  { id: 'drachenhauch', name: 'Drachenhauch', price: 500000 },
];

// --- Meilenstein 4: Prestige «Neue Stadt» (SPIEL.md:24-27) ---

// Basis-Divisor für die Ruf-Formel: Gesamt-Ruf = floor(sqrt(lifetimeMoney /
// PRESTIGE_DIVISOR)). SPIEL.md: «Ruf = floor(sqrt(insgesamt verdientes Geld /
// 1000000))». Ausgewertet in game.js prestigeGain() (Schritt 4.1).
export const PRESTIGE_DIVISOR = 1000000;

// Dauerhafter Einnahmen-Bonus pro Rufpunkt: jeder Rufpunkt gibt +10 % Einnahmen
// (SPIEL.md: «Jeder Rufpunkt gibt dauerhaft +10 % Einnahmen»). Ausgewertet als
// prestigeMultiplier = 1 + PRESTIGE_BONUS × reputation in game.js (Schritt 4.1).
export const PRESTIGE_BONUS = 0.1;

// Name der Prestige-Aktion («Neue Stadt» aus SPIEL.md). Bewusst als Spielwert
// hier und nicht in render.js hardcodiert (Schritt 4.3 nutzt den Export).
export const PRESTIGE_NAME = 'Neue Stadt';
