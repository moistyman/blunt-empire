// Reine Spiel-Logik von Blunt Empire — nur Logik, kein Zugriff auf Anzeige oder Umgebung.
//
// Zustands-Vertrag (siehe state.js):
// state = { money, blunts, bluntsTotal, ownedUpgrades, producerCounts }.
// Alle Funktionen mutieren state bewusst und sind damit testbar (z. B. mit node --test).
// Keine Rundung in der Logik — Formatierung ist Sache von Schritt 1.3.
//
// Multiplikator-Semantik (Schritt 3.1, Design-Entscheidungen aus PLAN.md):
//   - Klickstärke: clickPower() = CLICK_POWER × 2^(Anzahl besessener
//     Klick-Upgrades aus config.CLICK_UPGRADES) — 1 → 2 → 4 Blunts pro Klick.
//   - Verkaufspreis: salePrice() = SELL_PRICE_BASE × 2^(Anzahl besessener
//     Sorten aus config.SORTEN) — 1 $ → max. 16 $ pro Blunt.
//   - Produzenten-Stufen: AUTOMatisch bei 10/25/50 Stück erreicht (kein Kauf,
//     nicht im State gespeichert): je erreichte Stufe ×2 Rate des
//     jeweiligen Produzenten (max. ×8), angewendet in bluntsPerSecond().
// Besessene Upgrades liegen als ids in state.ownedUpgrades (Klick-Upgrades
// UND Sorten in einem Array).

import {
  CLICK_POWER,
  SELL_PRICE_BASE,
  PRICE_FACTOR,
  PRODUCERS,
  CLICK_UPGRADES,
  PRODUCER_MILESTONES,
  SORTEN,
} from './config.js';

function findProducer(id) {
  const producer = PRODUCERS.find((p) => p.id === id);
  if (!producer) {
    throw new Error(`Unbekannter Produzent: ${id}`);
  }
  return producer;
}

/** Sucht ein Einmal-Upgrade (Klick-Upgrade ODER Sorte) in beiden Listen. */
function findUpgrade(id) {
  const upgrade = [...CLICK_UPGRADES, ...SORTEN].find((u) => u.id === id);
  if (!upgrade) {
    throw new Error(`Unbekanntes Upgrade: ${id}`);
  }
  return upgrade;
}

/**
 * Klickstärke: CLICK_POWER × 2^(Anzahl besessener Klick-Upgrades).
 * Multiplikator-Semantik (Schritt 3.1): jedes besessene Upgrade aus
 * config.CLICK_UPGRADES verdoppelt die Stärke (1 → 2 → 4). Sorten wirken
 * HIER NICHT — sie erhöhen den Verkaufspreis (salePrice).
 * @param {object} state Spielzustand
 * @returns {number} Blunts pro Klick
 */
export function clickPower(state) {
  const besessen = CLICK_UPGRADES.filter((u) => state.ownedUpgrades.includes(u.id)).length;
  return CLICK_POWER * Math.pow(2, besessen);
}

/**
 * Verkaufspreis pro Blunt: SELL_PRICE_BASE × 2^(Anzahl besessener Sorten).
 * Multiplikator-Semantik (Schritt 3.1): jede besessene Sorte aus
 * config.SORTEN verdoppelt den Preis (1 $ → max. 16 $). Klick-Upgrades
 * wirken HIER NICHT — sie erhöhen die Klickstärke (clickPower).
 * Der Auto-Verkauf in update() (und damit applyOffline) verkauft zum
 * aktuellen salePrice(state); ohne Sorten unverändert SELL_PRICE_BASE.
 * @param {object} state Spielzustand
 * @returns {number} Verkaufspreis in $ pro Blunt
 */
export function salePrice(state) {
  const besessen = SORTEN.filter((s) => state.ownedUpgrades.includes(s.id)).length;
  return SELL_PRICE_BASE * Math.pow(2, besessen);
}

/**
 * Stufen-Multiplikator eines Produzenten: 2^(Anzahl erreichter Stufen).
 * Automatische Stufen (Schritt 3.1): eine Schwelle aus config.PRODUCER_MILESTONES
 * (10/25/50) ist erreicht, sobald der Bestand sie erreicht/überschreitet —
 * ohne Kauf, ohne Speicherung im State (aus producerCounts abgeleitet).
 * Je erreichte Stufe ×2 (max. 3 Stufen → ×8).
 * Exportiert seit Review-Nacharbeit zu 3.3: die UI (render.js) leitet daraus
 * ihren Badge ab und nutzt denselben Export statt einer duplizierten Formel.
 * @param {number} count Bestand des Produzenten
 * @returns {number} Multiplikator (1, 2, 4 oder 8)
 */
export function milestoneMultiplier(count) {
  const erreicht = PRODUCER_MILESTONES.filter((schwelle) => count >= schwelle).length;
  return Math.pow(2, erreicht);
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
 * Produzierte Blunts pro Sekunde: Summe aus Anzahl × Rate × Stufen-Multiplikator
 * aller Produzenten. Der Stufen-Multiplikator (2^erreichte Stufen aus
 * config.PRODUCER_MILESTONES, automatisch bei 10/25/50 Stück) wirkt je
 * Produzent; ohne erreichte Stufe (Bestand < 10) ist das bisherige Verhalten
 * unverändert: Anzahl × Rate.
 * @param {object} state Spielzustand
 * @returns {number} Blunts/s
 */
export function bluntsPerSecond(state) {
  return PRODUCERS.reduce((sum, producer) => {
    const count = state.producerCounts[producer.id];
    return sum + producer.bluntsPerSecond * count * milestoneMultiplier(count);
  }, 0);
}

/**
 * Klick auf den grossen Blunt: dreht clickPower(state) Blunts ins Reservoir und
 * zählt sie auf dem kumulativen Zähler bluntsTotal (nie zurückgesetzt,
 * Schritt 1.7). clickPower ist CLICK_POWER ohne Upgrades; jedes besessene
 * Klick-Upgrade verdoppelt sie (Schritt 3.1).
 * Design-Entscheidung: mutiert state.blunts und state.bluntsTotal und gibt die
 * gedrehte Menge zurück.
 * @param {object} state Spielzustand (wird mutiert)
 * @returns {number} gedrehte Blunts (= clickPower(state))
 */
export function click(state) {
  const staerke = clickPower(state);
  state.blunts += staerke;
  state.bluntsTotal += staerke;
  return staerke;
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
 * Kauft ein Einmal-Upgrade (Klick-Upgrade aus config.CLICK_UPGRADES ODER Sorte
 * aus config.SORTEN), wenn es noch nicht besessen ist und genug Geld vorhanden
 * ist.
 * Design-Entscheidung (konsistent zu buy()): unbekannte id → Error (wie
 * producerPrice/buy); sonst Boolean — true bei Erfolg (money runter, id in
 * state.ownedUpgrades), false bei Misserfolg (schon besessen ODER
 * money < price; state bleibt exakt unverändert). Upgrades sind Einmal-Käufe:
 * ein zweiter Kauf derselben id ist immer false.
 * @param {object} state Spielzustand (bei Erfolg mutiert)
 * @param {string} id Upgrade-id aus config.CLICK_UPGRADES oder config.SORTEN
 * @returns {boolean} kauf erfolgreich?
 */
export function buyUpgrade(state, id) {
  const upgrade = findUpgrade(id); // unbekannte id → Error, State unverändert
  if (state.ownedUpgrades.includes(id)) {
    return false; // schon besessen — Einmal-Kauf
  }
  if (state.money < upgrade.price) {
    return false;
  }
  state.money -= upgrade.price;
  state.ownedUpgrades.push(id);
  return true;
}

/**
 * Besitzt der State das Upgrade? Helfer für UI (Schritt 3.3) und Tests.
 * Wirft bewusst NICHT für unbekannte ids (anders als buyUpgrade/buy) —
 * die Antwort ist dann einfach false.
 * @param {object} state Spielzustand
 * @param {string} id Upgrade-id (beliebig)
 * @returns {boolean} true wenn die id in state.ownedUpgrades liegt
 */
export function hasUpgrade(state, id) {
  return state.ownedUpgrades.includes(id);
}

/**
 * Rechnet die Produktion NACH VERGANGENER ZEIT nach (nicht pro Frame).
 * seconds darf beliebig positiv sein (0.25, 3600, …); seconds <= 0 oder ungültig
 * ist ein No-op. Keine Rundung.
 *
 * Reservoir-Modell (Design-Entscheidung, unverändert zu Meilenstein 2):
 * state.blunts ist ein Zwischen-Speicher. Klicks füllen das Reservoir;
 * jeder update() verkauft das GESAMTE Reservoir sofort und setzt es auf 0 —
 * «Blunts werden automatisch verkauft» (Kernschleife aus SPIEL.md). Die
 * sichtbare Drehrate kommt aus bluntsPerSecond(), nicht aus dem Reservoir.
 * Einzige Änderung seit Meilenstein 2 (Schritt 3.1): der Verkaufspreis folgt
 * salePrice(state) statt starr SELL_PRICE_BASE — damit «Sorten erhöhen den
 * Verkaufspreis» (SPIEL.md) mechanisch wirkt. Ohne Sorten ist salePrice ==
 * SELL_PRICE_BASE (×2^0), das Verhalten ist also unverändert.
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
  state.money += verkauft * salePrice(state);
  state.blunts = 0;
}
