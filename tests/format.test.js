// Unit-Tests für die Zahlenformatierung von Blunt Empire (Meilenstein 1, Schritt 1.3).
// Lauf: npm test (node --test). Reine Logik-Tests, kein DOM.
// Erwartungswerte gemäss dokumentierter Spec (SPIEL.md «Grosse Zahlen als 1.2K,
// 3.4M, 5.6B» + JSDoc in src/logic/format.js):
//   - < 1000:  normale Schreibweise, max. 2 Nachkommastellen, keine überflüssigen
//              Nullen, keine Tausendertrennzeichen.
//   - >= 1000: Kurzformat mit 1 Nachkommastelle + Suffix K/M/B/T/Qa bei
//              1e3/1e6/1e9/1e12/1e15 — gerundet, nicht trunciert.
//   - Ab 1e18 bleibt die Zahl in der Qa-Stufe (z. B. "2500Qa").
//   - Negative behalten das Vorzeichen; NaN/Infinity gehen als Text durch.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { formatNumber } from '../src/logic/format.js';

describe('formatNumber — unter 1000 (normale Schreibweise)', () => {
  test('Ganzzahlen ohne Dezimalstellen und ohne Tausendertrennzeichen', () => {
    assert.equal(formatNumber(950), '950');
    assert.equal(formatNumber(999), '999');
    assert.equal(formatNumber(1), '1');
    assert.equal(formatNumber(0), '0');
  });

  test('max. 2 Nachkommastellen, ohne überflüssige Nullen', () => {
    assert.equal(formatNumber(0.5), '0.5');
    assert.equal(formatNumber(12.5), '12.5');
    assert.equal(formatNumber(12.34), '12.34');
    assert.equal(formatNumber(0.25), '0.25');
  });

  test('wird auf 2 Nachkommastellen gerundet, nicht trunciert: 0.125 → 0.13', () => {
    // Truncation würde 0.12 liefern; die Spec verlangt Rundung.
    assert.equal(formatNumber(0.125), '0.13');
  });

  test('Grenze 1000: 999.99 bleibt normal, 999.999 rundet gemäss Doku auf 1K über', () => {
    // 999.99 ist < 1000 und hat genau 2 Nachkommastellen → normale Schreibweise.
    assert.equal(formatNumber(999.99), '999.99');
    // Dokumentierter Edge-Case (format.js JSDoc, Zeile 48): Rundung darf die
    // Grenze überschreiben — 999.999 → "1K" statt "1000".
    assert.equal(formatNumber(999.999), '1K');
  });
});

describe('formatNumber — Kurzformat (>= 1000)', () => {
  test('K-Grenzen: 1000 → 1K, 1234 → 1.2K, 1500 → 1.5K', () => {
    assert.equal(formatNumber(1000), '1K');
    assert.equal(formatNumber(1234), '1.2K');
    assert.equal(formatNumber(1500), '1.5K');
  });

  test('Runden statt Truncieren: 9999 → 10K (nicht 9.9K)', () => {
    assert.equal(formatNumber(9999), '10K');
  });

  test('Stufen M, B, T, Qa mit je 1 Nachkommastelle', () => {
    assert.equal(formatNumber(1e6), '1M');
    assert.equal(formatNumber(3.4e6), '3.4M');
    assert.equal(formatNumber(1e9), '1B');
    assert.equal(formatNumber(5.6e9), '5.6B');
    assert.equal(formatNumber(1e12), '1T');
    assert.equal(formatNumber(1e15), '1Qa');
  });

  test('ab 1e18 bleibt die Qa-Stufe: 2.5e18 → 2500Qa', () => {
    assert.equal(formatNumber(2.5e18), '2500Qa');
  });
});

describe('formatNumber — Sonderfälle', () => {
  test('Negative behalten das Vorzeichen', () => {
    assert.equal(formatNumber(-1234), '-1.2K');
    assert.equal(formatNumber(-950), '-950');
    assert.equal(formatNumber(-0.5), '-0.5');
  });

  test('NaN und ±Infinity gehen als Text durch, kein Crash', () => {
    assert.equal(formatNumber(NaN), 'NaN');
    assert.equal(formatNumber(Infinity), 'Infinity');
    assert.equal(formatNumber(-Infinity), '-Infinity');
  });

  test('0 → «0»', () => {
    assert.equal(formatNumber(0), '0');
  });
});

// M1-Kosmetik (Schritt 5.6): «-0»-Guard — rundet ein negativer Wert auf 0
// (Anzeigetext «0»), faellt das Vorzeichen weg. Quelle: format.js
// (Betrag-zuerst + Guard am Ende), JSDoc dort.
describe('formatNumber — «-0»-Guard (Schritt 5.6, M1)', () => {
  test('Negative, die auf «0» runden, verlieren das Vorzeichen', () => {
    assert.equal(formatNumber(-0.0000001), '0', 'Auftragswert: -0.0000001 → «0», nicht «-0»');
    assert.equal(formatNumber(-0.001), '0');
    assert.equal(formatNumber(-0.0049), '0', 'toFixed(2) → "0.00" → trimZeros → «0»');
    assert.equal(formatNumber(-0.004), '0');
    assert.equal(formatNumber(-0), '0', 'JS: -0 < 0 ist false — lief schon vorher als «0»');
  });

  test('Kleine Negative MIT Darstellung behalten das Vorzeichen', () => {
    assert.equal(formatNumber(-0.005), '-0.01', 'Rundung ergibt «0.01» ≠ «0» → Vorzeichen bleibt');
    assert.equal(formatNumber(-0.01), '-0.01');
    assert.equal(formatNumber(-0.5), '-0.5');
    assert.equal(formatNumber(-1), '-1');
    assert.equal(formatNumber(0.001), '0', 'Positiv unveraendert (Guard ist negativ-spezifisch)');
  });

  test('Grosse Betraege bleiben unveraendert — der Guard wirkt nur auf «0»', () => {
    assert.equal(formatNumber(-1234), '-1.2K');
    assert.equal(formatNumber(-1e6), '-1M');
    assert.equal(formatNumber(-5.6e9), '-5.6B');
    assert.equal(formatNumber(-999.999), '-1K', 'Rundung ueber 1000: Betrag «1K» ≠ «0» → Vorzeichen bleibt');
  });
});

describe('formatNumber — Rückgabetyp', () => {
  test('jede Rückgabe ist ein String (auch für Sonderwerte)', () => {
    const faelle = [
      0,
      0.5,
      12.5,
      950,
      999,
      999.99,
      999.999,
      1000,
      1234,
      9999,
      1e6,
      3.4e6,
      1e9,
      5.6e9,
      1e12,
      1e15,
      2.5e18,
      -1234,
      NaN,
      Infinity,
      -Infinity,
    ];
    for (const input of faelle) {
      const output = formatNumber(input);
      assert.equal(
        typeof output,
        'string',
        `formatNumber(${String(input)}) muss einen String zurückgeben`,
      );
    }
  });
});