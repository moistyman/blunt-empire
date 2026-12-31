// Reine Spiel-Logik von Blunt Empire — nur Logik, kein Zugriff auf Anzeige oder Umgebung.
//
// Zustands-Vertrag (siehe state.js):
// state = { money, blunts, bluntsTotal, producerCounts }.
// Alle Funktionen mutieren state bewusst und sind damit testbar (z. B. mit node --test).
// Keine Rundung in der Logik — Formatierung ist Sache von Schritt 1.3.

import { CLICK_POWER, SELL_PRICE_BASE, PRICE_FACTOR, PRODUCERS } from './config.js';

function findProducer(id) {
  const producer = PRODUCERS.find((p) => p.id === id);
  if (!producer) {
    throw new Error(`Unbekannter Produzent: ${id}`);
  }
  return producer;
}

/**
 * Aktueller Kaufpreis eines Produzenten: basePrice * PRICE_FACTOR^Anzahl.
 * @param {object} state Spielzustand
 * @param {string} id Produzenten-id (muss in config.PRODUCERS existieren, sonst Error)
 * @returns {number} Preis in $
 */
export function producerPrice(state, id) {
  const producer = findProducer(id);
  const count = state.producerCounts[id];
  return producer.basePrice * Math.pow(PRICE_FACTOR, count);
}

/**
 * Produzierte Blunts pro Sekunde: Summe aus Anzahl * Rate aller Produzenten.
 * @param {object} state Spielzustand
 * @returns {number} Blunts/s
 */
export function bluntsPerSecond(state) {
  return PRODUCERS.reduce(
    (sum, producer) => sum + producer.bluntsPerSecond * state.producerCounts[producer.id],
    0,
  );
}

/**
 * Klick auf den grossen Blunt: dreht CLICK_POWER Blunts ins Reservoir und zählt
 * sie auf dem kumulativen Zähler bluntsTotal (nie zurückgesetzt, Schritt 1.7).
 * Design-Entscheidung: mutiert state.blunts und state.bluntsTotal und gibt die
 * gedrehte Menge zurück.
 * @param {object} state Spielzustand (wird mutiert)
 * @returns {number} gedrehte Blunts (= CLICK_POWER)
 */
export function click(state) {
  state.blunts += CLICK_POWER;
  state.bluntsTotal += CLICK_POWER;
  return CLICK_POWER;
}

/**
 * Kauft einen Produzenten, wenn genug Geld vorhanden ist.
 * Design-Entscheidung: gibt ein Boolean zurück — true bei Erfolg (Geld runter,
 * producerCounts[id]++), false bei Misserfolg (state bleibt exakt unverändert).
 * @param {object} state Spielzustand (bei Erfolg mutiert)
 * @param {string} id Produzenten-id
 * @returns {boolean} kauf erfolgreich?
 */
export function buy(state, id) {
  const price = producerPrice(state, id);
  if (state.money < price) {
    return false;
  }
  state.money -= price;
  state.producerCounts[id] += 1;
  return true;
}

/**
 * Rechnet die Produktion NACH VERGANGENER ZEIT nach (nicht pro Frame).
 * seconds darf beliebig positiv sein (0.25, 3600, …); seconds <= 0 oder ungültig
 * ist ein No-op. Keine Rundung.
 *
 * Reservoir-Modell (Design-Entscheidung): state.blunts ist ein Zwischen-Speicher.
 * Klicks füllen das Reservoir; jeder update() verkauft das GESAMTE Reservoir
 * sofort zu SELL_PRICE_BASE und setzt es auf 0 — «Blunts werden automatisch
 * verkauft» (Kernschleife aus SPIEL.md). Die sichtbare Drehrate kommt aus
 * bluntsPerSecond(), nicht aus dem Reservoir.
 *
 * Kumulativer Zähler (Schritt 1.7): Die hier produzierte Menge geht ZUSÄTZLICH
 * auf state.bluntsTotal (Klicks zählt click() selbst). Das Reservoir-Verhalten
 * (Verkauf + Leeren) bleibt unverändert.
 *
 * @param {object} state Spielzustand (wird mutiert)
 * @param {number} seconds vergangene Zeit in Sekunden
 */
export function update(state, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return;
  }
  const produziert = bluntsPerSecond(state) * seconds;
  state.blunts += produziert;
  state.bluntsTotal += produziert;
  const verkauft = state.blunts; // komplettes Reservoir wird sofort verkauft
  state.money += verkauft * SELL_PRICE_BASE;
  state.blunts = 0;
}
