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
