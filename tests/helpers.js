// Gemeinsame Test-Helfer (Schritt 5.5, N34) — extrahiert aus den echten
// Dopplungen in game.test.js, upgrades.test.js, prestige.test.js und
// save.test.js. Reine Helfer, kein DOM, keine Spiellogik.
//
// BEWUSST NICHT UMGESTELLT: save.test.js nutzt für seine Round-Trips eine
// eigene assertApprox-Toleranz (1e-6 «für große Werte») — der geteilte
// Helper-Default ist 1e-9. Die lokale Variante in save.test.js bleibt
// deshalb bestehen: umstellen wäre dort nicht clean (entweder alle
// Call-Sites mit explizitem epsilon antappen oder die dokumentierte
// Toleranz still verschärfen).

import assert from 'node:assert/strict';

import { PRODUCERS } from '../src/logic/config.js';

/** Standard-Toleranz für Floating-Point-Vergleiche kleiner Werte. */
const EPSILON_DEFAULT = 1e-9;

/** Floating-Point-Vergleich mit Toleranz (Default 1e-9; für große Werte das epsilon-Argument explizit setzen, z. B. 1e-6). */
export function assertApprox(actual, expected, message, epsilon = EPSILON_DEFAULT) {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `${message}: erwartet ≈ ${expected}, bekommen ${actual}`,
  );
}

/** Tiefer Klon des Zustands für «State exakt unverändert»-Vergleiche. */
export function snapshot(state) {
  return structuredClone(state);
}

/** Fixer Zeitstempel (ms) für deterministische serialize()-Aufrufe. */
export const FIXED_NOW = 1_700_000_000_000;

/** Bekannte Produzenten-ids aus der Konfiguration. */
export const PRODUCER_IDS = PRODUCERS.map((p) => p.id);
