// Reine Spiel-Logik von Blunt Empire — nur Logik, kein Zugriff auf Anzeige oder Umgebung.
//
// Zustands-Vertrag (siehe state.js):
// state = { money, blunts, bluntsTotal, ownedUpgrades, producerCounts,
//           lifetimeMoney, reputation }.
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
//
// Prestige-Semantik (Schritt 4.1, Design-Entscheidungen aus PLAN.md,
// SPIEL.md:24-27):
//   - Einnahmen-Bonus: effektiver Verkaufspreis = salePrice(state) ×
//     prestigeMultiplier(state), mit prestigeMultiplier = 1 + PRESTIGE_BONUS ×
//     reputation. salePrice() bleibt der ROHE Preis (nur Sorten) — Prestige
//     wirkt ausschließlich über prestigeMultiplier auf den Erlös in update()
//     (die UI zeigt später das Produkt; hier nicht mischen). Ohne Prestige
//     (reputation 0) ist der Multiplikator 1 → Verhalten unverändert.
//   - lifetimeMoney: Summe aller Einnahmen aus Auto-Verkauf, wächst nur in
//     update() (damit auch in applyOffline), wird nie zurückgesetzt.

import {
  CLICK_POWER,
  SELL_PRICE_BASE,
  PRICE_FACTOR,
  PRODUCERS,
  CLICK_UPGRADES,
  ALL_UPGRADES,
  PRODUCER_MILESTONES,
  SORTEN,
  PURCHASE_EPSILON,
  PRESTIGE_DIVISOR,
  PRESTIGE_BONUS,
} from './config.js';

function findProducer(id) {
  const producer = PRODUCERS.find((p) => p.id === id);
  if (!producer) {
    throw new Error(`Unbekannter Produzent: ${id}`);
  }
  return producer;
}

/** Sucht ein Einmal-Upgrade (Klick-Upgrade ODER Sorte) in der kanonischen Liste. */
function findUpgrade(id) {
  // N35 (Schritt 5.5): config.ALL_UPGRADES ist die kanonische Union-Liste —
  // dieselbe Quelle nutzt auch save.js (BEKANNTE_UPGRADE_IDS).
  const upgrade = ALL_UPGRADES.find((u) => u.id === id);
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
 * Verkaufspreis pro Blunt (ROHER Preis): SELL_PRICE_BASE × 2^(Anzahl besessener
 * Sorten). Multiplikator-Semantik (Schritt 3.1): jede besessene Sorte aus
 * config.SORTEN verdoppelt den Preis (1 $ → max. 16 $). Klick-Upgrades
 * wirken HIER NICHT — sie erhöhen die Klickstärke (clickPower).
 * Der Auto-Verkauf in update() (und damit applyOffline) verkauft zum
 * aktuellen salePrice(state); ohne Sorten unverändert SELL_PRICE_BASE.
 * Prestige mischt sich HIER NICHT hinein (Schritt 4.1): der effektive
 * Verkaufspreis ist salePrice(state) × prestigeMultiplier(state) — Prestige
 * wirkt ausschließlich über den Multiplikator auf den Erlös in update().
 * Die UI zeigt später das Produkt beider (Schritt 4.3).
 * @param {object} state Spielzustand
 * @returns {number} roher Verkaufspreis in $ pro Blunt (ohne Prestige-Bonus)
 */
export function salePrice(state) {
  const besessen = SORTEN.filter((s) => state.ownedUpgrades.includes(s.id)).length;
  return SELL_PRICE_BASE * Math.pow(2, besessen);
}

/**
 * Anzahl erreichter Stufen für einen Produzenten-Bestand (Schritt 5.5, N32):
 * eine Schwelle aus config.PRODUCER_MILESTONES (10/25/50) ist erreicht,
 * sobald der Bestand sie erreicht/überschreitet — ohne Kauf, ohne Speicherung
 * im State (aus producerCounts abgeleitet). SINGLE SOURCE OF TRUTH der
 * Stufen-Logik: milestoneMultiplier() leitet daraus ab, die UI (render.js)
 * übernimmt die Nutzung in Schritt 5.6 (N32-Umnahme — hier bewusst noch
 * nicht umgestellt).
 * @param {number} count Bestand des Produzenten
 * @returns {number} Anzahl erreichter Stufen (0 bis PRODUCER_MILESTONES.length)
 */
export function erreichteStufen(count) {
  return PRODUCER_MILESTONES.filter((schwelle) => count >= schwelle).length;
}

/**
 * Stufen-Multiplikator eines Produzenten: 2^(Anzahl erreichter Stufen).
 * Automatische Stufen (Schritt 3.1): Schwellen aus config.PRODUCER_MILESTONES,
 * erreicht bei Bestand >= Schwelle. Je erreichte Stufe ×2 (max. 3 Stufen → ×8).
 * Die Schwellen-Logik sitzt seit Schritt 5.5 (N32) in erreichteStufen() —
 * diese Funktion leitet NUR den Multiplikator daraus ab (keine doppelte
 * Filter-Logik). Exportiert seit Review-Nacharbeit zu 3.3: die UI (render.js)
 * leitet daraus ihren Badge ab.
 * @param {number} count Bestand des Produzenten
 * @returns {number} Multiplikator (1, 2, 4 oder 8)
 */
export function milestoneMultiplier(count) {
  return Math.pow(2, erreichteStufen(count));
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
 * Kauf-Check mit Float-Safe-Guard (Schritt 5.5): erlaubt, wenn
 * money + PURCHASE_EPSILON >= Preis — Float-Restaende blockieren einen
 * eigentlich bezahlbaren Kauf nicht. Kein Rounding-Fix (M1-Kosmetik bleibt
 * Backlog); money wird per Math.max(0, …) nie negativ.
 * @param {object} state Spielzustand (bei Erfolg mutiert)
 * @param {string} id Produzenten-id
 * @returns {boolean} kauf erfolgreich?
 */
export function buy(state, id) {
  const price = producerPrice(state, id);
  // Float-Safe-Guard (PURCHASE_EPSILON, config.js): money darf um wenige
  // Float-Restaende UNTER dem Preis liegen und kaufen trotzdem.
  if (state.money + PURCHASE_EPSILON < price) {
    return false;
  }
  // Math.max(0, …): der Guard kann money um ~PURCHASE_EPSILON unter den Preis
  // drücken — das Guthaben darf dabei NIE negativ werden.
  state.money = Math.max(0, state.money - price);
  state.producerCounts[id] += 1;
  return true;
}

/**
 * Kauft ein Einmal-Upgrade (Klick-Upgrade aus config.CLICK_UPGRADES ODER Sorte
 * aus config.SORTEN — gesucht in der kanonischen Liste config.ALL_UPGRADES),
 * wenn es noch nicht besessen ist und genug Geld vorhanden ist.
 * Design-Entscheidung (konsistent zu buy()): unbekannte id → Error (wie
 * producerPrice/buy); sonst Boolean — true bei Erfolg (money runter, id in
 * state.ownedUpgrades), false bei Misserfolg (schon besessen ODER zu wenig
 * Geld; state bleibt exakt unverändert). Kauf-Check mit demselben
 * Float-Safe-Guard wie buy() (PURCHASE_EPSILON, Schritt 5.5), money nie
 * negativ (Math.max(0, …)). Upgrades sind Einmal-Käufe: ein zweiter Kauf
 * derselben id ist immer false.
 * @param {object} state Spielzustand (bei Erfolg mutiert)
 * @param {string} id Upgrade-id aus config.CLICK_UPGRADES oder config.SORTEN
 * @returns {boolean} kauf erfolgreich?
 */
export function buyUpgrade(state, id) {
  const upgrade = findUpgrade(id); // unbekannte id → Error, State unverändert
  if (state.ownedUpgrades.includes(id)) {
    return false; // schon besessen — Einmal-Kauf
  }
  // Float-Safe-Guard + Nie-negativ-Guthaben: siehe buy().
  if (state.money + PURCHASE_EPSILON < upgrade.price) {
    return false;
  }
  state.money = Math.max(0, state.money - upgrade.price);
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
 * Prestige (Schritt 4.1, Schritt 4.2 ändert dies nicht):
 *   - Effektiver Verkaufspreis = salePrice(state) × prestigeMultiplier(state)
 *     (+10 % Einnahmen je Rufpunkt, SPIEL.md). Ohne Prestige (reputation 0)
 *     ist der Multiplikator 1 → Verhalten identisch zu vorher.
 *   - Der Erlös (gedrehte Blunts × effektiver Preis) wächst zusätzlich auf
 *     state.lifetimeMoney — Summe ALLER Einnahmen aus Auto-Verkauf, Basis für
 *     die Ruf-Formel (prestigeGain), wird nie zurückgesetzt. Käufe ändern
 *     lifetimeMoney NICHT (state.money sinkt beim Kaufen, aber die
 *     Einnahmesumme bleibt).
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
  const effektiverPreis = salePrice(state) * prestigeMultiplier(state);
  const erloes = verkauft * effektiverPreis;
  state.money += erloes;
  state.lifetimeMoney += erloes; // Einnahmen-Basis für Prestige (nie zurückgesetzt)
  state.blunts = 0;
}

// ---------------------------------------------------------------------------
// Prestige «Neue Stadt» (Schritt 4.1, SPIEL.md:24-27, PLAN.md M4)
// ---------------------------------------------------------------------------

/**
 * Einnahmen-Multiplikator durch Prestige-Ruf: 1 + PRESTIGE_BONUS × reputation.
 * SPIEL.md: «Jeder Rufpunkt gibt dauerhaft +10 % Einnahmen» — jeder Punkt in
 * state.reputation ergibt +0.1 (PRESTIGE_BONUS). Wirkt auf den ERLÖS des
 * Auto-Verkaufs in update() (effektiver Verkaufspreis = salePrice × dieser
 * Multiplikator), nicht auf salePrice() selbst. Ohne Ruf: Multiplikator 1.
 * @param {object} state Spielzustand
 * @returns {number} Multiplikator (1 bei reputation 0, z. B. 1.3 bei Ruf 3)
 */
export function prestigeMultiplier(state) {
  return 1 + PRESTIGE_BONUS * state.reputation;
}

/**
 * Prestige-Gewinn: wie viele Rufpunkte ein Prestige JETZT bringt.
 * Formel (SPIEL.md): Gesamt-Ruf = floor(sqrt(lifetimeMoney /
 * PRESTIGE_DIVISOR)); Gewinn = Gesamt-Ruf − bereits besessener Ruf
 * (state.reputation), nie negativ (Math.max(0, …)) — lifetimeMoney kann durch
 * Käufe nie sinken, reputation wächst aber nur über Prestiges; die
 * Clampung schützt dennoch vor negativen Werten (z. B. nach Manipulation).
 * floor via Math.floor (keine Rundung auf ganzen Cent o. ä.).
 * Button erst ab Gewinn ≥ 1 aktiv (canPrestige, d. h. lifetimeMoney ≥ 1M
 * bei Ruf 0 — Design-Entscheidung aus PLAN.md).
 * @param {object} state Spielzustand
 * @returns {number} Prestige-Gewinn in Rufpunkten (>= 0)
 */
export function prestigeGain(state) {
  const gesamtRuf = Math.floor(Math.sqrt(state.lifetimeMoney / PRESTIGE_DIVISOR));
  return Math.max(0, gesamtRuf - state.reputation);
}

/**
 * Darf gerade prestiget werden? Gewinn ≥ 1 (SONST false und prestige() verweigert).
 * Helfer für UI (Button disabled) und Tests; ändert nichts am State.
 * @param {object} state Spielzustand
 * @returns {boolean} true wenn prestigeGain(state) >= 1
 */
export function canPrestige(state) {
  return prestigeGain(state) >= 1;
}

/**
 * Führt «Neue Stadt» (Prestige) durch.
 *
 * Nur bei Gewinn: !canPrestige(state) (Gewinn < 1) → false, State bleibt
 * EXAKT unverändert (frühe Rückgabe vor jeder Mutation).
 *
 * Reset-Umfang (Design-Entscheidung aus PLAN.md, SPIEL.md:27 «Reset von Geld,
 * Produzenten und Upgrades»): money → 0 (gekauftes Geld ist Startkapital für
 * den Neustart), blunts → 0 (Reservoir gehört zum Verkaufsweg),
 * producerCounts je id → 0 (Produzenten werden neu gekauft),
 * ownedUpgrades → [] (Upgrades/Sorten werden neu gekauft).
 *
 * BLEIBT erhalten (ebenfalls PLAN.md): reputation (akkumuliert über Prestiges,
 * Basis des +10 %-Bonus), lifetimeMoney (Ruf-Basis — würde ein Reset die
 * Future-Gewinne falsch berechnen) und bluntsTotal (Statistik, konsistent zu
 * «wird nie zurückgesetzt» in state.js).
 *
 * @param {object} state Spielzustand (bei Erfolg mutiert)
 * @returns {boolean} true bei erfolgreichem Prestige, false wenn Gewinn < 1
 */
export function prestige(state) {
  if (!canPrestige(state)) {
    return false; // Gewinn < 1 — State bleibt exakt unverändert
  }
  state.reputation += prestigeGain(state);
  // Reset: Geld, Reservoir, Produzenten und Upgrades (siehe Docstring).
  state.money = 0;
  state.blunts = 0;
  for (const producer of PRODUCERS) {
    state.producerCounts[producer.id] = 0;
  }
  state.ownedUpgrades = [];
  // lifetimeMoney, bluntsTotal und reputation bleiben bewusst erhalten.
  return true;
}
