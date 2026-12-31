// Alle Spielwerte von Blunt Empire — einzige Quelle, keine Magic Numbers sonstwo.
// Nur Logik — kein Zugriff auf Anzeige/Umgebung, damit node --test funktioniert.

export const CLICK_POWER = 1;

export const SELL_PRICE_BASE = 1;

// Preis steigt pro Kauf um diesen Faktor.
export const PRICE_FACTOR = 1.15;

// Reihenfolge: aufsteigend nach basePrice (Anzeige-Reihenfolge der UI).
export const PRODUCERS = [
  { id: 'kumpel', name: 'Kumpel am Tisch', basePrice: 10, bluntsPerSecond: 0.1 },
  { id: 'maschine', name: 'Drehmaschine', basePrice: 120, bluntsPerSecond: 1 },
  { id: 'growbox', name: 'Growbox', basePrice: 1400, bluntsPerSecond: 9 },
  { id: 'gewachshaus', name: 'Gewächshaus', basePrice: 16000, bluntsPerSecond: 60 },
  { id: 'fabrik', name: 'Blunt-Fabrik', basePrice: 200000, bluntsPerSecond: 500 },
];
