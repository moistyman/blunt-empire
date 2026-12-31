// Spielzustand von Blunt Empire — nur Logik, kein Zugriff auf Anzeige oder Umgebung.
// Der Zustand ist ein einfaches, serialisierbares Objekt (spaeter direkt speicherbar).

import { PRODUCERS } from './config.js';

/**
 * Erzeugt einen frischen Spielzustand.
 * Die Produzenten-Anzahlen werden aus config.PRODUCERS abgeleitet (keine doppelten IDs).
 *
 * @returns {{ money: number, blunts: number, producerCounts: Record<string, number> }}
 *   money: verfügbares Geld in $
 *   blunts: Reservoir — gedrehte, noch nicht verkaufte Blunts (wird von update() geleert)
 *   producerCounts: Anzahl gekaufter Produzenten je id
 */
export function initialState() {
  const producerCounts = {};
  for (const producer of PRODUCERS) {
    producerCounts[producer.id] = 0;
  }
  return {
    money: 0,
    blunts: 0,
    producerCounts,
  };
}
