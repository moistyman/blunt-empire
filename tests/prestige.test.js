// Unit-Tests für die Prestige-Logik «Neue Stadt» (Meilenstein 4, Schritt 4.2).
// Lauf: npm test (node --test). Reine Logik-Tests, kein DOM, kein Storage.
// Grundlage: SPIEL.md:24-27 (Ruf-Formel, +10 % Einnahmen, Reset-Umfang) und
// PLAN.md Meilenstein 4 (Design-Entscheidungen + Schritt 4.2).
// Floating-Point-Vergleiche laufen über assertApprox — Toleranz 1e-9 für
// kleine Werte (Multiplikatoren, Beträge < 1000), 1e-6 für große Werte
// (Geldbeträge im Millionenbereich); niemals === auf berechneten Gleitkommazahlen.
// State-Unveränderlichkeit wird per structuredClone + deepEqual geprüft.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { initialState } from '../src/logic/state.js';
import {
  click,
  buy,
  buyUpgrade,
  clickPower,
  update,
  prestigeMultiplier,
  prestigeGain,
  canPrestige,
  prestige,
} from '../src/logic/game.js';
import { SAVE_VERSION, serialize, deserialize, applyOffline } from '../src/logic/save.js';
import {
  PRODUCERS,
  PRESTIGE_DIVISOR,
  PRESTIGE_BONUS,
  PRESTIGE_NAME,
} from '../src/logic/config.js';

const EPS_KLEIN = 1e-9; // Toleranz für kleine Gleitkommawerte
const EPS_GROSS = 1e-6; // Toleranz für große Gleitkommawerte

/** Floating-Point-Vergleich mit Toleranz (Default: klein). */
function assertApprox(actual, expected, message, epsilon = EPS_KLEIN) {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `${message}: erwartet ≈ ${expected}, bekommen ${actual}`,
  );
}

/** Tiefer Klon des Zustands für «State exakt unverändert»-Vergleiche. */
function snapshot(state) {
  return structuredClone(state);
}

/** Bekannte Produzenten-ids aus der Konfiguration. */
const PRODUCER_IDS = PRODUCERS.map((p) => p.id);

/** Fixer Zeitstempel (ms) für deterministische serialize()-Aufrufe. */
const FIXED_NOW = 1_700_000_000_000;

describe('Config: Prestige-Werte (Schritt 4.1, SPIEL.md:24-27)', () => {
  test('PRESTIGE_DIVISOR = 1000000, PRESTIGE_BONUS = 0.1, PRESTIGE_NAME = «Neue Stadt»', () => {
    assert.equal(PRESTIGE_DIVISOR, 1_000_000, 'Ruf-Formel: lifetimeMoney / 1000000');
    assert.equal(PRESTIGE_BONUS, 0.1, 'jeder Rufpunkt gibt +10 % Einnahmen');
    assert.equal(PRESTIGE_NAME, 'Neue Stadt');
  });
});

describe('lifetimeMoney: Akkumulation nur über Einnahmen (Schritt 4.1)', () => {
  test('update(): lifetimeMoney wächst um genau den Erlös (1 maschine, 10 s → +10)', () => {
    const state = initialState();
    state.producerCounts.maschine = 1; // 1 Blunt/s
    update(state, 10);
    assertApprox(state.money, 10, 'Erlös geht auf money');
    assertApprox(state.lifetimeMoney, 10, 'derselbe Erlös geht zusätzlich auf lifetimeMoney');
  });

  test('update(): Klick-Blunts im Reservoir zählen als Einnahme (7 Klicks + update → +7)', () => {
    const state = initialState();
    for (let i = 0; i < 7; i += 1) {
      click(state);
    }
    update(state, 1); // verkauft das komplette Reservoir
    assertApprox(state.lifetimeMoney, 7, 'Auto-Verkauf der Klick-Blunts ist Einnahme');
  });

  test('buy(): Produzenten-Kauf ändert lifetimeMoney NICHT (money sinkt, Einnahmesumme bleibt)', () => {
    const state = initialState();
    state.lifetimeMoney = 100; // Cheat: Einnahmesumme direkt setzen
    state.money = 1000;
    assert.equal(buy(state, 'kumpel'), true, 'kauf bei money >= 10 muss gelingen');
    assert.equal(state.lifetimeMoney, 100, 'Kauf ist keine Einnahme — lifetimeMoney unverändert');
    assertApprox(state.money, 990, 'money sinkt um den Kaufpreis (10 $)');
  });

  test('buyUpgrade(): Upgrade-Kauf ändert lifetimeMoney NICHT', () => {
    const state = initialState();
    state.lifetimeMoney = 250;
    state.money = 500;
    assert.equal(buyUpgrade(state, 'papers'), true, 'papers kostet 50 $');
    assert.equal(state.lifetimeMoney, 250, 'Upgrade-Kauf ist keine Einnahme');
    assertApprox(state.money, 450, 'money sinkt um 50 $');
  });

  test('click() allein (ohne update) ändert lifetimeMoney NICHT — erst der Auto-Verkauf bucht', () => {
    const state = initialState();
    click(state);
    click(state);
    click(state);
    assert.equal(state.lifetimeMoney, 0, 'gedrehte Blunts ohne Verkauf sind noch keine Einnahme');
    assert.equal(state.blunts, 3, 'Reservoir ist gefüllt');
    update(state, 1);
    assertApprox(state.lifetimeMoney, 3, 'erst der Auto-Verkauf bucht die Einnahme');
  });

  test('update() mit ungültigen Sekunden (0, negativ, NaN, ±Infinity) ist No-op für lifetimeMoney', () => {
    const state = initialState();
    state.lifetimeMoney = 42;
    state.producerCounts.maschine = 1; // würde sonst Einnahmen liefern
    for (const invalid of [0, -5, NaN, Infinity, -Infinity]) {
      const vor = snapshot(state);
      update(state, invalid);
      assert.deepEqual(state, vor, `update(state, ${String(invalid)}) darf nichts ändern`);
    }
  });

  test('applyOffline() zählt lifetimeMoney mit (reuse update): 1 Fabrik, 100 s → +50000', () => {
    const state = initialState();
    state.producerCounts.fabrik = 1; // 500 Blunts/s
    const effective = applyOffline(state, 100);
    assert.equal(effective, 100, '100 s liegen unter dem Cap → voll verrechnet');
    assertApprox(state.lifetimeMoney, 50_000, 'Offline-Ertrag ist Einnahme', EPS_GROSS);
  });
});

describe('prestigeGain: Ruf-Formel exakt (SPIEL.md:25)', () => {
  test('reputation 0: lifetimeMoney 999999→0, 1M→1, 3.99M→1, 4M→2, 9.99M→3, 25M→5', () => {
    const faelle = [
      [999_999, 0], // sqrt(0.999999) < 1 → floor 0
      [1_000_000, 1], // sqrt(1) = 1
      [3_990_000, 1], // sqrt(3.99) = 1.997… → floor 1
      [4_000_000, 2], // sqrt(4) = 2
      [9_990_000, 3], // sqrt(9.99) = 3.16… → floor 3 (floor-Verhalten)
      [25_000_000, 5], // sqrt(25) = 5
    ];
    for (const [lifetimeMoney, erwartet] of faelle) {
      const state = initialState();
      state.lifetimeMoney = lifetimeMoney;
      assert.equal(prestigeGain(state), erwartet, `lifetimeMoney ${lifetimeMoney} → gain ${erwartet}`);
    }
  });

  test('Gain ist das Delta zum bereits besessenen Ruf: rep 1 bei 4M → 1; rep 2 bei 4M → 0; rep 2 bei 9M → 1', () => {
    const state = initialState();
    state.lifetimeMoney = 4_000_000; // Gesamt-Ruf = floor(sqrt(4)) = 2
    state.reputation = 1;
    assert.equal(prestigeGain(state), 1, 'Gain = Gesamt-Ruf − besessener Ruf = 2 − 1');
    state.reputation = 2;
    assert.equal(prestigeGain(state), 0, 'besessener Ruf deckt Gesamt-Ruf → Gain 0');
    state.lifetimeMoney = 9_000_000; // Gesamt-Ruf = 3
    assert.equal(prestigeGain(state), 1, 'Gain = 3 − 2 = 1');
  });

  test('Clamp: reputation 5 bei lifetimeMoney 4M (Gesamt-Ruf 2) → gain 0, nie negativ', () => {
    const state = initialState();
    state.reputation = 5;
    state.lifetimeMoney = 4_000_000;
    assert.equal(prestigeGain(state), 0, 'Math.max(0, …) schützt vor negativen Werten');
  });

  test('prestigeGain/canPrestige/prestigeMultiplier sind Pure-Funktionen (State unverändert)', () => {
    const state = initialState();
    state.reputation = 2;
    state.lifetimeMoney = 4_000_000;
    const vor = snapshot(state);
    prestigeGain(state);
    canPrestige(state);
    prestigeMultiplier(state);
    assert.deepEqual(state, vor, 'Lesende Helfer dürfen den State nicht mutieren');
  });
});

describe('prestigeMultiplier: +10 % Einnahmen pro Rufpunkt (SPIEL.md:26)', () => {
  test('Multiplikator = 1 + PRESTIGE_BONUS × reputation (Toleranz 1e-9)', () => {
    const faelle = [
      [0, 1],
      [1, 1.1],
      [2, 1.2],
      [3, 1.3],
      [5, 1.5],
    ];
    for (const [reputation, erwartet] of faelle) {
      const state = initialState();
      state.reputation = reputation;
      assertApprox(
        prestigeMultiplier(state),
        erwartet,
        `reputation ${reputation} → Multiplikator ${erwartet}`,
      );
    }
  });
});

describe('canPrestige: Grenze Gewinn ≥ 1 (Design-Entscheidung PLAN.md M4)', () => {
  test('lifetimeMoney 999999 → false; 1M → true (bei reputation 0)', () => {
    const knapp = initialState();
    knapp.lifetimeMoney = 999_999;
    assert.equal(canPrestige(knapp), false, 'unter 1M ist kein Rufpunkt zu holen');

    const genau = initialState();
    genau.lifetimeMoney = 1_000_000;
    assert.equal(canPrestige(genau), true, 'ab genau 1M ist der erste Rufpunkt drin');
  });

  test('Schwelle zählt zum besessenen Ruf: reputation 2, 4M (Gain 0) → false; 9.99M (Gain 1) → true', () => {
    const state = initialState();
    state.reputation = 2;
    state.lifetimeMoney = 4_000_000; // Gesamt-Ruf 2 → Gain 0
    assert.equal(canPrestige(state), false);
    state.lifetimeMoney = 9_990_000; // Gesamt-Ruf 3 → Gain 1
    assert.equal(canPrestige(state), true);
  });
});

describe('prestige(): Misserfolg (Gain < 1) — State exakt unverändert', () => {
  test('Gain 0 (lifetimeMoney < 1M) → false, deep-equal unverändert', () => {
    const state = initialState();
    state.money = 5000;
    state.blunts = 3;
    state.bluntsTotal = 120;
    state.producerCounts.kumpel = 5;
    state.ownedUpgrades = ['papers'];
    state.lifetimeMoney = 999_999; // Gesamt-Ruf 0 → Gain 0
    const vor = snapshot(state);

    assert.equal(prestige(state), false, 'prestige() verweigert bei Gain < 1');
    assert.deepEqual(state, vor, 'bei Misserfolg darf sich am State nichts ändern');
  });

  test('besessener Ruf deckt Gesamt-Ruf (reputation 2, 4M) → false, unverändert', () => {
    const state = initialState();
    state.reputation = 2;
    state.lifetimeMoney = 4_000_000; // Gesamt-Ruf 2 → Gain 0
    state.money = 700;
    const vor = snapshot(state);

    assert.equal(prestige(state), false);
    assert.deepEqual(state, vor);
  });
});

describe('prestige(): Erfolg «Neue Stadt» (SPIEL.md:27)', () => {
  test('Reset komplett + Bleibendes erhalten: reputation 0→2 bei 4M; money/blunts/producerCounts/ownedUpgrades leer; lifetimeMoney/bluntsTotal bleiben', () => {
    const state = initialState();
    state.money = 1234.5;
    state.blunts = 7; // Reservoir wird mitgeleert
    state.bluntsTotal = 9876;
    state.producerCounts.kumpel = 3;
    state.producerCounts.maschine = 2;
    state.producerCounts.fabrik = 1;
    state.ownedUpgrades = ['papers', 'blauerSamt'];
    state.lifetimeMoney = 4_000_000; // Gesamt-Ruf 2 → Gain 2
    const upgradesVor = state.ownedUpgrades;

    assert.equal(prestige(state), true, 'Gain ≥ 1 → Prestige gelingt');

    assert.equal(state.reputation, 2, 'reputation += prestigeGain (0 + 2)');
    assert.equal(state.money, 0, 'Geld-Reset');
    assert.equal(state.blunts, 0, 'Reservoir-Reset');
    for (const id of PRODUCER_IDS) {
      assert.equal(state.producerCounts[id], 0, `Produzent ${id} zurückgesetzt`);
    }
    assert.deepEqual(state.ownedUpgrades, [], 'Upgrades/Sorten-Reset');
    assert.notEqual(state.ownedUpgrades, upgradesVor, 'ownedUpgrades ist ein neues Array (kein Alias)');
    assert.equal(state.lifetimeMoney, 4_000_000, 'lifetimeMoney BLEIBT (Ruf-Basis, nie zurückgesetzt)');
    assert.equal(state.bluntsTotal, 9876, 'bluntsTotal BLEIBT (Statistik, nie zurückgesetzt)');
  });

  test('reputation akkumuliert über mehrere Prestiges: 4M → Prestige (rep 2) → 9M → Prestige (rep 3)', () => {
    const state = initialState();
    state.lifetimeMoney = 4_000_000; // Gain 2
    assert.equal(prestige(state), true);
    assert.equal(state.reputation, 2);

    state.lifetimeMoney = 9_000_000; // Gesamt-Ruf 3 → Gain 1
    assert.equal(prestige(state), true);
    assert.equal(state.reputation, 3, 'reputation summiert sich über Prestiges');
    assert.equal(state.lifetimeMoney, 9_000_000, 'lifetimeMoney wächst weiter und wird nie zurückgesetzt');
  });
});

describe('Prestige-Effekt auf Einnahmen (update, Schritt 4.1)', () => {
  test('Reservoir-Verkauf mit Ruf 3: 10 Blunts à 1 $ × 1.3 → 13 auf money UND lifetimeMoney', () => {
    const state = initialState();
    state.reputation = 3; // Multiplikator 1.3
    state.blunts = 10; // Reservoir gezielt setzen (keine Produzenten)
    update(state, 1);
    assertApprox(state.money, 13, '10 × salePrice 1 × 1.3');
    assertApprox(state.lifetimeMoney, 13, 'derselbe Erlös bucht auf lifetimeMoney');
    assert.equal(state.blunts, 0, 'Reservoir komplett verkauft');
  });

  test('Prestige × Sorte: 1 Sorte (salePrice 2), Ruf 3, 10 Blunts → 26', () => {
    const state = initialState();
    state.reputation = 3;
    state.ownedUpgrades = ['blauerSamt']; // salePrice = 1 × 2^1 = 2
    state.blunts = 10;
    update(state, 1);
    assertApprox(state.money, 26, '10 × 2 × 1.3 — salePrice bleibt ROH, Prestige multipliziert darüber');
    assertApprox(state.lifetimeMoney, 26, 'Erlös bucht auf lifetimeMoney');
  });

  test('Produktions-Erlös mit Prestige: 1 maschine, reputation 1, 10 s → +11', () => {
    const state = initialState();
    state.reputation = 1; // Multiplikator 1.1
    state.producerCounts.maschine = 1; // 1 Blunt/s
    update(state, 10);
    assertApprox(state.money, 11, '10 produzierte Blunts à 1 $ × 1.1');
    assertApprox(state.lifetimeMoney, 11, 'Produktionserlös bucht auf lifetimeMoney');
  });

  test('ohne Prestige (reputation 0) ist der Multiplikator 1 → Verhalten unverändert', () => {
    const state = initialState();
    for (let i = 0; i < 10; i += 1) {
      click(state);
    }
    update(state, 1);
    assertApprox(state.money, 10, '10 Klick-Blunts à 1 $ — kein Bonus');
    assertApprox(state.lifetimeMoney, 10, 'Einnahme ohne Bonus');
  });
});

describe('applyOffline × Prestige', () => {
  test('Offline-Ertrag mit Ruf 2: 1 Fabrik, 100 s → lifetimeMoney +50000 × 1.2 = 60000', () => {
    const state = initialState();
    state.reputation = 2; // Multiplikator 1.2
    state.producerCounts.fabrik = 1; // 500/s

    const effective = applyOffline(state, 100);

    assert.equal(effective, 100);
    assertApprox(state.lifetimeMoney, 60_000, 'Offline-Ertrag trägt den Prestige-Bonus ein', EPS_GROSS);
    assertApprox(state.money, 60_000, 'money und lifetimeMoney wachsen synchron', EPS_GROSS);
  });

  test('Cap wirkt weiterhin: 999999 s → Rückgabe 28800, lifetimeMoney nur +500×28800 = 14.4M', () => {
    const state = initialState();
    state.producerCounts.fabrik = 1; // 500/s, reputation 0 → Multiplikator 1

    const effective = applyOffline(state, 999_999);

    assert.equal(effective, 28_800, 'auf OFFLINE_CAP_SECONDS gedeckelt');
    assert.equal(state.lifetimeMoney, 500 * 28_800, 'lifetimeMoney wächst nur bis zum Cap (exakt: Ganzzahlen)');
  });

  test('Cap × Prestige: reputation 2, 999999 s → lifetimeMoney = 500×28800×1.2 = 17.28M (Toleranz 1e-6)', () => {
    const state = initialState();
    state.reputation = 2;
    state.producerCounts.fabrik = 1;

    const effective = applyOffline(state, 999_999);

    assert.equal(effective, 28_800);
    assertApprox(state.lifetimeMoney, 500 * 28_800 * 1.2, 'gedeckelter Offline-Ertrag mit Bonus', EPS_GROSS);
  });
});

describe('Save: Prestige-Felder (additiv, SAVE_VERSION bleibt 1)', () => {
  test('Round-Trip behält reputation = 2 und lifetimeMoney = 12345', () => {
    const state = initialState();
    state.reputation = 2;
    state.lifetimeMoney = 12_345;
    state.money = 99;
    state.bluntsTotal = 500;
    state.producerCounts.kumpel = 2;

    const loaded = deserialize(serialize(state, FIXED_NOW));

    assert.equal(loaded.reputation, 2, 'reputation überlebt den Round-Trip');
    assert.equal(loaded.lifetimeMoney, 12_345, 'lifetimeMoney überlebt den Round-Trip');
    assert.deepEqual(loaded, state, 'kompletter State-Kern deep-equal');
  });

  test('Serialize schreibt reputation/lifetimeMoney in den Save (Version bleibt 1)', () => {
    const state = initialState();
    state.reputation = 2;
    state.lifetimeMoney = 12_345;

    const data = JSON.parse(serialize(state, FIXED_NOW));

    assert.equal(data.version, SAVE_VERSION, 'additive Felder erzwingen keine Versions-Erhöhung');
    assert.equal(data.state.reputation, 2);
    assert.equal(data.state.lifetimeMoney, 12_345);
  });

  test('alter Save OHNE Prestige-Felder (M2/M3-Format) → reputation 0, lifetimeMoney 0, Rest gerettet', () => {
    const alterSave = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: {
        money: 777,
        blunts: 3,
        bluntsTotal: 5000,
        ownedUpgrades: ['papers'],
        producerCounts: { kumpel: 2 },
        // reputation/lifetimeMoney fehlen bewusst (Altsave)
      },
    });

    const loaded = deserialize(alterSave);

    assert.equal(loaded.reputation, 0, 'fehlendes reputation → Default 0');
    assert.equal(loaded.lifetimeMoney, 0, 'fehlendes lifetimeMoney → Default 0');
    assert.equal(loaded.money, 777, 'übrige Felder werden gerettet');
    assert.equal(loaded.bluntsTotal, 5000);
    assert.equal(loaded.producerCounts.kumpel, 2);
    assert.deepEqual(loaded.ownedUpgrades, ['papers']);
  });

  test('manipulierte Werte (reputation "x", lifetimeMoney -5, null) → Defaults 0, Rest gerettet', () => {
    const manipuliert = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: {
        money: 100,
        blunts: 0,
        bluntsTotal: 42,
        ownedUpgrades: [],
        producerCounts: {},
        reputation: 'x',
        lifetimeMoney: -5,
      },
    });
    const loaded = deserialize(manipuliert);
    assert.equal(loaded.reputation, 0, 'String ist keine gültige Zahl → Default 0');
    assert.equal(loaded.lifetimeMoney, 0, 'negativ ist keine gültige Summe → Default 0');
    assert.equal(loaded.money, 100, 'gültige Felder bleiben');

    const manipuliert2 = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: {
        money: 100,
        blunts: 0,
        bluntsTotal: 42,
        ownedUpgrades: [],
        producerCounts: {},
        reputation: null,
        lifetimeMoney: null,
      },
    });
    const loaded2 = deserialize(manipuliert2);
    assert.equal(loaded2.reputation, 0);
    assert.equal(loaded2.lifetimeMoney, 0);
  });
});

describe('Integration: kompletter Prestige-Zyklus', () => {
  test('Einnahmen bis 4M → Prestige → frischer Run mit Bonus (rep 2 → 1.2) und Upgrade-Neukauf', () => {
    // Schritt 1: lifetimeMoney bis ≥ 4M bringen.
    // Cheat (dokumentiert gemäss Auftrag): lifetimeMoney direkt setzen.
    // Alternative ohne Cheat: 1 Fabrik (500/s) über 8000 s = 4M — würde aber
    // den Offline-Cap-Pfad unverhältnismäßig strapazieren.
    const state = initialState();
    state.lifetimeMoney = 4_000_000;
    assert.equal(prestigeGain(state), 2, 'Gesamt-Ruf floor(sqrt(4)) = 2');

    // Schritt 2: Prestige durchführen.
    assert.equal(prestige(state), true);
    assert.equal(state.reputation, 2);
    assert.equal(state.money, 0, 'frischer Run: kein Startkapital');
    for (const id of PRODUCER_IDS) {
      assert.equal(state.producerCounts[id], 0, `frischer Run: ${id} auf 0`);
    }
    assert.deepEqual(state.ownedUpgrades, []);
    assertApprox(prestigeMultiplier(state), 1.2, 'reputation 2 → Multiplikator 1.2 (nicht 1.3 — das wäre rep 3)');

    // Schritt 3: Klicks produzieren mit Bonus: 1 Klick = 1 Blunt → Verkauf 1 × 1 × 1.2 = 1.2.
    click(state);
    update(state, 1);
    assertApprox(state.money, 1.2, 'Klick-Verkauf mit 1.2er-Bonus');
    assertApprox(state.lifetimeMoney, 4_000_000 + 1.2, 'lifetimeMoney wächst NACH dem Prestige weiter', EPS_GROSS);

    // Schritt 4: Upgrade-Käufe sind neu möglich (ownedUpgrades wurde geleert).
    state.money = 100; // Cheat: Startkapital für den Test
    assert.equal(buyUpgrade(state, 'papers'), true, 'papers (50 $) ist nach dem Reset wieder kaufbar');
    assert.equal(buyUpgrade(state, 'papers'), false, 'Einmal-Kauf: zweiter Kauf derselben id schlägt fehl');
    assert.deepEqual(state.ownedUpgrades, ['papers']);
    assert.equal(clickPower(state), 2, 'Klickstärke ×2 nach papers-Kauf');
    assert.equal(state.lifetimeMoney, 4_000_000 + 1.2, 'lifetimeMoney bleibt auch durch Käufe erhalten');
  });
});
