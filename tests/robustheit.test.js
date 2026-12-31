// Robustheits-Tests für Schritt 5.5 «Save-/Logik-Robustheit + Cleanup».
// Lauf: node --test. Reine Logik-Tests, kein DOM, kein Storage.
//
// Abgedeckt (PLAN.md, Schritt 5.5):
//   - N31: ownedUpgrades in deserialize wird PER-ID gerettet + deduppt
//     (keine all-or-nothing-Mechanik mehr),
//   - F2:  korruptes savedAt (fehlend/String/NaN/Infinity) verwirft den Save
//     nicht mehr komplett — der REST des States wird gerettet; über den
//     main.js-Guard (gespiegelt als offlineSekundenWieMainJS) gibt es 0 s
//     Offline, also KEINE Nachzahlung; strukturelle Korruption fällt weiter
//     auf initialState(),
//   - N43: alle Zahl-Felder werden in deserialize auf
//     [0, Number.MAX_SAFE_INTEGER] geclamped (sichereZahl) — ohne Rundung,
//   - Epsilon-Kaufchecks: buy()/buyUpgrade() erlauben Kauf bei
//     money + PURCHASE_EPSILON >= Preis, Guthaben wird nie negativ,
//   - N32: erreichteStufen(count) ist exportiert, die Grenzwerte kommen aus
//     config.PRODUCER_MILESTONES, milestoneMultiplier leitet daraus ab,
//   - N35: config.ALL_UPGRADES ist die kanonische Liste — game.js (Käufe)
//     und save.js (Validierung) nutzen dieselbe Quelle.
//
// STYLING-ENTSCHEIDUNG (eigene Datei statt Verteilung über save/game.test.js):
// 5.5 ist ein quer über save.js, game.js und config.js liegendes Thema —
// eine geschlossene Suite macht den 5.5-Delta in EINER Datei auditierbar und
// lässt die bestehenden Test-Dateien (die ihre Meilensteine dokumentieren)
// unangetastet, bis N34/N31 sie ohnehin nur minimal berühren.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { initialState } from '../src/logic/state.js';
import { SAVE_VERSION, serialize, deserialize, applyOffline } from '../src/logic/save.js';
import { buy, buyUpgrade, erreichteStufen, milestoneMultiplier } from '../src/logic/game.js';
import {
  PURCHASE_EPSILON,
  ALL_UPGRADES,
  CLICK_UPGRADES,
  SORTEN,
  PRODUCER_MILESTONES,
} from '../src/logic/config.js';
import { snapshot, FIXED_NOW } from './helpers.js';

// ---------------------------------------------------------------------------
// N31: ownedUpgrades — Per-ID-Rettung + Dedup in deserialize
// ---------------------------------------------------------------------------

describe('N31: ownedUpgrades — Per-ID-Rettung + Dedup (src/logic/save.js)', () => {
  const saveMitUpgrades = (ownedUpgrades) =>
    JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: { money: 10, ownedUpgrades },
    });

  test('gemischte Liste: gültige ids werden per-id gerettet, unbekannte/Nicht-Strings/Duplikate einzeln verworfen', () => {
    const loaded = deserialize(
      saveMitUpgrades(['papers', 'gibtEsNicht', 'blauerSamt', 42, null, 'papers', 'sonnenschein', {}]),
    );

    assert.deepEqual(
      loaded.ownedUpgrades,
      ['papers', 'blauerSamt', 'sonnenschein'],
      'nur bekannte ids, erstes Vorkommen zählt, Reihenfolge erhalten',
    );
    assert.equal(loaded.money, 10, 'der Rest des Saves wird gerettet (kein all-or-nothing)');
  });

  test('Dedup: Mehrfach-Vorkommen kollabieren aufs erste (Reihenfolge bleibt)', () => {
    const loaded = deserialize(saveMitUpgrades(['papers', 'papers', 'sonnenschein', 'papers']));

    assert.deepEqual(loaded.ownedUpgrades, ['papers', 'sonnenschein']);
  });

  test('Gegenprobe: ALLE bekannten ids (config.ALL_UPGRADES) werden durchgelassen — orderungeabhängig erhalten', () => {
    const ids = ALL_UPGRADES.map((u) => u.id).reverse(); // bewusst NICHT in config-Reihenfolge
    const loaded = deserialize(saveMitUpgrades(ids));

    assert.deepEqual(loaded.ownedUpgrades, ids, 'Filter verwirft nur UNBEKANNTE — er sortiert nicht');
  });

  test('Feld ist kein Array (null/String/Zahl/Object) oder fehlt ganz → []', () => {
    for (const wert of [null, 'papers', 42, {}]) {
      assert.deepEqual(
        deserialize(saveMitUpgrades(wert)).ownedUpgrades,
        [],
        `wert=${String(wert)} → []`,
      );
    }
    // fehlendes Feld: key wird komplett weggelassen (Altsave M2)
    const ohneFeld = JSON.stringify({ version: SAVE_VERSION, savedAt: FIXED_NOW, state: {} });
    assert.deepEqual(deserialize(ohneFeld).ownedUpgrades, [], 'fehlendes Feld → []');
  });

  test('Round-Trip: ownedUpgrades überleben serialize → deserialize unverändert (Reihenfolge)', () => {
    const state = initialState();
    state.ownedUpgrades = ['sonnenschein', 'papers']; // bewusst nicht in config-Reihenfolge

    const loaded = deserialize(serialize(state, FIXED_NOW));

    assert.deepEqual(loaded.ownedUpgrades, ['sonnenschein', 'papers']);
    assert.deepEqual(loaded, state, 'kompletter State-Kern deep-equal');
  });
});

// ---------------------------------------------------------------------------
// F2: korruptes savedAt rettet den State — keine Offline-Nachzahlung
// ---------------------------------------------------------------------------

describe('F2: korruptes savedAt rettet den State (src/logic/save.js + main.js-Guard)', () => {
  // SPIEGELUNG des savedAt-Guards aus src/main.js (Lade-Abschnitt, offlineSekunden):
  // nur typeof number + finite zählt als Offline-Zeit, sonst 0 s. main.js ist in
  // Schritt 5.5 bewusst NICHT geändert — dieser Guard ist die Stelle, die über
  // die Offline-Sekunden entscheidet (deserialize gibt nur den State zurück).
  function offlineSekundenWieMainJS(rohSave) {
    try {
      const savedAt = JSON.parse(rohSave).savedAt;
      if (typeof savedAt === 'number' && Number.isFinite(savedAt)) {
        return (Date.now() - savedAt) / 1000;
      }
    } catch {
      return 0;
    }
    return 0;
  }

  const validerStatePayload = () => ({
    money: 777,
    blunts: 3,
    bluntsTotal: 50,
    ownedUpgrades: ['papers'],
    producerCounts: { kumpel: 2 },
    lifetimeMoney: 999,
    reputation: 4,
    unlockedAchievements: ['erste-zug'],
  });

  const saveMitSavedAt = (savedAt) =>
    JSON.stringify({ version: SAVE_VERSION, savedAt, state: validerStatePayload() });

  // undefined → JSON.stringify lässt den Key ganz weg = «savedAt fehlt».
  // Hinweis Rest-Edge (dokumentiert in save.js): 0 und -5 sind NUMERISCH
  // gültig und bestehen den main.js-Guard — schließen lässt sich das nur mit
  // einer main.js-Anpassung (Kandidat für die Glue-Bündelung F5 in 5.6).
  const korrupteSavedAts = [
    ['fehlend', undefined],
    ['String "x"', 'x'],
    ['NaN (JSON → null)', NaN],
    ['Infinity (JSON → null)', Infinity],
    ['0 (numerisch gültig — Rest-Edge)', 0],
    ['-5 (numerisch gültig — Rest-Edge)', -5],
  ];

  test('korruptes savedAt → der REST des States wird gerettet (KEIN initialState-Fallback)', () => {
    for (const [name, savedAt] of korrupteSavedAts) {
      const loaded = deserialize(saveMitSavedAt(savedAt));

      assert.equal(loaded.money, 777, `${name}: money gerettet`);
      assert.equal(loaded.blunts, 3, `${name}: blunts gerettet`);
      assert.equal(loaded.bluntsTotal, 50, `${name}: bluntsTotal gerettet`);
      assert.deepEqual(loaded.ownedUpgrades, ['papers'], `${name}: ownedUpgrades gerettet`);
      assert.equal(loaded.producerCounts.kumpel, 2, `${name}: producerCounts gerettet`);
      assert.equal(loaded.lifetimeMoney, 999, `${name}: lifetimeMoney gerettet`);
      assert.equal(loaded.reputation, 4, `${name}: reputation gerettet`);
      assert.deepEqual(loaded.unlockedAchievements, ['erste-zug'], `${name}: Erfolge gerettet`);
    }
  });

  test('Guard-fehlende savedAts (fehlend/"x"/NaN/Infinity) → 0 s Offline → applyOffline No-op (KEINE Nachzahlung)', () => {
    const guardFehlend = korrupteSavedAts.filter(
      ([, savedAt]) => typeof savedAt !== 'number' || !Number.isFinite(savedAt),
    );
    assert.equal(
      guardFehlend.length,
      4,
      'fehlend/"x"/NaN/Infinity fallen durch den Guard; 0/-5 bestehen ihn (Rest-Edge, s. save.js)',
    );

    for (const [name, savedAt] of guardFehlend) {
      const json = saveMitSavedAt(savedAt);

      const sekunden = offlineSekundenWieMainJS(json);
      assert.equal(sekunden, 0, `${name}: main.js-Guard → 0 s Offline`);

      const state = deserialize(json); // State ist dank F2 gerettet
      const vor = snapshot(state);
      assert.equal(applyOffline(state, sekunden), 0, `${name}: applyOffline ist No-op`);
      assert.deepEqual(state, vor, `${name}: State exakt unverändert — kein Offline-Ertrag`);
    }
  });

  test('strukturelle Korruption fällt weiter auf initialState() — auch bei sonst gültigem State-Payload', () => {
    const faelle = [
      ['ungültiges JSON', 'nicht-json'],
      ['Array statt Object', '[]'],
      ['null', 'null'],
      ['Versions-Mismatch (999)', JSON.stringify({ version: 999, savedAt: FIXED_NOW, state: validerStatePayload() })],
    ];

    for (const [name, input] of faelle) {
      const loaded = deserialize(input);
      assert.deepEqual(loaded, initialState(), `${name}: initialState-Fallback`);
      assert.notEqual(loaded.money, 777, `${name}: strukturierter Fallback verwirft den Payload`);
    }
  });
});

// ---------------------------------------------------------------------------
// N43: Zahl-Felder geclamped auf [0, Number.MAX_SAFE_INTEGER]
// ---------------------------------------------------------------------------

describe('N43: Zahl-Felder-Clamp in deserialize (sichereZahl)', () => {
  const cap = Number.MAX_SAFE_INTEGER;

  const saveMit = (feldWerte) =>
    JSON.stringify({ version: SAVE_VERSION, savedAt: FIXED_NOW, state: feldWerte });

  test('über dem Cap: 1e308 → Number.MAX_SAFE_INTEGER (je Geld-Feld)', () => {
    const loaded = deserialize(
      saveMit({ money: 1e308, blunts: 1e308, bluntsTotal: 1e308, lifetimeMoney: 1e308, reputation: 1e308 }),
    );

    assert.equal(loaded.money, cap);
    assert.equal(loaded.blunts, cap);
    assert.equal(loaded.bluntsTotal, cap);
    assert.equal(loaded.lifetimeMoney, cap);
    assert.equal(loaded.reputation, cap);
  });

  test('ungültig/negativ → 0: -5, "x", null, NaN (JSON → null), true, {} — je Geld-Feld', () => {
    for (const wert of [-5, 'x', null, NaN, true, {}]) {
      const loaded = deserialize(
        saveMit({ money: wert, blunts: wert, bluntsTotal: wert, lifetimeMoney: wert, reputation: wert }),
      );

      assert.equal(loaded.money, 0, `money=${String(wert)} → 0`);
      assert.equal(loaded.blunts, 0, `blunts=${String(wert)} → 0`);
      assert.equal(loaded.bluntsTotal, 0, `bluntsTotal=${String(wert)} → 0`);
      assert.equal(loaded.lifetimeMoney, 0, `lifetimeMoney=${String(wert)} → 0`);
      assert.equal(loaded.reputation, 0, `reputation=${String(wert)} → 0`);
    }
  });

  test('producerCounts-Werte: gleicher Clamp je id (1e308 → Cap, -5 → 0, "x" → 0, Cap bleibt)', () => {
    const loaded = deserialize(
      saveMit({
        producerCounts: { kumpel: 1e308, maschine: -5, growbox: 'x', fabrik: cap, gewachshaus: 0 },
      }),
    );

    assert.equal(loaded.producerCounts.kumpel, cap, '1e308 → Cap');
    assert.equal(loaded.producerCounts.maschine, 0, 'negativ → 0');
    assert.equal(loaded.producerCounts.growbox, 0, 'Nicht-Zahl → 0');
    assert.equal(loaded.producerCounts.fabrik, cap, 'Cap bleibt unverändert');
    assert.equal(loaded.producerCounts.gewachshaus, 0);
  });

  test('KEINE Rundung: gültige Bruchwerte bleiben exakt; MAX_SAFE_INTEGER+1 → Cap', () => {
    const loaded = deserialize(
      saveMit({ money: 0.5, blunts: 1234.56789, producerCounts: { kumpel: cap + 1 } }),
    );

    assert.equal(loaded.money, 0.5, 'Bruchwerte werden nicht gerundet');
    assert.equal(loaded.blunts, 1234.56789);
    assert.equal(loaded.producerCounts.kumpel, cap, '2^53 (Cap + 1) → Cap');
  });
});

// ---------------------------------------------------------------------------
// Epsilon-Kaufchecks (PURCHASE_EPSILON)
// ---------------------------------------------------------------------------

describe('Epsilon-Kaufchecks (config.PURCHASE_EPSILON, game.js buy/buyUpgrade)', () => {
  test('config: PURCHASE_EPSILON = 1e-9', () => {
    assert.equal(PURCHASE_EPSILON, 1e-9);
  });

  test('buy(): money = Preis − 1e-12 → Kauf gelingt (Float-Safe-Guard), Guthaben exakt 0', () => {
    const state = initialState();
    state.money = 10 - 1e-12; // knapp UNTER dem kumpel-Preis (10) — ohne Guard abgelehnt
    const vor = snapshot(state);
    assert.ok(vor.money < 10, 'Vorbedingung: money liegt tatsächlich unter dem Preis');

    const erfolg = buy(state, 'kumpel');

    assert.equal(erfolg, true, 'money + PURCHASE_EPSILON >= Preis → Kauf erlaubt');
    assert.equal(state.money, 0, 'Guthaben = Math.max(0, money − Preis) — nie negativ');
    assert.equal(state.producerCounts.kumpel, 1);
  });

  test('buy(): money = Preis − 0.01 → Ablehnung, State exakt unverändert', () => {
    const state = initialState();
    state.money = 10 - 0.01;
    const vor = snapshot(state);

    assert.equal(buy(state, 'kumpel'), false);
    assert.deepEqual(state, vor, 'Misserfolg lässt den State exakt unverändert');
  });

  test('buy(): Gegenprobe — Fehlbetrag 2e-6 (deutlich über dem Epsilon) → Ablehnung', () => {
    const state = initialState();
    state.money = 10 - 2e-6;

    assert.equal(buy(state, 'kumpel'), false, 'Epsilon ist kein Gnadenlimit für echte Fehlbeträge');
  });

  test('buy(): money exakt = Preis → Kauf, Guthaben 0', () => {
    const state = initialState();
    state.money = 10;

    assert.equal(buy(state, 'kumpel'), true);
    assert.equal(state.money, 0);
  });

  test('buyUpgrade(): money = Preis − 1e-12 (papers, 50) → Kauf, Guthaben 0, id besessen', () => {
    const state = initialState();
    state.money = 50 - 1e-12;

    assert.equal(buyUpgrade(state, 'papers'), true, 'Float-Safe-Guard greift auch bei Upgrades');
    assert.equal(state.money, 0, 'Guthaben nie negativ');
    assert.deepEqual(state.ownedUpgrades, ['papers']);
  });

  test('buyUpgrade(): money = Preis − 0.01 → Ablehnung, State exakt unverändert', () => {
    const state = initialState();
    state.money = 50 - 0.01;
    const vor = snapshot(state);

    assert.equal(buyUpgrade(state, 'papers'), false);
    assert.deepEqual(state, vor);
  });
});

// ---------------------------------------------------------------------------
// N32: erreichteStufen(count) — Export + config-getriebene Grenzwerte
// ---------------------------------------------------------------------------

describe('N32: erreichteStufen(count) (src/logic/game.js)', () => {
  test('Export existiert: erreichteStufen ist eine Funktion aus game.js', () => {
    assert.equal(typeof erreichteStufen, 'function');
  });

  test('Grenzwerte je Schwelle aus config.PRODUCER_MILESTONES: schwelle−1 → i Stufen, schwelle → i+1', () => {
    PRODUCER_MILESTONES.forEach((schwelle, i) => {
      assert.equal(erreichteStufen(schwelle - 1), i, `Bestand ${schwelle - 1} → ${i} Stufen`);
      assert.equal(erreichteStufen(schwelle), i + 1, `Bestand ${schwelle} → ${i + 1} Stufen`);
    });
    // Explizit für die aktuelle Config [10, 25, 50]: 9→0, 10→1, 24→1, 25→2, 49→2, 50→3
    assert.equal(erreichteStufen(0), 0);
    assert.equal(erreichteStufen(-5), 0, 'negativer Bestand (manipuliert) → 0 Stufen');
    assert.equal(erreichteStufen(1000), PRODUCER_MILESTONES.length, 'über allen Schwellen → max. Stufen');
  });

  test('milestoneMultiplier leitet daraus ab: 2^Stufen (Single Source of Truth, keine doppelte Logik)', () => {
    for (const count of [0, 1, 9, 10, 24, 25, 49, 50, 51, 1000]) {
      assert.equal(
        milestoneMultiplier(count),
        2 ** erreichteStufen(count),
        `count=${count}: Multiplikator = 2^erreichteStufen`,
      );
    }
    assert.equal(milestoneMultiplier(9), 1);
    assert.equal(milestoneMultiplier(10), 2);
    assert.equal(milestoneMultiplier(25), 4);
    assert.equal(milestoneMultiplier(50), 8);
  });
});

// ---------------------------------------------------------------------------
// N35: ALL_UPGRADES — kanonische Liste aus config
// ---------------------------------------------------------------------------

describe('N35: ALL_UPGRADES (src/logic/config.js)', () => {
  test('ALL_UPGRADES = CLICK_UPGRADES + SORTEN (Reihenfolge), ids eindeutig', () => {
    assert.deepEqual(ALL_UPGRADES, [...CLICK_UPGRADES, ...SORTEN]);
    const ids = ALL_UPGRADES.map((u) => u.id);
    assert.equal(new Set(ids).size, ids.length, 'keine doppelten ids zwischen den Listen');
  });

  test('buyUpgrade/findUpgrade deckt JEDE id aus ALL_UPGRADES ab', () => {
    const state = initialState();
    state.money = 1e9; // reicht für alle Upgrade-Preise (höchster: 500000)

    for (const upgrade of ALL_UPGRADES) {
      assert.equal(buyUpgrade(state, upgrade.id), true, `buyUpgrade("${upgrade.id}") gelingt`);
    }
    assert.deepEqual(
      state.ownedUpgrades,
      ALL_UPGRADES.map((u) => u.id),
      'alle ids überleben in Listenreihenfolge',
    );
  });

  test('save.js nutzt dieselbe Liste: alle ALL_UPGRADES-ids überleben den Round-Trip (N31-Filter)', () => {
    const state = initialState();
    state.ownedUpgrades = ALL_UPGRADES.map((u) => u.id);

    const loaded = deserialize(serialize(state, FIXED_NOW));

    assert.deepEqual(loaded.ownedUpgrades, ALL_UPGRADES.map((u) => u.id));
  });
});
