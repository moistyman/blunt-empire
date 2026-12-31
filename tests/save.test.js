// Unit-Tests für die Save-/Load-Logik von Blunt Empire (Meilenstein 2, Schritt 2.2).
// Lauf: npm test (node --test). Reine Logik-Tests, kein DOM, kein Storage.
// Floating-Point-Vergleiche laufen über assertApprox (Toleranz 1e-6 für große
// Werte) — niemals === auf berechneten Gleitkommazahlen. Hinweis (N34, Schritt
// 5.5): snapshot/FIXED_NOW/PRODUCER_IDS kommen aus tests/helpers.js; die
// assertApprox-Toleranz bleibt hier LOKAL (1e-6 statt Helper-Default 1e-9 —
// Begründung in helpers.js). Die savedAt-Fallback-Fälle (F2) liegen seit
// Schritt 5.5 in tests/robustheit.test.js: korruptes savedAt ist kein
// struktureller Fallback mehr, sondern rettet den State.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { initialState } from '../src/logic/state.js';
import {
  SAVE_VERSION,
  serialize,
  deserialize,
  applyOffline,
} from '../src/logic/save.js';
import {
  OFFLINE_CAP_SECONDS,
  SELL_PRICE_BASE,
  ACHIEVEMENTS,
} from '../src/logic/config.js';
import { snapshot, FIXED_NOW, PRODUCER_IDS } from './helpers.js';

const EPSILON = 1e-6; // Toleranz für große Gleitkommawerte (lokal — s. Kopf-Kommentar)

/** Floating-Point-Vergleich mit Toleranz. */
function assertApprox(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) < EPSILON,
    `${message}: erwartet ≈ ${expected}, bekommen ${actual}`,
  );
}

/** Ein Spielzustand mit mehreren Produzenten und Reservoir-Füllung. */
function makeTestState() {
  const state = initialState();
  state.money = 1234.5;
  state.blunts = 7;
  state.bluntsTotal = 9876;
  state.producerCounts.kumpel = 2;
  state.producerCounts.fabrik = 1;
  return state;
}

describe('serialize', () => {
  test('Round-Trip: State → serialize → deserialize ergibt Kernfelder deep-equal', () => {
    const state = makeTestState();
    const json = serialize(state, FIXED_NOW);
    const loaded = deserialize(json);

    assert.equal(loaded.money, state.money);
    assert.equal(loaded.blunts, state.blunts);
    assert.equal(loaded.bluntsTotal, state.bluntsTotal);
    assert.deepEqual(loaded.producerCounts, state.producerCounts);
    assert.deepEqual(loaded, state); // kompletter State-Kern, keine Zusatzfelder
  });

  test('Round-Trip-Ergebnis enthält version === SAVE_VERSION und savedAt (fixer Zeitstempel)', () => {
    const json = serialize(makeTestState(), FIXED_NOW);
    const data = JSON.parse(json);

    assert.equal(data.version, SAVE_VERSION);
    assert.equal(data.savedAt, FIXED_NOW);
    assert.ok(typeof data.state === 'object' && data.state !== null);
  });

  test('Default-Argument: ohne jetzt-Argument wird Date.now() verwendet', () => {
    const before = Date.now();
    const json = serialize(makeTestState());
    const after = Date.now();

    const { savedAt } = JSON.parse(json);
    assert.ok(
      Number.isFinite(savedAt) && savedAt >= before && savedAt <= after,
      `savedAt soll zwischen ${before} und ${after} liegen, bekommen ${savedAt}`,
    );
  });

  test('Ergebnis ist IMMER vollständig: alle bekannten Produzenten-ids, keine Zusatzfelder', () => {
    const state = makeTestState();
    state.junk = 'darf nicht mit ins saves';
    state.producerCounts = { kumpel: 3 }; // nur eine id gesetzt, Rest fehlt

    const data = JSON.parse(serialize(state, FIXED_NOW));

    assert.equal(data.junk, undefined, 'unbekannte Zusatzfelder dürfen nicht serialisiert werden');
    assert.deepEqual(
      Object.keys(data.state.producerCounts).sort(),
      [...PRODUCER_IDS].sort(),
      'producerCounts muss alle bekannten ids enthalten',
    );
    assert.equal(data.state.producerCounts.kumpel, 3);
    for (const id of PRODUCER_IDS) {
      if (id !== 'kumpel') {
        assert.equal(data.state.producerCounts[id], 0, `fehlende id ${id} muss mit 0 defaults ausfallen`);
      }
    }
  });

  test('serialize mutiert den State nicht', () => {
    const state = makeTestState();
    const before = snapshot(state);

    serialize(state, FIXED_NOW);

    assert.deepEqual(state, before);
  });
});

describe('deserialize: Fallbacks (strukturelle Korruption → initialState(), nie Throw)', () => {
  // Hinweis (F2, Schritt 5.5): die beiden savedAt-Fälle («savedAt nicht
  // finite», «savedAt fehlt») sind aus dieser Tabelle raus — korruptes
  // savedAt ist seit F2 KEIN struktureller Fallback mehr, sondern rettet den
  // State. Abdeckung (Rettung + keine Offline-Nachzahlung): robustheit.test.js.
  const fallbackCases = [
    ['ungültiges JSON', 'nicht-json'],
    ['leerer String', ''],
    ['null-Argument', null],
    ['undefined-Argument', undefined],
    ['Array statt Object', '[]'],
    ['Object ohne version', '{}'],
    ['Versions-Mismatch (version 999)', '{"version":999,"savedAt":42,"state":{}}'],
    ['kaputtes money-Feld (String)', '{"version":1,"savedAt":42,"state":{"money":"verrucht"}}'],
  ];

  for (const [name, input] of fallbackCases) {
    test(`Fall: ${name}`, () => {
      let loaded;
      assert.doesNotThrow(() => {
        loaded = deserialize(input);
      }, `deserialize(${String(input)}) darf nie werfen`);
      assert.deepEqual(loaded, initialState());
    });
  }
});

describe('deserialize: Merge teilweise defekter Saves (retten, was geht)', () => {
  test('money: -5 wird auf 0 gefixt; unbekannte Producer-id verworfen; gültige Felder bleiben', () => {
    const json = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: {
        money: -5,
        blunts: 4,
        bluntsTotal: 111,
        producerCounts: { kumpel: 2, raumschiff: 3 }, // raumschiff existiert nicht
      },
    });

    const loaded = deserialize(json);

    assert.equal(loaded.money, 0, 'negatives money → Default 0');
    assert.equal(loaded.blunts, 4, 'gültiges blunts bleibt erhalten');
    assert.equal(loaded.bluntsTotal, 111, 'gültiges bluntsTotal bleibt erhalten');
    assert.equal(loaded.producerCounts.kumpel, 2, 'bekannte id bleibt erhalten');
    assert.equal(
      loaded.producerCounts.raumschiff,
      undefined,
      'unbekannte Producer-id wird verworfen',
    );
    // Alle bekannten ids sind present, die übrigen auf 0.
    for (const id of PRODUCER_IDS) {
      if (id !== 'kumpel') {
        assert.equal(loaded.producerCounts[id], 0);
      }
    }
  });
});

describe('applyOffline', () => {
  test('1 Fabrik (500/s), 100 s: Geld +50000, bluntsTotal +50000, Reservoir 0, Rückgabe 100', () => {
    const state = initialState();
    state.producerCounts.fabrik = 1;

    const effective = applyOffline(state, 100);

    assert.equal(effective, 100);
    assertApprox(state.money, 500 * 100, 'money um Produktion gewachsen');
    assertApprox(state.bluntsTotal, 500 * 100, 'bluntsTotal um Produktion gewachsen');
    assert.equal(state.blunts, 0, 'Reservoir nach Auto-Verkauf geleert');
  });

  test('Cap 8 h: 999999 s → Rückgabe 28800, Geld nur +500*28800 = 14.4M', () => {
    const state = initialState();
    state.producerCounts.fabrik = 1;

    const effective = applyOffline(state, 999999);

    assert.equal(effective, OFFLINE_CAP_SECONDS);
    assert.equal(OFFLINE_CAP_SECONDS, 28800);
    assertApprox(state.money, 500 * 28800, 'Offline-Ertrag auf 8 h gedeckelt');
    assertApprox(state.bluntsTotal, 500 * 28800, 'bluntsTotal auf 8 h gedeckelt');
    assert.equal(state.blunts, 0);
  });

  test('sekunden=0 ist No-op: Rückgabe 0, State unverändert', () => {
    const state = makeTestState();
    const before = snapshot(state);

    const effective = applyOffline(state, 0);

    assert.equal(effective, 0);
    assert.deepEqual(state, before);
  });

  test('ungültige Sekunden (negativ, NaN, ±Infinity) sind No-op: Rückgabe 0, State unverändert', () => {
    for (const seconds of [-1, -3600, NaN, Infinity, -Infinity]) {
      const state = makeTestState();
      const before = snapshot(state);

      const effective = applyOffline(state, seconds);

      assert.equal(effective, 0, `seconds=${seconds} → Rückgabe 0`);
      assert.deepEqual(state, before, `seconds=${seconds} → State exakt unverändert`);
    }
  });

  test('ohne Produzenten (bps 0): Geld unverändert, Rückgabe = seconds', () => {
    const state = makeTestState();
    state.producerCounts = initialState().producerCounts; // alle 0
    state.blunts = 0; // leeres Reservoir → kein Auto-Verkauf, Geld wirklich unverändert

    const effective = applyOffline(state, 600);

    assert.equal(effective, 600);
    assert.equal(state.money, 1234.5, 'kein Produzent → kein Geldzuwachs');
    assert.equal(state.bluntsTotal, 9876);
    assert.equal(state.blunts, 0);
  });

  test('vorbestehendes Reservoir wird mitverkauft (update-Semantik: komplettes Reservoir → Geld)', () => {
    const state = initialState();
    state.producerCounts.fabrik = 1;
    state.blunts = 10; // Reservoir vor der Offline-Rechnung

    applyOffline(state, 100);

    assertApprox(
      state.money,
      (500 * 100 + 10) * SELL_PRICE_BASE,
      'Produktion + altes Reservoir verkauft',
    );
    assert.equal(state.blunts, 0);
  });
});

describe('Integration: Speichern → Zeit springen → Laden → Offline-Ertrag', () => {
  test('Geld wächst konsistent über deserialize(savedAt) + applyOffline(diff)', () => {
    const savedAt = FIXED_NOW;
    const state = makeTestState();
    state.producerCounts = { ...initialState().producerCounts, fabrik: 1 }; // 500/s
    const json = serialize(state, savedAt);

    // 2 Stunden später laden (deserialize liefert savedAt nicht mit — die
    // Browser-Glue in Schritt 2.3 liest es aus dem geparsten Save).
    const laterMs = savedAt + 2 * 60 * 60 * 1000;
    const { savedAt: loadedAt } = JSON.parse(json);
    const loaded = deserialize(json);
    const diffSeconds = (laterMs - loadedAt) / 1000;

    const effective = applyOffline(loaded, diffSeconds);

    assert.equal(effective, 7200, '2 h liegen unter dem Cap → voll verrechnet');
    // money = Guthaben + produzierte Blunts + mit-retteredes Alt-Reservoir (7 Blunts zu 1 $)
    assertApprox(
      loaded.money,
      1234.5 + 500 * 7200 + 7 * SELL_PRICE_BASE,
      'Geld nach Offline-Ertrag',
    );
    assertApprox(loaded.bluntsTotal, 9876 + 500 * 7200, 'bluntsTotal nach Offline-Ertrag');
    assert.equal(loaded.blunts, 0, 'Reservoir nach Auto-Verkauf leer');
  });

  test('lange Abwesenheit (> Cap) bringt maximal 8 h Ertrag', () => {
    const savedAt = FIXED_NOW;
    const state = initialState();
    state.producerCounts = { ...initialState().producerCounts, fabrik: 1 };
    const json = serialize(state, savedAt);

    const laterMs = savedAt + 24 * 60 * 60 * 1000; // 24 h später
    const { savedAt: loadedAt } = JSON.parse(json);
    const loaded = deserialize(json);
    const diffSeconds = (laterMs - loadedAt) / 1000;

    const effective = applyOffline(loaded, diffSeconds);

    assert.equal(effective, OFFLINE_CAP_SECONDS, 'auf 28800 s gedeckelt');
    assertApprox(loaded.money, 500 * OFFLINE_CAP_SECONDS, 'maximal 8 h Ertrag');
  });
});

describe('unlockedAchievements (Schritt 5.1, additiv — SAVE_VERSION bleibt 1)', () => {
  test('Round-Trip behält freigeschaltete Erfolge (Reihenfolge bleibt erhalten)', () => {
    const state = makeTestState();
    state.unlockedAchievements = ['erste-zug', 'crew', 'millionaer'];

    const data = JSON.parse(serialize(state, FIXED_NOW));
    const loaded = deserialize(serialize(state, FIXED_NOW));

    assert.equal(data.version, SAVE_VERSION, 'additives Feld erzwingt keine Versions-Erhöhung');
    assert.deepEqual(loaded.unlockedAchievements, ['erste-zug', 'crew', 'millionaer'], 'ids + Reihenfolge überleben');
    assert.deepEqual(loaded, state, 'kompletter State-Kern deep-equal');
  });

  test('serialize schreibt das Feld, filtert unbekannte ids und mutiert den State nicht', () => {
    const state = makeTestState();
    state.unlockedAchievements = ['erste-zug', 'fake-id', 'haendig'];

    const data = JSON.parse(serialize(state, FIXED_NOW));

    assert.deepEqual(
      data.state.unlockedAchievements,
      ['erste-zug', 'haendig'],
      'unbekannte id wird nicht serialisiert, Reihenfolge erhalten',
    );
    assert.deepEqual(state.unlockedAchievements, ['erste-zug', 'fake-id', 'haendig'], 'State bleibt unverändert');

    const kaputt = makeTestState();
    kaputt.unlockedAchievements = null;
    assert.deepEqual(
      JSON.parse(serialize(kaputt, FIXED_NOW)).state.unlockedAchievements,
      [],
      'null-Feld serialisiert als []',
    );
  });

  test('alter Save OHNE unlockedAchievements-Feld (M2/M3/M4-Format) → [], Rest gerettet', () => {
    const alterSave = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: {
        money: 777,
        blunts: 3,
        bluntsTotal: 5000,
        ownedUpgrades: ['papers'],
        producerCounts: { kumpel: 2 },
        // reputation/lifetimeMoney/unlockedAchievements fehlen bewusst (Altsave)
      },
    });

    const loaded = deserialize(alterSave);

    assert.deepEqual(loaded.unlockedAchievements, [], 'fehlendes Feld → Default []');
    assert.equal(loaded.reputation, 0, 'Prestige-Felder defaulten weiterhin auf 0');
    assert.equal(loaded.lifetimeMoney, 0);
    assert.equal(loaded.money, 777, 'übrige Felder werden gerettet');
    assert.equal(loaded.producerCounts.kumpel, 2);
    assert.deepEqual(loaded.ownedUpgrades, ['papers']);
  });

  test('manipulierte Liste: unbekannte id, Duplikat, Zahl, null-Eintrag → per-id bereinigt', () => {
    const manipuliert = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: {
        unlockedAchievements: ['erste-zug', 'gibtEsNicht', 'erste-zug', 42, null, 'haendig'],
      },
    });

    const loaded = deserialize(manipuliert);

    assert.deepEqual(
      loaded.unlockedAchievements,
      ['erste-zug', 'haendig'],
      'nur bekannte ids, gededupet (erstes Vorkommen gewinnt), Nicht-Strings verworfen, Reihenfolge erhalten',
    );
  });

  test('Feld ist kein Array (null/String/Zahl/Object) → []', () => {
    for (const wert of [null, 'erste-zug', 42, {}]) {
      const json = JSON.stringify({
        version: SAVE_VERSION,
        savedAt: FIXED_NOW,
        state: { unlockedAchievements: wert },
      });
      assert.deepEqual(deserialize(json).unlockedAchievements, [], `wert=${String(wert)} → []`);
    }
  });

  test('Gegenprobe: alle bekannten Erfolgs-ids (config.ACHIEVEMENTS) werden durchgelassen', () => {
    const alleIds = ACHIEVEMENTS.map((a) => a.id);
    const json = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: { unlockedAchievements: alleIds },
    });

    assert.deepEqual(deserialize(json).unlockedAchievements, alleIds, 'Filter verwirft nur UNBEKANNTE ids');
  });
});