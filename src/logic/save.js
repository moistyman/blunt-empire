// Save-/Load-Logik von Blunt Empire (Schritt 2.2) — reine Funktionen, ohne DOM
// und ohne Browser-Storage. Die Storage-Glue (Speichern/Laden, pagehide,
// Autosave-Intervall) kommt in Schritt 2.3 nach src/main.js, damit src/logic
// DOM-frei bleibt und node --test funktioniert.
//
// Speicherformat (JSON-String): { version, savedAt, state }
//   version:  Aufbau-Version des Saves (SAVE_VERSION) — bei Abweichung wird der
//             Save verworfen, damit alte/kaputte Saves das Spiel nicht korrumpieren.
//   savedAt:  Unix-Timestamp (ms) des Speicherns — Grundlage für die Berechnung
//             der Offline-Zeit im Browser-Zweig (Schritt 2.3).
//   state:    der Spielzustand nach Vertrag aus state.js
//             { money, blunts, bluntsTotal, ownedUpgrades, producerCounts,
//               lifetimeMoney, reputation } — vollständig, aber ohne Funktionen.
//             Hinweis Schritt 3.1: ownedUpgrades ist ein additives Feld — die
//             Versionsnummer bleibt bewusst 1, damit Saves aus Meilenstein 2
//             (ohne das Feld) weiterladen (deserialize defaultet auf []).
//             Hinweis Schritt 4.1: reputation/lifetimeMoney sind ebenfalls
//             additives Felder mit Default 0 → SAVE_VERSION bleibt 1.

import { PRODUCERS, CLICK_UPGRADES, SORTEN, OFFLINE_CAP_SECONDS } from './config.js';
import { initialState } from './state.js';
import { update } from './game.js';

/**
 * Aufbau-Version des Speicherformats.
 *
 * Versions-Strategie (Backlog F4, Entscheidung Schritt 4.1): ADDITIVE Felder
 * (neue state-Felder mit Default, z. B. ownedUpgrades in 3.1,
 * reputation/lifetimeMoney in 4.1) erfordern KEINE Versions-Erhöhung —
 * deserialize validiert fehlende Felder einzeln und defaultet auf
 * initialState(), alte Saves laden trotzdem unverändert. Die Version erst
 * erhöhen, wenn ein Feld ENTFÄLLT oder sich SEMANTISCH ändert (dann ist ein
 * Altsave nicht mehr interpretierbar und wird verworfen). Eine echte
 * Migrations-Strategie (Altsave → neue Version übersetzen) ist weiterhin
 * nicht nötig und bliebe ein späterer Backlog-Punkt.
 */
export const SAVE_VERSION = 1;

/** Alle bekannten Einmal-Upgrade-ids (Klick-Upgrades UND Sorten) für die Validierung. */
const BEKANNTE_UPGRADE_IDS = new Set([
  ...CLICK_UPGRADES.map((u) => u.id),
  ...SORTEN.map((s) => s.id),
]);

/**
 * Serialisiert einen Spielzustand in einen JSON-String.
 *
 * Erwartet einen zustandskonformen State (wie von initialState()/deserialize());
 * die Felder werden trotzdem explizit ausgewählt, damit das Ergebnis IMMER vollständig
 * ist (alle Kernfelder + alle bekannten Produzenten-ids) und keine Funktionen /
 * versehentlich angehängten Zusatzfelder mit in den Save rutschen.
 * ownedUpgrades (Schritt 3.1): es werden nur bekannte Upgrade-ids übernommen
 * (analog zu producerCounts) — Reihenfolge bleibt erhalten.
 * lifetimeMoney/reputation (Schritt 4.1): additive Felder, werden wie die
 * übrigen Kernfelder direkt übernommen (Validierung passiert beim Load).
 *
 * @param {object} state Spielzustand (nicht mutiert)
 * @param {number} [now=Date.now()] Unix-Timestamp (ms) für savedAt
 * @returns {string} JSON-String { version, savedAt, state }
 */
export function serialize(state, now = Date.now()) {
  const producerCounts = {};
  for (const producer of PRODUCERS) {
    producerCounts[producer.id] = state.producerCounts?.[producer.id] ?? 0;
  }
  const ownedUpgrades = (Array.isArray(state.ownedUpgrades) ? state.ownedUpgrades : []).filter(
    (id) => BEKANNTE_UPGRADE_IDS.has(id),
  );
  return JSON.stringify({
    version: SAVE_VERSION,
    savedAt: now,
    state: {
      money: state.money,
      blunts: state.blunts,
      bluntsTotal: state.bluntsTotal,
      ownedUpgrades,
      producerCounts,
      lifetimeMoney: state.lifetimeMoney,
      reputation: state.reputation,
    },
  });
}

/**
 * Prüft, ob ein Wert eine gültige, nicht-negative endliche Zahl ist.
 * (typeof-Check schließt strings/booleans/null aus, Number.isFinite schließt
 * NaN/Infinity aus, >= 0 schließt negative Werte aus.)
 */
function isValidAmount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Deserialisiert einen Save-String zurück in einen Spielzustand.
 *
 * Fallback-Strategie: Bei struktureller Korruption (ungültiges JSON, kein
 * Object, Versions-Abweichung, savedAt keine Zahl) wird bedingungslos
 * initialState() geliefert — nie ein Throw. Begründung: Laden darf das Spiel nie crashen, ein
 * unbrauchbarer Save ist besser als eine Exception beim Start.
 *
 * Ist die Struktur dagegen korrekt, werden die state-Felder EINZELN validiert
 * und gemerged (besser als alles wegzuwerfen — ein teilweise beschädigter Save
 * soll so viel wie möglich retten):
 *   - money, blunts, bluntsTotal, lifetimeMoney, reputation (Schritt 4.1):
 *     nur finite Zahlen >= 0 übernehmen, sonst Default aus initialState();
 *   - producerCounts: nur bekannte ids (aus config.PRODUCERS) werden
 *     übernommen — unbekannte ids (manipulierter/alter Save) werden verworfen;
 *     pro bekannter id nur finite Zahl >= 0, sonst 0;
 *   - ownedUpgrades (Schritt 3.1): nur übernehmen, wenn es ein Array ist, das
 *     AUSSCHLIESSLICH bekannte Upgrade-ids (config.CLICK_UPGRADES + config.SORTEN)
 *     enthält — sonst [] (initialState-Default). Abwärtskompatibel: ein alter
 *     Save ohne das Feld → undefined → kein Array → [];
 *   - fehlende Felder -> initialState-Defaults. Abwärtskompatibilität für die
 *     Prestige-Felder (Schritt 4.1): ein alter Save ohne reputation/
 *     lifetimeMoney → undefined → isValidAmount false → Default 0.
 *
 * @param {string} json Save-String wie von serialize()
 * @returns {{ money: number, blunts: number, bluntsTotal: number, ownedUpgrades: string[], producerCounts: Record<string, number>, lifetimeMoney: number, reputation: number }}
 */
export function deserialize(json) {
  const fallback = initialState();

  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return fallback; // ungültiges JSON
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return fallback; // kein Object
  }
  // Version streng prüfen: abweichende Formate könnten nicht interpretiert werden.
  // Number.isFinite statt typeof für savedAt: auch NaN/Infinity (falsch) abweisen.
  if (data.version !== SAVE_VERSION || !Number.isFinite(data.savedAt)) {
    return fallback;
  }

  // state-Container fehlt/defekt -> leeres Objekt: alle Felder fallen dann auf
  // die initialState-Defaults zurück (identisch zum Fallback).
  const saved =
    typeof data.state === 'object' && data.state !== null && !Array.isArray(data.state)
      ? data.state
      : {};

  const state = {
    money: isValidAmount(saved.money) ? saved.money : fallback.money,
    blunts: isValidAmount(saved.blunts) ? saved.blunts : fallback.blunts,
    bluntsTotal: isValidAmount(saved.bluntsTotal) ? saved.bluntsTotal : fallback.bluntsTotal,
    ownedUpgrades:
      Array.isArray(saved.ownedUpgrades) && saved.ownedUpgrades.every((id) => BEKANNTE_UPGRADE_IDS.has(id))
        ? [...saved.ownedUpgrades] // Kopie: geteilte Referenzen zum geparsten Objekt vermeiden
        : [],
    producerCounts: {},
    // Prestige-Felder (Schritt 4.1): additives Felder, gleiches Validierungs-
    // muster wie money/bluntsTotal — finite Zahl >= 0, sonst Default 0.
    // Alter Save ohne die Felder (M2/M3) → undefined → Default 0.
    lifetimeMoney: isValidAmount(saved.lifetimeMoney) ? saved.lifetimeMoney : fallback.lifetimeMoney,
    reputation: isValidAmount(saved.reputation) ? saved.reputation : fallback.reputation,
  };
  for (const producer of PRODUCERS) {
    const count = saved.producerCounts?.[producer.id];
    state.producerCounts[producer.id] = isValidAmount(count) ? count : 0;
  }
  return state;
}

/**
 * Rechnet Offline-Ertrag nach (SPIEL.md: «Offline-Ertrag max. 8 h»).
 *
 * Wiederverwendung von update() aus game.js, weil die Reservoir-Semantik exakt
 * übereinstimmt: produzierte Blunts (bluntsPerSecond * Sekunden — inkl. der
 * automatischen Stufen-Multiplikatoren aus Schritt 3.1) gehen auf
 * bluntsTotal, das gesamte Reservoir wird sofort zum aktuellen Verkaufspreis
 * (salePrice, Schritt 3.1; ohne Sorten = SELL_PRICE_BASE) verkauft und leer
 * gesetzt. Einzig zusätzlich ist hier die 8-h-Deckelung.
 *
 * Deckelung: seconds wird per Math.min auf OFFLINE_CAP_SECONDS (28800 s = 8 h)
 * begrenzt — beliebig lange Abwesenheit bringt nie mehr als 8 h Ertrag.
 * No-op: ungültige (nicht finite) oder nicht-positive seconds lassen den State
 * exakt unverändert (update() würde das auch ablehnen; die zusätzliche
 * Absicherung hier liefert den eindeutigen Rückgabewert 0).
 *
 * @param {object} state Spielzustand (wird mutiert — außer beim No-op)
 * @param {number} seconds vergangene Zeit seit dem letzten Spielstand (s)
 * @returns {number} die effektiv verrechneten Sekunden (nach Deckelung), 0 bei
 *   No-op — Grundlage für eine künftige Anzeige («während du 2.4 h abwesend
 *   warst: …») in der UI (Schritt 2.3).
 */
export function applyOffline(state, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 0; // No-op: state bleibt exakt unverändert
  }
  const effective = Math.min(seconds, OFFLINE_CAP_SECONDS);
  update(state, effective);
  return effective;
}
