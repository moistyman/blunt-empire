// Spielzustand von Blunt Empire — nur Logik, kein Zugriff auf Anzeige oder Umgebung.
// Der Zustand ist ein einfaches, serialisierbares Objekt (spaeter direkt speicherbar).

import { PRODUCERS } from './config.js';

/**
 * Erzeugt einen frischen Spielzustand.
 * Die Produzenten-Anzahlen werden aus config.PRODUCERS abgeleitet (keine doppelten IDs).
 *
 * @returns {{ money: number, blunts: number, bluntsTotal: number, ownedUpgrades: string[], producerCounts: Record<string, number>, lifetimeMoney: number, reputation: number }}
 *   money: verfügbares Geld in $
 *   blunts: Reservoir — gedrehte, noch nicht verkaufte Blunts (wird von update() geleert)
 *   bluntsTotal: kumulativer Zähler — alle Blunts, die je gedreht wurden (Klicks +
 *     Produktion), werden nie zurückgesetzt; Grundlage für die UI-Anzeige
 *     «Blunts gedreht» (Schritt 1.7). Das Reservoir (blunts) wird jeder update()
 *     auf 0 gesetzt und ist deshalb NICHT als Anzeige geeignet.
 *   ownedUpgrades: IDs gekaufter Einmal-Upgrades aus config.CLICK_UPGRADES und
 *     config.SORTEN (Schritt 3.1; Kauf nur über game.js buyUpgrade).
 *     Produzenten-Stufen (config.PRODUCER_MILESTONES) werden HIER NICHT
 *     gespeichert: sie sind automatisch erreicht (kein Kauf) und werden aus
 *     producerCounts abgeleitet (game.js bluntsPerSecond).
 *   producerCounts: Anzahl gekaufter Produzenten je id
 *   lifetimeMoney: Summe ALLER Einnahmen aus Auto-Verkauf (Schritt 4.1) —
 *     wächst ausschließlich in game.js update() (und damit in applyOffline),
 *     wird NIE zurückgesetzt (auch nicht bei Prestige). Basis für die
 *     Ruf-Formel (game.js prestigeGain); state.money ist gekauftes Geld und
 *     daher keine taugliche Basis (Design-Entscheidung aus PLAN.md).
 *   reputation: dauerhafter Prestige-Ruf (Schritt 4.1) — akkumuliert über
 *     Prestiges (game.js prestige), wird NIE zurückgesetzt. Jeder Punkt gibt
 *     dauerhaft +PRESTIGE_BONUS Einnahmen (game.js prestigeMultiplier).
 */
export function initialState() {
  const producerCounts = {};
  for (const producer of PRODUCERS) {
    producerCounts[producer.id] = 0;
  }
  return {
    money: 0,
    blunts: 0,
    bluntsTotal: 0,
    ownedUpgrades: [],
    producerCounts,
    lifetimeMoney: 0,
    reputation: 0,
  };
}
