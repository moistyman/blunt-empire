// Unit-Tests für die Upgrade-Logik von Blunt Empire (Meilenstein 3, Schritt 3.2).
// Lauf: npm test (node --test). Reine Logik-Tests, kein DOM.
// Floating-Point-Vergleiche laufen über assertApprox mit Toleranz 1e-9 —
// niemals === auf berechneten Gleitkommazahlen.
//
// Abgedeckt (Schritt 3.1, Commit 8461b1f):
//   - clickPower(): CLICK_POWER × 2^(Anzahl Klick-Upgrades), click() nutzt sie
//   - bluntsPerSecond(): Stufen-Grenzen exakt (10/25/50 → ×1/×2/×4/×8)
//   - salePrice(): SELL_PRICE_BASE × 2^(Anzahl Sorten); update()/applyOffline()
//     verkaufen zum aktuellen salePrice
//   - buyUpgrade(): Erfolg/Misserfolg/Doppelkauf/unbekannte id + State-Unveränderlichkeit
//   - hasUpgrade(): besessen/nicht besessen/unbekannte id (wirft NICHT)
//   - Save: ownedUpgrades Round-Trip, Abwärtskompatibilität, Validierung
//   - Integration: kompletter Pfad klicken → Upgrade → Stufen → Verkauf

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { initialState } from '../src/logic/state.js';
import {
  click,
  update,
  clickPower,
  salePrice,
  buyUpgrade,
  hasUpgrade,
  bluntsPerSecond,
} from '../src/logic/game.js';
import { SAVE_VERSION, serialize, deserialize, applyOffline } from '../src/logic/save.js';
import {
  CLICK_POWER,
  SELL_PRICE_BASE,
  CLICK_UPGRADES,
  SORTEN,
  PRODUCER_MILESTONES,
  PRODUCERS,
} from '../src/logic/config.js';

const EPSILON = 1e-9;

/** Floating-Point-Vergleich mit Toleranz. */
function assertApprox(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) < EPSILON,
    `${message}: erwartet ≈ ${expected}, bekommen ${actual}`,
  );
}

/** Tiefer Klon des Zustands für «State exakt unverändert»-Vergleiche. */
function snapshot(state) {
  return structuredClone(state);
}

/** Fixer Zeitstempel (ms) für deterministische serialize()-Aufrufe. */
const FIXED_NOW = 1_700_000_000_000;

/**
 * Hilfs-State: initialState() mit den übergebenen Upgrade-ids als besessen.
 * Direktes Setzen ist hier ok — die Tests prüfen Ableitungen (clickPower,
 * salePrice, bluntsPerSecond), nicht den Kaufweg (der ist separat getestet).
 */
function stateWithUpgrades(ids) {
  const state = initialState();
  state.ownedUpgrades = [...ids];
  return state;
}

// ---------------------------------------------------------------------------
// initialState: neues Feld ownedUpgrades (Vertragserweiterung Schritt 3.1)
// ---------------------------------------------------------------------------

describe('initialState (src/logic/state.js): ownedUpgrades', () => {
  test('ownedUpgrades startet leer und ist pro Aufruf unabhängig', () => {
    const a = initialState();
    const b = initialState();
    assert.deepEqual(a.ownedUpgrades, [], 'ownedUpgrades startet als leeres Array');
    a.ownedUpgrades.push('papers');
    assert.deepEqual(b.ownedUpgrades, [], 'zweiter Aufruf darf sich das Array nicht teilen');
  });
});

// ---------------------------------------------------------------------------
// 1) clickPower: CLICK_POWER × 2^(Anzahl Klick-Upgrades) — 1 → 2 → 4
// ---------------------------------------------------------------------------

describe('clickPower (src/logic/game.js, Schritt 3.1)', () => {
  test('ohne Upgrades: genau CLICK_POWER (1)', () => {
    const state = initialState();
    assert.equal(clickPower(state), CLICK_POWER);
    assert.equal(clickPower(state), 1);
  });

  test('nach papers: 2', () => {
    assert.equal(clickPower(stateWithUpgrades(['papers'])), 2);
  });

  test('nach papers + finger: 4', () => {
    assert.equal(clickPower(stateWithUpgrades(['papers', 'finger'])), 4);
  });

  test('Sorten wirken NICHT auf clickPower (sie erhöhen nur salePrice)', () => {
    assert.equal(clickPower(stateWithUpgrades(['blauerSamt'])), 1);
    assert.equal(clickPower(stateWithUpgrades(SORTEN.map((s) => s.id))), CLICK_POWER);
  });

  test('click(): erhöht blunts UND bluntsTotal jeweils um clickPower(state)', () => {
    const faelle = [
      { ids: [], staerke: 1 },
      { ids: ['papers'], staerke: 2 },
      { ids: ['papers', 'finger'], staerke: 4 },
    ];
    for (const { ids, staerke } of faelle) {
      const state = stateWithUpgrades(ids);
      const bluntsVor = state.blunts;
      const totalVor = state.bluntsTotal;

      const zurueck = click(state);

      assert.equal(zurueck, staerke, `click() gibt clickPower zurück (${ids.join('+') || 'ohne Upgrades'})`);
      assert.equal(state.blunts, bluntsVor + staerke, `Reservoir +${staerke} (${ids.join('+') || 'ohne Upgrades'})`);
      assert.equal(state.bluntsTotal, totalVor + staerke, `bluntsTotal +${staerke} (${ids.join('+') || 'ohne Upgrades'})`);
    }
  });
});

// ---------------------------------------------------------------------------
// 2) Stufen-Grenzen exakt: 9/10, 24/25, 49/50 → Multiplikator 1/2/4/8
// ---------------------------------------------------------------------------

describe('bluntsPerSecond: automatische Stufen (config.PRODUCER_MILESTONES)', () => {
  test('config: PRODUCER_MILESTONES = [10, 25, 50]', () => {
    assert.deepEqual(PRODUCER_MILESTONES, [10, 25, 50]);
  });

  // Grenzen pro Produzent: eine Stufe ist erreicht, sobald count >= Schwelle.
  // count 0 ist trivial ×1 (keine Rate); die eigentlichen Grenzfälle sind
  // 9→×1, 10→×2, 24→×2, 25→×4, 49→×4, 50→×8.
  for (const producer of PRODUCERS) {
    test(`${producer.id}: 0/9 → ×1, 10/24 → ×2, 25/49 → ×4, 50 → ×8`, () => {
      const grenzfaelle = [
        [0, 1],
        [9, 1],
        [10, 2],
        [24, 2],
        [25, 4],
        [49, 4],
        [50, 8],
      ];
      for (const [count, mult] of grenzfaelle) {
        const state = initialState();
        state.producerCounts[producer.id] = count;
        const erwartet = producer.bluntsPerSecond * count * mult;
        assertApprox(
          bluntsPerSecond(state),
          erwartet,
          `${producer.id}: count ${count} → Rate ${producer.bluntsPerSecond} × ${count} × ${mult}`,
        );
      }
    });
  }

  test('Mischproduzenten: kumpel 12 (×2) + maschine 30 (×4) → 0.1×2×12 + 1×4×30 = 122.4', () => {
    const state = initialState();
    state.producerCounts.kumpel = 12; // Stufe 10 erreicht → ×2
    state.producerCounts.maschine = 30; // Stufen 10+25 erreicht → ×4
    assertApprox(bluntsPerSecond(state), 0.1 * 12 * 2 + 1 * 30 * 4, 'Mischproduktion mit Stufen');
    assertApprox(bluntsPerSecond(state), 122.4, 'Erwartung exakt: 2.4 + 120 = 122.4');
  });

  test('Stufen hängen nur vom Bestand ab — Upgrades (Klick/Sorten) ändern bps nicht', () => {
    const ohne = initialState();
    ohne.producerCounts.maschine = 30;
    const mitUpgrades = stateWithUpgrades(['papers', 'finger', 'blauerSamt']);
    mitUpgrades.producerCounts.maschine = 30;
    assert.equal(bluntsPerSecond(mitUpgrades), bluntsPerSecond(ohne));
  });
});

// ---------------------------------------------------------------------------
// 3) salePrice: SELL_PRICE_BASE × 2^(Anzahl Sorten) — 1 → 2 → 4 → 8 → 16
// ---------------------------------------------------------------------------

describe('salePrice (src/logic/game.js, Schritt 3.1)', () => {
  test('Leiter: 0 Sorten → 1, 1 → 2, 2 → 4, 3 → 8, 4 → 16', () => {
    for (let n = 0; n <= SORTEN.length; n += 1) {
      const state = stateWithUpgrades(SORTEN.slice(0, n).map((s) => s.id));
      assert.equal(salePrice(state), SELL_PRICE_BASE * 2 ** n, `${n} Sorten → Preis ${2 ** n}`);
    }
  });

  test('Klick-Upgrades wirken NICHT auf salePrice (sie erhöhen nur clickPower)', () => {
    assert.equal(salePrice(stateWithUpgrades(['papers', 'finger'])), SELL_PRICE_BASE);
  });

  test('update() verkauft zum salePrice: 1 maschine über 10 s mit 1 Sorte → +20 $', () => {
    const state = stateWithUpgrades(['blauerSamt']); // salePrice = 2
    state.producerCounts.maschine = 1; // 1 Blunt/s

    update(state, 10);

    assertApprox(state.money, 20, '10 produzierte Blunts à 2 $ verkauft');
    assert.equal(state.blunts, 0, 'Reservoir komplett verkauft');
    assertApprox(state.bluntsTotal, 10, 'bluntsTotal zählt die 10 produzierten Blunts');
  });

  test('update() verkauft zum salePrice: 1 maschine über 10 s mit 2 Sorten → +40 $ (2² = 4 $/Blunt)', () => {
    const state = stateWithUpgrades(['blauerSamt', 'sonnenschein']); // salePrice = 4
    state.producerCounts.maschine = 1;

    update(state, 10);

    assertApprox(state.money, 40, '10 produzierte Blunts à 4 $ verkauft');
    assertApprox(state.bluntsTotal, 10);
  });

  test('applyOffline nutzt salePrice UND Stufen: 50 maschinen (×8) + 1 Sorte (×2), 10 s → +8000 $', () => {
    const state = stateWithUpgrades(['blauerSamt']); // salePrice = 2
    state.producerCounts.maschine = 50; // Stufe 50 erreicht → ×8 → 1×50×8 = 400 Blunts/s

    const effective = applyOffline(state, 10);

    assert.equal(effective, 10);
    assertApprox(state.money, 400 * 10 * 2, '4000 produzierte Blunts à 2 $ verkauft');
    assert.equal(state.blunts, 0, 'Reservoir nach Auto-Verkauf geleert');
    assertApprox(state.bluntsTotal, 4000, 'Stufen-Multiplikator zählt auf bluntsTotal');
  });
});

// ---------------------------------------------------------------------------
// 4) buyUpgrade: Erfolg, Geld-Check, Doppelkauf, unbekannte id
// ---------------------------------------------------------------------------

describe('buyUpgrade (src/logic/game.js, Schritt 3.1)', () => {
  test('Erfolg: papers bei money = 50 → true, money 0, ownedUpgrades ["papers"]', () => {
    const state = initialState();
    state.money = 50; // genau der Preis von papers
    assert.equal(buyUpgrade(state, 'papers'), true, 'Kauf bei money == price muss gelingen');
    assert.equal(state.money, 0);
    assert.deepEqual(state.ownedUpgrades, ['papers']);
  });

  test('zu wenig Geld: money = 49.999 → false, State exakt unverändert (deep-equal)', () => {
    const state = initialState();
    state.money = 49.999; // eine Tausendstelpreis unter 50
    state.blunts = 3;
    const vor = snapshot(state);
    assert.equal(buyUpgrade(state, 'papers'), false, 'Kauf bei money < price muss scheitern');
    assert.deepEqual(state, vor, 'bei Misserfolg darf sich am State nichts ändern');
  });

  test('Doppelkauf: zweiter Kauf derselben id → false + unverändert (auch mit genug Geld)', () => {
    const state = initialState();
    state.money = 50;
    assert.equal(buyUpgrade(state, 'papers'), true);
    state.money = 1000; // Geld reicht diesmal — Einmal-Kauf bleibt Einmal-Kauf
    const vor = snapshot(state);
    assert.equal(buyUpgrade(state, 'papers'), false, 'Upgrades sind Einmal-Käufe');
    assert.deepEqual(state, vor, 'fehlgeschlagener Doppelkauf lässt den State exakt unverändert');
  });

  test('unbekannte id "raumschiff": wirft Error(/unbekannt/i), State unverändert', () => {
    const state = initialState();
    state.money = 100000;
    const vor = snapshot(state);
    assert.throws(() => buyUpgrade(state, 'raumschiff'), /unbekannt/i, 'unbekannte id muss werfen');
    assert.deepEqual(state, vor, 'bei Error darf sich am State nichts ändern');
  });

  test('Reihenfolge egal: papers (50) → finger (500) bei money 550 → money 0, clickPower 4', () => {
    const state = initialState();
    state.money = 550;
    assert.equal(buyUpgrade(state, 'papers'), true);
    assertApprox(state.money, 500, 'nach papers-Kauf');
    assert.equal(buyUpgrade(state, 'finger'), true);
    assertApprox(state.money, 0, 'nach finger-Kauf');
    assert.deepEqual(state.ownedUpgrades, ['papers', 'finger']);
    assert.equal(clickPower(state), 4);
  });

  test('beide einzeln kaufbar: finger allein (money 500) → true, clickPower 2', () => {
    const state = initialState();
    state.money = 500;
    assert.equal(buyUpgrade(state, 'finger'), true, 'finger hat keine Vorraussetzung (papers nicht nötig)');
    assertApprox(state.money, 0);
    assert.deepEqual(state.ownedUpgrades, ['finger']);
    assert.equal(clickPower(state), 2);
  });

  test('papers allein (money 500) → true, money 450, clickPower 2', () => {
    const state = initialState();
    state.money = 500;
    assert.equal(buyUpgrade(state, 'papers'), true);
    assertApprox(state.money, 450);
    assert.deepEqual(state.ownedUpgrades, ['papers']);
    assert.equal(clickPower(state), 2);
  });

  test('Sorte kaubar: blauerSamt bei money 500 → true, money 0, salePrice 2', () => {
    const state = initialState();
    state.money = 500;
    assert.equal(buyUpgrade(state, 'blauerSamt'), true);
    assertApprox(state.money, 0);
    assert.deepEqual(state.ownedUpgrades, ['blauerSamt']);
    assert.equal(salePrice(state), 2);
  });
});

// ---------------------------------------------------------------------------
// 5) hasUpgrade: besessen/nicht besessen/unbekannt — wirft NICHT
// ---------------------------------------------------------------------------

describe('hasUpgrade (src/logic/game.js, Schritt 3.1)', () => {
  test('besessene id → true', () => {
    const state = stateWithUpgrades(['papers', 'blauerSamt']);
    assert.equal(hasUpgrade(state, 'papers'), true);
    assert.equal(hasUpgrade(state, 'blauerSamt'), true);
  });

  test('nicht besessene id → false', () => {
    const state = stateWithUpgrades(['papers']);
    assert.equal(hasUpgrade(state, 'finger'), false);
    assert.equal(hasUpgrade(state, 'blauerSamt'), false, 'ids der anderen Liste sind getrennt');
  });

  test('unbekannte id → false, ohne Throw (anders als buyUpgrade)', () => {
    const state = initialState();
    assert.doesNotThrow(() => hasUpgrade(state, 'raumschiff'), 'hasUpgrade wirft bewusst nicht');
    assert.equal(hasUpgrade(state, 'raumschiff'), false);
  });
});

// ---------------------------------------------------------------------------
// 6) Save: ownedUpgrades Round-Trip, Abwärtskompatibilität, Validierung
// ---------------------------------------------------------------------------

describe('Save: ownedUpgrades (src/logic/save.js, Schritt 3.1)', () => {
  test('Round-Trip: ["papers", "blauerSamt"] bleibt erhalten (inkl. Reihenfolge)', () => {
    const state = initialState();
    state.money = 1234.5;
    state.blunts = 7;
    state.bluntsTotal = 9876;
    state.ownedUpgrades = ['papers', 'blauerSamt'];
    state.producerCounts.kumpel = 2;

    const loaded = deserialize(serialize(state, FIXED_NOW));

    assert.deepEqual(loaded.ownedUpgrades, ['papers', 'blauerSamt']);
    assert.deepEqual(loaded, state, 'kompletter State-Kern geht unverändert durch den Round-Trip');
  });

  test('Abwärtskompatibilität: alter Save ohne ownedUpgrades → []', () => {
    // Save-Format aus Meilenstein 2: das Feld existiert schlicht nicht.
    const alterSave = JSON.stringify({
      version: SAVE_VERSION, // bleibt bewusst 1 — additives Feld, kein Breaking Change
      savedAt: FIXED_NOW,
      state: { money: 100, blunts: 5, bluntsTotal: 42, producerCounts: { kumpel: 3 } },
    });
    const loaded = deserialize(alterSave);
    assert.deepEqual(loaded.ownedUpgrades, [], 'fehlendes Feld defaultet auf []');
    assert.equal(loaded.money, 100, 'übrige Felder werden trotzdem gerettet');
    assert.equal(loaded.producerCounts.kumpel, 3);
  });

  test('manipulierte ids: gemischtes Array (gültig + "hack" + Zahl) → komplett [] (all-or-nothing)', () => {
    // Actual-Verhalten (save.js deserialize): ownedUpgrades wird nur übernommen,
    // wenn ALLE Einträge bekannte ids sind — sonst [] (nicht: nur gültige behalten).
    const gemischt = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: {
        money: 10,
        blunts: 0,
        bluntsTotal: 0,
        ownedUpgrades: ['papers', 'hack', 42],
        producerCounts: {},
      },
    });
    const loaded = deserialize(gemischt);
    assert.deepEqual(loaded.ownedUpgrades, [], 'eine ungültige id verwirft das GESAMTE Array');
    assert.equal(loaded.money, 10, 'der Rest des Saves wird trotzdem gerettet');
  });

  test('ownedUpgrades als Nicht-Array (String/Zahl) → []', () => {
    for (const kaputt of ['papers', 42, null]) {
      const save = JSON.stringify({
        version: SAVE_VERSION,
        savedAt: FIXED_NOW,
        state: { ownedUpgrades: kaputt },
      });
      assert.deepEqual(
        deserialize(save).ownedUpgrades,
        [],
        `ownedUpgrades = ${JSON.stringify(kaputt)} muss auf [] fallen`,
      );
    }
  });

  test('serialize: filtert unbekannte ids einzeln raus (gültige bleiben, Reihenfolge erhalten)', () => {
    // Hinweis (Asymmetrie zu deserialize): serialize übernimmt nur bekannte ids
    // und behält gültige einzeln; deserialize verwirft bei VERDÄCHTIGEM Array
    // alles oder nichts.
    const state = initialState();
    state.ownedUpgrades = ['blauerSamt', 'hack', 42, 'papers'];
    const data = JSON.parse(serialize(state, FIXED_NOW));
    assert.deepEqual(
      data.state.ownedUpgrades,
      ['blauerSamt', 'papers'],
      'nur bekannte ids, Reihenfolge erhalten',
    );
  });

  test('zwei Loads vom selben Save sind unabhängig (geteilte Referenzen vermeiden)', () => {
    const save = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: FIXED_NOW,
      state: { ownedUpgrades: ['papers'] },
    });
    const a = deserialize(save);
    const b = deserialize(save);
    a.ownedUpgrades.push('finger');
    assert.deepEqual(b.ownedUpgrades, ['papers'], 'Mutation an einem Load betrifft den anderen nicht');
  });
});

// ---------------------------------------------------------------------------
// 7) Integration: kompletter Pfad — klicken → Upgrade kaufen → Stufen → Verkauf
// ---------------------------------------------------------------------------

describe('Integration: kompletter Upgrade-Pfad', () => {
  test('Klicks, papers, kumpel×10 (Stufe ×2), blauerSamt (×2), update(60) → alles konsistent', () => {
    const state = initialState();

    // 1) 5 Klicks ohne Upgrades → Reservoir 5, Zaehler 5
    for (let i = 0; i < 5; i += 1) {
      click(state);
    }
    assert.equal(state.blunts, 5);
    assert.equal(state.bluntsTotal, 5);

    // 2) papers für 50 $ kaufen (Geld direkt gesetzt — dokumentierter Cheat,
    //    der Kaufweg selbst ist in den buyUpgrade-Tests oben abgedeckt)
    state.money = 50;
    assert.equal(buyUpgrade(state, 'papers'), true);
    assert.equal(state.money, 0);
    assert.equal(clickPower(state), 2);

    // 3) Ein Klick mit papers → +2 ins Reservoir und +2 auf den Zaehler
    assert.equal(click(state), 2);
    assert.equal(state.blunts, 7);
    assert.equal(state.bluntsTotal, 7);

    // 4) kumpel auf 10 Stück (Cheat) → Stufe 10 erreicht → ×2 → bps = 0.1×10×2 = 2
    state.producerCounts.kumpel = 10;
    assertApprox(bluntsPerSecond(state), 2, 'Stufen-Multiplikator wirkt');

    // 5) blauerSamt für 500 $ kaufen (Cheat) → salePrice = 2
    state.money = 500;
    assert.equal(buyUpgrade(state, 'blauerSamt'), true);
    assert.equal(state.money, 0);
    assert.equal(salePrice(state), 2);

    // 6) update(60): Produktion 2/s × 60 s = 120 Blunts; Reservoir 7 + 120 = 127
    //    wird komplett à 2 $ verkauft → Einnahme 254 $
    update(state, 60);
    assert.equal(state.blunts, 0, 'Reservoir nach Auto-Verkauf leer');
    assertApprox(state.money, 254, 'Einnahme = (7 Klick-Blunts + 120 Produktion) × salePrice 2');
    assertApprox(state.bluntsTotal, 127, 'Zaehler = 7 Klicks + 120 produzierte Blunts');

    // 7) Konsistenz: die Einnahme setzt sich exakt aus gedrehten Blunts und
    //    Stufen-Produktion zum aktuellen salePrice zusammen
    const klickBlunts = 7; // 5 ohne Upgrade + 2 mit papers
    const produzierteBlunts = bluntsPerSecond(state) * 60; // 2/s × 60 s = 120
    assertApprox(produzierteBlunts, 120, 'Stufen-Produktion über 60 s (0.1×10×2 = 2/s)');
    assertApprox(
      state.money,
      (klickBlunts + produzierteBlunts) * salePrice(state),
      'Einnahme = gedrehte Blunts × salePrice',
    );
  });
});