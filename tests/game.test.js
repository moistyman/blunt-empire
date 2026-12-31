// Unit-Tests für die Spiel-Logik von Blunt Empire (Meilenstein 1, Schritt 1.2).
// Lauf: npm test (node --test). Reine Logik-Tests, kein DOM.
// Floating-Point-Vergleiche laufen über assertApprox mit Toleranz 1e-9 —
// niemals === auf Gleitkommazahlen.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { initialState } from '../src/logic/state.js';
import {
  click,
  buy,
  update,
  producerPrice,
  bluntsPerSecond,
} from '../src/logic/game.js';
import {
  CLICK_POWER,
  SELL_PRICE_BASE,
  PRICE_FACTOR,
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

const PRODUCER_IDS = PRODUCERS.map((p) => p.id);

describe('initialState (src/logic/state.js)', () => {
  test('alle Felder sind 0/leer, producerCounts enthält jede Producer-id aus config', () => {
    const state = initialState();
    assert.equal(state.money, 0);
    assert.equal(state.blunts, 0);
    assert.equal(state.bluntsTotal, 0, 'kumulativer Zaehler startet bei 0 (Schritt 1.7)');
    assert.deepEqual(
      Object.keys(state.producerCounts).sort(),
      [...PRODUCER_IDS].sort(),
      'producerCounts muss genau die config-IDs enthalten',
    );
    for (const id of PRODUCER_IDS) {
      assert.equal(state.producerCounts[id], 0, `Anzahl von ${id} startet bei 0`);
    }
    // Vertrag aus state.js: der Zustand besteht genau aus diesen Feldern.
    // Schritt 3.1: ownedUpgrades (gekaufte Klick-Upgrades/Sorten) ergänzt den
    // Vertrag — Produzenten-Stufen stehen bewusst NICHT hier (werden aus
    // producerCounts abgeleitet).
    // Schritt 4.1: lifetimeMoney (Einnahmen-Basis) und reputation (Prestige-Ruf)
    // ergänzen den Vertrag — beide starten bei 0 und werden nie zurückgesetzt.
    // Schritt 5.1: unlockedAchievements (freigeschaltete Erfolge, M5) ergänzt
    // den Vertrag — startet als [] und wird von achievements.js befüllt.
    assert.equal(state.lifetimeMoney, 0, 'Einnahmen-Basis startet bei 0 (Schritt 4.1)');
    assert.equal(state.reputation, 0, 'Prestige-Ruf startet bei 0 (Schritt 4.1)');
    assert.deepEqual(Object.keys(state).sort(), [
      'blunts',
      'bluntsTotal',
      'lifetimeMoney',
      'money',
      'ownedUpgrades',
      'producerCounts',
      'reputation',
      'unlockedAchievements',
    ]);
  });

  test('jeder Aufruf liefert einen unabhängigen, frischen Zustand', () => {
    const a = initialState();
    const b = initialState();
    assert.notEqual(a, b, 'zwei Aufrufe dürfen sich nicht denselben Objektraum teilen');
    a.money = 42;
    a.producerCounts.kumpel = 7;
    assert.equal(b.money, 0);
    assert.equal(b.producerCounts.kumpel, 0);
  });
});

describe('click (src/logic/game.js)', () => {
  test('click erhöht blunts um CLICK_POWER und gibt CLICK_POWER zurück, money bleibt 0', () => {
    const state = initialState();
    const returned = click(state);
    assert.equal(returned, CLICK_POWER, 'click gibt die gedrehte Menge zurück');
    assert.equal(state.blunts, CLICK_POWER, 'ein Klick dreht genau CLICK_POWER Blunts');
    assert.equal(state.bluntsTotal, CLICK_POWER, 'Klick zählt auf den kumulativen Zaehler (Schritt 1.7)');
    assert.equal(state.money, 0, 'money darf durch Klicks nicht steigen');
    // Shape aus der Config ableiten (Schritt 2.1): genau eine 0 je PRODUCER-ids.
    assert.deepEqual(
      state.producerCounts,
      Object.fromEntries(PRODUCER_IDS.map((id) => [id, 0])),
      'producerCounts startet mit 0 für jeden Config-Eintrag',
    );
  });

  test('mehrfaches Klicken summiert sich auf', () => {
    const state = initialState();
    for (let i = 0; i < 5; i += 1) {
      click(state);
    }
    assert.equal(state.blunts, 5 * CLICK_POWER);
    assert.equal(state.bluntsTotal, 5 * CLICK_POWER, 'bluntsTotal summiert über alle Klicks');
    assert.equal(state.money, 0);
  });
});

describe('update (Reservoir-Modell, zeitbasierte Produktion)', () => {
  test('1 kumpel über 30 s: genau +3 $, blunts bleibt 0', () => {
    const state = initialState();
    state.producerCounts.kumpel = 1;
    update(state, 30);
    assertApprox(state.money, 3, 'Geld nach 30 s mit 1 kumpel (0.1/s à 1 $)');
    assert.equal(state.blunts, 0, 'Reservoir wird komplett verkauft');
    assertApprox(state.bluntsTotal, 3, 'produzierte Blunts zählen auf den kumulativen Zaehler');
  });

  test('1 maschine über 10 s: +10 $', () => {
    const state = initialState();
    state.producerCounts.maschine = 1;
    update(state, 10);
    assertApprox(state.money, 10, 'Geld nach 10 s mit 1 maschine (1/s à 1 $)');
    assert.equal(state.blunts, 0);
    assert.equal(state.bluntsTotal, 10, 'Produktion zählt auf bluntsTotal');
  });

  test('Bruchteil-Sekunden: 0.25 s mit 1 maschine → +0.25 $ (Toleranz 1e-9)', () => {
    const state = initialState();
    state.producerCounts.maschine = 1;
    update(state, 0.25);
    assertApprox(state.money, 0.25, 'Geld nach 0.25 s mit 1 maschine');
    assert.equal(state.blunts, 0);
    assert.equal(state.bluntsTotal, 0.25, 'Bruchteil zählt auf bluntsTotal');
  });

  test('Bruchteil mit kumpel: 7.5 s → 0.75 $', () => {
    const state = initialState();
    state.producerCounts.kumpel = 1;
    update(state, 7.5);
    assertApprox(state.money, 0.75, 'Geld nach 7.5 s mit 1 kumpel');
    assertApprox(state.bluntsTotal, 0.75, 'bluntsTotal folgt der Produktion');
  });

  test('Reservoir: geklickte Blunts werden beim update vollständig zu SELL_PRICE_BASE verkauft', () => {
    const state = initialState();
    for (let i = 0; i < 7; i += 1) {
      click(state);
    }
    update(state, 5);
    assertApprox(state.money, 7 * SELL_PRICE_BASE, '7 Klick-Blunts à 1 $ verkauft');
    assert.equal(state.blunts, 0);
    assert.equal(state.bluntsTotal, 7 * CLICK_POWER, 'Klicks bleiben auch nach Verkauf am Zaehler zaehlen');
  });

  test('Reservoir + Produktion: 5 Klicks + 1 maschine über 10 s → 15 $', () => {
    const state = initialState();
    state.producerCounts.maschine = 1;
    for (let i = 0; i < 5; i += 1) {
      click(state);
    }
    update(state, 10);
    assertApprox(state.money, 5 + 10, '5 Klick-Blunts + 10 s Produktion à 1/s verkauft');
    assert.equal(state.blunts, 0);
    assert.equal(state.bluntsTotal, 5 + 10, 'Klicks + Produktion zaehlen beide auf bluntsTotal');
  });

  test('mehrere update-Aufrufe akkumulieren (Zeitbasis, nicht pro Frame)', () => {
    const state = initialState();
    state.producerCounts.kumpel = 1;
    update(state, 10);
    update(state, 10);
    update(state, 10);
    assertApprox(state.money, 3, '3 × 10 s mit 0.1/s ergibt 3 $');
    assertApprox(state.bluntsTotal, 3, 'bluntsTotal akkumuliert über mehrere Updates');
  });

  test('seconds = 0, negativ, NaN und ±Infinity sind No-ops (State exakt unverändert)', () => {
    for (const invalid of [0, -5, NaN, Infinity, -Infinity]) {
      const state = initialState();
      state.money = 25;
      state.blunts = 4;
      state.bluntsTotal = 17;
      state.producerCounts.kumpel = 2;
      state.producerCounts.maschine = 1;
      const vor = snapshot(state);
      update(state, invalid);
      assert.deepEqual(state, vor, `update(state, ${String(invalid)}) darf nichts ändern`);
    }
  });
});

describe('buy (src/logic/game.js)', () => {
  test('zu wenig Geld: false und State exakt unverändert (deep-equal)', () => {
    const state = initialState();
    state.money = 9.99;
    state.blunts = 3;
    const vor = snapshot(state);
    assert.equal(buy(state, 'kumpel'), false, 'kauf bei money < 10 muss fehlschlagen');
    assert.deepEqual(state, vor, 'bei Misserfolg darf sich am State nichts ändern');
  });

  test('genau genug Geld (money = 10): true, money = 0, kumpel-Anzahl = 1', () => {
    const state = initialState();
    state.money = 10;
    assert.equal(buy(state, 'kumpel'), true, 'kauf bei money == price muss gelingen');
    assertApprox(state.money, 0, 'Geld nach Kauf für genau den Preis');
    assert.equal(state.producerCounts.kumpel, 1);
    assert.equal(state.producerCounts.maschine, 0, 'andere Produzenten bleiben unangetastet');
  });

  test('nach 1 kumpel-Kauf: Preis 11.5 (Toleranz), maschine bleibt 120', () => {
    const state = initialState();
    state.money = 10;
    buy(state, 'kumpel');
    assertApprox(producerPrice(state, 'kumpel'), 11.5, 'kumpel-Preis nach 1 Kauf = 10 × 1.15');
    assertApprox(producerPrice(state, 'maschine'), 120, 'maschine-Preis bleibt unverändert');
  });

  test('maschine für 120 $ kaufen', () => {
    const state = initialState();
    state.money = 120;
    assert.equal(buy(state, 'maschine'), true);
    assertApprox(state.money, 0, 'Geld nach maschine-Kauf');
    assert.equal(state.producerCounts.maschine, 1);
    assertApprox(bluntsPerSecond(state), 1, 'bps nach 1 maschine');
  });

  test('mehrere Käufe: Preis folgt 1.15^n und money sinkt um den jeweiligen Preis', () => {
    const state = initialState();
    state.money = 100;
    const basePrice = 10; // kumpel
    for (let n = 0; n < 3; n += 1) {
      const expectedPrice = basePrice * Math.pow(PRICE_FACTOR, n);
      assertApprox(producerPrice(state, 'kumpel'), expectedPrice, `Preis vor Kauf #${n + 1}`);
      assert.equal(buy(state, 'kumpel'), true, `Kauf #${n + 1} muss gelingen`);
      assert.equal(state.producerCounts.kumpel, n + 1);
    }
    // 100 − 10 − 11.5 − 13.225 = 65.275
    const erwartet =
      100 - basePrice - basePrice * PRICE_FACTOR - basePrice * PRICE_FACTOR ** 2;
    assertApprox(state.money, erwartet, 'Restgeld nach 3 kumpel-Käufen');
    assertApprox(producerPrice(state, 'kumpel'), basePrice * PRICE_FACTOR ** 3, 'Preis nach 3 Käufen');
  });

  test('unbekannte id: buy und producerPrice werfen Error, State unverändert', () => {
    const state = initialState();
    state.money = 1000;
    const vor = snapshot(state);
    // Hinweis ab Schritt 2.1: 'growbox' ist keine unbekannte id mehr — hier eine
    // id verwenden, die es in config.PRODUCERS garantiert nicht gibt.
    assert.throws(() => buy(state, 'raumschiff'), /unbekannt/i, 'buy mit unbekannter id wirft');
    assert.throws(() => producerPrice(state, 'raumschiff'), /unbekannt/i, 'producerPrice mit unbekannter id wirft');
    assert.deepEqual(state, vor, 'bei Error darf sich am State nichts ändern');
  });
});

describe('bluntsPerSecond', () => {
  test('ohne Produzenten: 0', () => {
    assert.equal(bluntsPerSecond(initialState()), 0);
  });

  test('Mischbestand: 3 kumpel + 2 maschine → 3×0.1 + 2×1 = 2.3', () => {
    const state = initialState();
    state.producerCounts.kumpel = 3;
    state.producerCounts.maschine = 2;
    assertApprox(bluntsPerSecond(state), 2.3, 'bps bei Mischbestand');
  });

  test('nur kumpel: 5 Stück → 0.5', () => {
    const state = initialState();
    state.producerCounts.kumpel = 5;
    assertApprox(bluntsPerSecond(state), 0.5, 'bps bei 5 kumpel');
  });
});

describe('Integration: Smoke-Pfad Klicks + Käufe + update', () => {
  test('dokumentierter Pfad bleibt über mehrere Aufrufe konsistent', () => {
    const state = initialState();

    // 1) 10 Klicks → Reservoir 10, Geld unverändert, Zaehler zählt mit
    for (let i = 0; i < 10; i += 1) {
      click(state);
    }
    assert.equal(state.blunts, 10);
    assert.equal(state.money, 0);
    assert.equal(state.bluntsTotal, 10, '10 Klicks zählen auf bluntsTotal');

    // 2) 1 s vergehen: 10 Blunts à 1 $ verkauft → 10 $, Reservoir leer
    update(state, 1);
    assertApprox(state.money, 10, 'nach Verkauf der 10 Klick-Blunts');
    assert.equal(state.blunts, 0);
    assert.equal(state.bluntsTotal, 10, 'keine Produzenten → keine zusätzliche Produktion, Zaehler bleibt');

    // 3) 1. kumpel für 10 $ → 0 $ übrig, Preis steigt auf ~11.5
    assert.equal(buy(state, 'kumpel'), true);
    assertApprox(state.money, 0, 'nach 1. kumpel-Kauf');
    assertApprox(producerPrice(state, 'kumpel'), 11.5, 'kumpel-Preis nach 1. Kauf');

    // 4) 12 Klicks + 30 s mit 1 kumpel (0.1/s): Reservoir 12 + 3 produzierte = 15 $
    for (let i = 0; i < 12; i += 1) {
      click(state);
    }
    update(state, 30);
    assertApprox(state.money, 15, 'nach 12 Klicks + 30 s Produktion');
    assert.equal(state.blunts, 0);
    assertApprox(state.bluntsTotal, 10 + 12 + 3, 'Zaehler = 10 Klicks + 12 Klicks + 3 produzierte');

    // 5) 2. kumpel für ~11.5 $ → ~3.5 $ übrig, bps = 0.2
    assert.equal(buy(state, 'kumpel'), true);
    assertApprox(state.money, 3.5, 'nach 2. kumpel-Kauf');
    assert.equal(state.producerCounts.kumpel, 2);
    assertApprox(bluntsPerSecond(state), 0.2, 'bps mit 2 kumpel');

    // 6) 60 s mit 0.2/s → +12 $ → ~15.5 $
    update(state, 60);
    assertApprox(state.money, 15.5, 'nach 60 s mit 2 kumpel');
    assert.equal(state.blunts, 0);
    assertApprox(state.bluntsTotal, 25 + 12, 'Zaehler zählt die 12 produzierten Blunts mit');

    // 7) Kaufversuch mit zu wenig Geld (15.5 < 120) ändert nichts
    const vor = snapshot(state);
    assert.equal(buy(state, 'maschine'), false);
    assert.deepEqual(state, vor, 'fehlgeschlagener Kauf lässt den State exakt unverändert');
  });
});

// Dedizierte Tests für den kumulativen Zähler bluntsTotal (Schritt 1.7,
// Review-Nacharbeit zu Meilenstein 1). Ergänzen die bestehenden Tests und
// isolieren das Verhalten von state.bluntsTotal — nie Reservoir (blunts).
describe('Schritt 1.7: kumulativer Zaehler bluntsTotal (dediziert)', () => {
  test('initialState: bluntsTotal startet bei 0', () => {
    const state = initialState();
    assert.equal(
      state.bluntsTotal,
      0,
      'kumulativer Zaehler initialState().bluntsTotal === 0',
    );
  });

  test('click(): 3 Klicks heben bluntsTotal und blunts gleichzeitig um 3', () => {
    const state = initialState();
    for (let i = 0; i < 3; i += 1) {
      click(state);
    }
    assert.equal(state.blunts, 3, 'Reservoir nach 3 Klicks: 3');
    assert.equal(state.bluntsTotal, 3, 'bluntsTotal nach 3 Klicks: 3');
    assert.equal(state.money, 0, 'Klicks allein ändern money nicht');
  });

  test('bluntsTotal überlebt das Reservoir-Leeren: nach click + update(1) ist Reservoir 0, Zaehler bleibt 3', () => {
    const state = initialState();
    for (let i = 0; i < 3; i += 1) {
      click(state);
    }
    assert.equal(state.blunts, 3, 'vor dem update: 3 gedrehte Blunts im Reservoir');

    update(state, 1); // keine Produzenten → Reservoir (3) wird verkauft, Reservoir = 0
    assert.equal(state.blunts, 0, 'Reservoir ist nach dem Auto-Verkauf geleert');
    assertApprox(state.money, 3, '3 Klick-Blunts à 1 $ verkauft');
    assert.equal(
      state.bluntsTotal,
      3,
      'bluntsTotal bleibt 3 — der kumulative Zaehler wird durch den Verkauf NICHT zurückgesetzt',
    );
  });

  test('update() mit Produzenten: 1 maschine, update(2) ×2 → bluntsTotal 4 (akkumuliert über Ticks)', () => {
    const state = initialState();
    state.producerCounts.maschine = 1; // 1 Blunt/s
    update(state, 2);
    update(state, 2);
    assertApprox(state.bluntsTotal, 4, '2 × (1/s × 2 s) = 4 auf bluntsTotal akkumuliert');
    assert.equal(state.blunts, 0, 'Reservoir bleibt nach jedem update leer');
    assertApprox(state.money, 4, '4 produzierte Blunts à 1 $ verkauft');
  });

  test('Misserfolgsfall: buy() gibt false zurück → bluntsTotal unverändert', () => {
    const state = initialState();
    state.money = 9.99; // unter dem kumpel-Preis 10
    for (let i = 0; i < 3; i += 1) {
      click(state);
    }
    const zaehlerVor = state.bluntsTotal;
    const vor = snapshot(state);

    assert.equal(buy(state, 'kumpel'), false, 'Kauf muss bei money < Preis scheitern');
    assert.equal(
      state.bluntsTotal,
      zaehlerVor,
      'fehlgeschlagener Kauf ändert bluntsTotal nicht',
    );
    assert.deepEqual(state, vor, 'fehlgeschlagener Kauf lässt den ganzen State unverändert');
  });

  test('No-op-Guards: update(state, 0/negativ/NaN) lässt bluntsTotal unverändert', () => {
    for (const invalide of [0, -1, -0.0001, NaN]) {
      const state = initialState();
      state.producerCounts.kumpel = 2; // würde sonst produzieren
      for (let i = 0; i < 3; i += 1) {
        click(state);
      }
      const zaehlerVor = state.bluntsTotal;
      const vor = snapshot(state);

      update(state, invalide);
      assert.equal(
        state.bluntsTotal,
        zaehlerVor,
        `update(state, ${String(invalide)}) darf bluntsTotal nicht ändern`,
      );
      assert.deepEqual(state, vor, `update(state, ${String(invalide)}) ist ein No-op`);
    }
  });
});

// ---------------------------------------------------------------------------
// Schritt 2.1: Alle fünf Produzenten — Verifikation der Config-Werte aus
// SPIEL.md, Preissteigerung ×1.15 für jeden der 5 Produzenten, Vollausbau und
// Knappheitsgrenzen. Ergänzung zu den Tests oben (nichts ersetzt);
// Float-Vergleiche laufen über assertApprox (Toleranz 1e-9).
// ---------------------------------------------------------------------------

describe('Schritt 2.1: Konfigurationswerte exakt aus SPIEL.md', () => {
  test('genau 5 Produzenten mit ids/preisen/raten der SPIEL.md-Tabelle, aufsteigend nach Preis', () => {
    assert.equal(PRODUCERS.length, 5, 'SPIEL.md listet genau 5 Produzenten');
    const erwartet = [
      { id: 'kumpel', basePrice: 10, bluntsPerSecond: 0.1 },
      { id: 'maschine', basePrice: 120, bluntsPerSecond: 1 },
      { id: 'growbox', basePrice: 1400, bluntsPerSecond: 9 },
      { id: 'gewachshaus', basePrice: 16000, bluntsPerSecond: 60 },
      { id: 'fabrik', basePrice: 200000, bluntsPerSecond: 500 },
    ];
    assert.deepEqual(
      PRODUCERS.map(({ id, basePrice, bluntsPerSecond }) => ({ id, basePrice, bluntsPerSecond })),
      erwartet,
      'ids, Startpreise und Raten exakt wie SPIEL.md (Reihenfolge aufsteigend nach Preis)',
    );
    // Aufsteigend nach basePrice — die Reihenfolge ist die Anzeige-Reihenfolge.
    for (let i = 1; i < PRODUCERS.length; i += 1) {
      assert.ok(
        PRODUCERS[i - 1].basePrice < PRODUCERS[i].basePrice,
        `PRODUCERS[${i}] (${PRODUCERS[i].id}) muss teurer sein als PRODUCERS[${i - 1}] (${PRODUCERS[i - 1].id})`,
      );
    }
  });
});

describe('Schritt 2.1: Preissteigerung ×1.15 für jeden der 5 Produzenten', () => {
  for (const producer of PRODUCERS) {
    test(`${producer.id}: Preis nach 1 Kauf = basePrice×1.15, nach 2 Käufen = basePrice×1.15²`, () => {
      const state = initialState();
      state.money = producer.basePrice * 10; // reicht für beide Käufe

      assert.equal(buy(state, producer.id), true, `${producer.id}: 1. Kauf muss gelingen`);
      assert.equal(state.producerCounts[producer.id], 1);
      assertApprox(
        producerPrice(state, producer.id),
        producer.basePrice * PRICE_FACTOR,
        `${producer.id}-Preis nach 1 Kauf (basePrice × 1.15)`,
      );

      assert.equal(buy(state, producer.id), true, `${producer.id}: 2. Kauf muss gelingen`);
      assert.equal(state.producerCounts[producer.id], 2);
      assertApprox(
        producerPrice(state, producer.id),
        producer.basePrice * PRICE_FACTOR ** 2,
        `${producer.id}-Preis nach 2 Käufen (basePrice × 1.15²)`,
      );
    });
  }
});

describe('Schritt 2.1: Vollausbau, Knappheitsgrenze und Produktion mehrerer Produzenten', () => {
  test('Vollausbau: je 1 von jedem Produzenten → 570.1 Blunts/s (Toleranz)', () => {
    const state = initialState();
    for (const producer of PRODUCERS) {
      state.producerCounts[producer.id] = 1;
    }
    assertApprox(bluntsPerSecond(state), 570.1, '0.1 + 1 + 9 + 60 + 500 = 570.1 (SPIEL.md-Tabelle)');
  });

  test('growbox: money = 1400 (exakt genug) → true; money = 1399.999 → false, State unverändert', () => {
    const knapp = initialState();
    knapp.money = 1399.999; // eine Tausendstelpreis unter 1400
    const vor = snapshot(knapp);
    assert.equal(buy(knapp, 'growbox'), false, '1399.999 < 1400 muss scheitern');
    assert.deepEqual(knapp, vor, 'fehlgeschlagener Kauf lässt den State exakt unverändert');

    const genau = initialState();
    genau.money = 1400;
    assert.equal(buy(genau, 'growbox'), true, 'money == 1400 muss gelingen');
    assertApprox(genau.money, 0, 'Geld nach genauem Kauf auf 0');
    assert.equal(genau.producerCounts.growbox, 1);
    assertApprox(bluntsPerSecond(genau), 9, 'bps nach 1 growbox (9/s)');
  });

  // Hinweis: 1 gewachshaus = 60 Blunts/s (SPIEL.md) → über 10 s sind das
  // 600 Blunts, nicht 60 (60 wären genau 1 s Produktion). Konsistent mit
  // «1 maschine (1/s) über 10 s → +10 $» im bestehenden Test oben.
  test('1 gewachshaus über 10 s: 60/s × 10 s = 600 produzierte Blunts → +600 $ Geld, bluntsTotal +600', () => {
    const state = initialState();
    state.producerCounts.gewachshaus = 1; // 60 Blunts/s
    update(state, 10);
    assertApprox(state.money, 600, '600 produzierte Blunts à 1 $ verkauft');
    assert.equal(state.blunts, 0, 'Reservoir nach dem Auto-Verkauf leer');
    assertApprox(state.bluntsTotal, 600, '60/s × 10 s zählen auf den kumulativen Zaehler');
  });

  test('1 gewachshaus über 1 s: +60 produzierte Blunts → +60 $ Geld, bluntsTotal +60', () => {
    const state = initialState();
    state.producerCounts.gewachshaus = 1; // 60 Blunts/s
    update(state, 1);
    assertApprox(state.money, 60, '60 produzierte Blunts à 1 $ verkauft');
    assert.equal(state.blunts, 0, 'Reservoir nach dem Auto-Verkauf leer');
    assertApprox(state.bluntsTotal, 60, '60/s × 1 s zählen auf den kumulativen Zaehler');
  });

  test('Mischproduktion: kumpel + maschine + gewachshaus über 10 s → (0.1 + 1 + 60) × 10 = 611', () => {
    const state = initialState();
    state.producerCounts.kumpel = 1; // 0.1/s
    state.producerCounts.maschine = 1; // 1/s
    state.producerCounts.gewachshaus = 1; // 60/s
    update(state, 10);
    assertApprox(state.money, 611, '(0.1 + 1 + 60) Blunts/s × 10 s, alles à 1 $ verkauft');
    assert.equal(state.blunts, 0, 'Reservoir komplett verkauft');
    assertApprox(state.bluntsTotal, 611, 'Zaehler akkumuliert die Gesamtproduktion aller Produzenten');
  });
});
