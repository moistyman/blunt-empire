// Unit-Tests für die Erfolgs-Logik von Blunt Empire (Meilenstein 5, Schritt 5.2).
// Lauf: npm test (node --test). Reine Logik-Tests, kein DOM, kein Storage.
// Grundlage: PLAN.md Meilenstein 5 (Design-Entscheidungen: 10 Erfolge, 7 Prüftypen)
// und src/logic/config.js (ACHIEVEMENTS). Die Erwartungswerte der Grenzwert-Tests
// (target−1 / target) sind eigenständig gegen die Config-Werte gerechnet — z. B.
// millionaer: 999999 → gesperrt, 1000000 → frei (nicht z. B. 100000).
// State-Unveränderlichkeit wird per structuredClone + deepEqual geprüft.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { initialState } from '../src/logic/state.js';
import { checkAchievements, isUnlocked } from '../src/logic/achievements.js';
import { ACHIEVEMENTS, SORTEN, PRODUCERS } from '../src/logic/config.js';

describe('Config-Sanity: ACHIEVEMENTS (src/logic/config.js)', () => {
  test('genau 10 Einträge mit eindeutigen ids (Design-Entscheidung PLAN.md M5)', () => {
    assert.equal(ACHIEVEMENTS.length, 10, 'Design-Entscheidung: 10 Erfolge');
    const ids = ACHIEVEMENTS.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length, 'ids müssen eindeutig sein');
  });

  test('jeder Eintrag hat id/name/desc/type als Strings; Targets > 0 (sortenAlle: null)', () => {
    ACHIEVEMENTS.forEach((a, i) => {
      const wo = `Eintrag ${i}`;
      assert.ok(typeof a.id === 'string' && a.id.length > 0, `${wo}: id fehlt/leer`);
      assert.ok(typeof a.name === 'string' && a.name.length > 0, `${wo} (${a.id}): name fehlt/leer`);
      assert.ok(typeof a.desc === 'string' && a.desc.length > 0, `${wo} (${a.id}): desc fehlt/leer`);
      assert.ok(typeof a.type === 'string' && a.type.length > 0, `${wo} (${a.id}): type fehlt/leer`);
      for (const [key, wert] of Object.entries(a)) {
        assert.ok(typeof wert !== 'function', `${wo} (${a.id}.${key}): Config ist datengetrieben — keine Funktionen`);
      }
      if (a.type === 'sortenAlle') {
        assert.equal(a.target, null, `${wo} (${a.id}): sortenAlle hat target null («alle Sorten» ist das Ziel)`);
      } else {
        assert.ok(Number.isFinite(a.target) && a.target > 0, `${wo} (${a.id}): target muss > 0 sein`);
      }
    });
  });

  test('alle Prüftypen sind die 7 bekannten; produzentId verweist auf eine PRODUCERS-id', () => {
    const BEKANNTE_TYPEN = new Set([
      'bluntsTotal',
      'produzentenGesamt',
      'produzentId',
      'upgradesAnzahl',
      'sortenAlle',
      'lifetimeMoney',
      'reputation',
    ]);
    const producerIds = new Set(PRODUCERS.map((p) => p.id));
    for (const a of ACHIEVEMENTS) {
      assert.ok(BEKANNTE_TYPEN.has(a.type), `${a.id}: Typ «${a.type}» ist kein bekannter Prüftyp`);
      if (a.type === 'produzentId') {
        assert.ok(
          producerIds.has(a.producerId),
          `${a.id}: producerId «${a.producerId}» verweist auf keine PRODUCERS-id`,
        );
      }
    }
  });
});

describe('checkAchievements: Prüftypen mit Grenzwerten (target−1 / target)', () => {
  test('bluntsTotal: 0/1/99/100/999/1000 — erste-zug(1), haendig(100), veteran(1000)', () => {
    const state = initialState();
    assert.deepEqual(checkAchievements(state), [], '0 Blunts → nichts freigeschaltet');

    state.bluntsTotal = 1;
    assert.deepEqual(checkAchievements(state), ['erste-zug'], 'target 1 erreicht → erste-zug');

    state.bluntsTotal = 99;
    assert.deepEqual(checkAchievements(state), [], '99 < 100 → haendig bleibt gesperrt');
    assert.equal(isUnlocked(state, 'haendig'), false);

    state.bluntsTotal = 100;
    assert.deepEqual(checkAchievements(state), ['haendig'], 'target 100 erreicht → haendig');

    state.bluntsTotal = 999;
    assert.deepEqual(checkAchievements(state), [], '999 < 1000 → veteran bleibt gesperrt');

    state.bluntsTotal = 1000;
    assert.deepEqual(checkAchievements(state), ['veteran'], 'target 1000 erreicht → veteran');
  });

  test('produzentenGesamt: Summen 0/1/24/25 — crew(1), crew-25(25); zählt GESUMMERT', () => {
    const state = initialState();
    assert.deepEqual(checkAchievements(state), [], 'Summe 0 → nichts freigeschaltet');

    state.producerCounts.kumpel = 1;
    assert.deepEqual(checkAchievements(state), ['crew'], 'Summe 1 → crew');

    state.producerCounts.kumpel = 24; // Summe 24 — Einzelwert 24 reicht für crew-25 nicht
    assert.deepEqual(checkAchievements(state), [], 'Summe 24 < 25 → crew-25 bleibt gesperrt');

    state.producerCounts.maschine = 1; // Summe 24+1 = 25: über mehrere Producer verteilt
    assert.deepEqual(checkAchievements(state), ['crew-25'], 'Summe 25 (24+1) → crew-25');
  });

  test('produzentId: nur die referenzierte Producer-id zählt (fabrik) — andere reichen nicht', () => {
    const state = initialState();
    state.producerCounts.kumpel = 50;
    state.producerCounts.maschine = 25;
    checkAchievements(state);
    assert.equal(isUnlocked(state, 'imperium'), false, '75 Producer ohne Fabrik → imperium bleibt gesperrt');
    assert.equal(isUnlocked(state, 'crew-25'), true, 'Summe 75 ≥ 25 → crew-25 (anderer Prüftyp)');

    state.producerCounts.fabrik = 1;
    assert.deepEqual(checkAchievements(state), ['imperium'], 'target 1 bei fabrik → imperium');
  });

  test('upgradesAnzahl: 0 → nichts, 1 → erstes-upgrade (target 1)', () => {
    const state = initialState();
    assert.deepEqual(checkAchievements(state), [], '0 Upgrades → nichts freigeschaltet');

    state.ownedUpgrades = ['papers'];
    assert.deepEqual(checkAchievements(state), ['erstes-upgrade'], '1 Upgrade → erstes-upgrade');
  });

  test('sortenAlle: eine Sorte fehlt → gesperrt; alle Sorten aus config → freigeschaltet', () => {
    const sortenIds = SORTEN.map((s) => s.id); // aus config ableiten, nicht hardcoden
    assert.ok(sortenIds.length >= 2, 'Grenzkriterium «eine fehlt» nur mit ≥ 2 Sorten sinnvoll');

    const fast = initialState();
    fast.ownedUpgrades = sortenIds.slice(0, -1); // genau eine Sorte fehlt
    assert.deepEqual(
      checkAchievements(fast),
      ['erstes-upgrade'],
      'Länge ≥ 1 schaltet erstes-upgrade — sommelier braucht ALLE Sorten',
    );
    assert.equal(isUnlocked(fast, 'sommelier'), false, 'eine Sorte fehlt → sommelier bleibt gesperrt');

    const alle = initialState();
    alle.ownedUpgrades = [...sortenIds];
    assert.deepEqual(
      checkAchievements(alle),
      ['erstes-upgrade', 'sommelier'],
      'alle Sorten → erstes-upgrade (#7) und sommelier (#8) in Config-Reihenfolge',
    );
  });

  test('lifetimeMoney: 999999 → gesperrt, 1000000 → millionaer (target 1M)', () => {
    const state = initialState();
    state.lifetimeMoney = 999_999;
    checkAchievements(state);
    assert.equal(isUnlocked(state, 'millionaer'), false, '999999 < 1000000');

    state.lifetimeMoney = 1_000_000;
    assert.deepEqual(checkAchievements(state), ['millionaer'], 'target 1000000 erreicht → millionaer');
  });

  test('reputation: 0 → nichts, 1 → neuanfang (target 1)', () => {
    const state = initialState();
    assert.deepEqual(checkAchievements(state), [], 'Ruf 0 → nichts freigeschaltet');

    state.reputation = 1;
    assert.deepEqual(checkAchievements(state), ['neuanfang'], 'target 1 erreicht → neuanfang');
  });
});

describe('checkAchievements: Idempotenz, Rückgabe-Umfang, Reihenfolge, Mutations-Freiheit', () => {
  test('Idempotenz: zweiter Aufruf mit unverändertem State → [], keine Duplikate', () => {
    const state = initialState();
    state.bluntsTotal = 1000;
    state.reputation = 1;

    const erste = checkAchievements(state);
    assert.deepEqual(erste, ['erste-zug', 'haendig', 'veteran', 'neuanfang'], 'Config-Reihenfolge');

    assert.deepEqual(checkAchievements(state), [], 'zweiter Aufruf → nichts neu');

    state.bluntsTotal = 5000; // weiterhin erfüllt, aber nichts NEU
    assert.deepEqual(checkAchievements(state), [], 'es werden nur NEU freigeschaltete ids zurückgegeben');
    assert.deepEqual(state.unlockedAchievements, erste, 'keine Duplikate in state.unlockedAchievements');
  });

  test('Rückgabe enthält nur neue ids: bereits freigeschaltete ids werden übersprungen', () => {
    const state = initialState();
    state.unlockedAchievements = ['erste-zug']; // z. B. aus einem früheren Spielstand
    state.bluntsTotal = 1; // erste-zug wäre erfüllt — ist aber schon frei

    assert.deepEqual(checkAchievements(state), [], 'bereits freigeschaltet → übersprungen');
    assert.deepEqual(state.unlockedAchievements, ['erste-zug'], 'kein Duplikat angehängt');
  });

  test('Reihenfolge (Teilmenge): Rückgabe folgt Config-Reihenfolge, nicht Alphabet', () => {
    const state = initialState();
    state.bluntsTotal = 1000;
    state.reputation = 1;
    // Config-Reihenfolge dieser vier: erste-zug(1), haendig(2), veteran(3), neuanfang(10).
    // Alphabetisch wäre es [haendig, neuanfang, erste-zug, veteran] — bewusst anders.
    assert.deepEqual(checkAchievements(state), ['erste-zug', 'haendig', 'veteran', 'neuanfang']);
  });

  test('Reihenfolge (alle 10 gleichzeitig erfüllbar): vollständige Config-Reihenfolge', () => {
    const state = initialState();
    state.bluntsTotal = 1000; // erste-zug, haendig, veteran
    state.producerCounts.kumpel = 13; // Summe 13+12+1 = 26 ≥ 25 → crew, crew-25
    state.producerCounts.maschine = 12;
    state.producerCounts.fabrik = 1; // imperium (+ zählt in die Summe)
    state.ownedUpgrades = [...SORTEN.map((s) => s.id), 'papers']; // 5 ≥ 1 + alle Sorten
    state.lifetimeMoney = 1_000_000; // millionaer
    state.reputation = 1; // neuanfang

    assert.deepEqual(
      checkAchievements(state),
      ACHIEVEMENTS.map((a) => a.id),
      'Rückgabe = Config-Reihenfolge (erste-zug … neuanfang), nicht alphabetisch',
    );
  });

  test('Mutations-Freiheit: checkAchievements ändert NUR unlockedAchievements', () => {
    const state = initialState();
    state.bluntsTotal = 1000;
    state.producerCounts.kumpel = 25;
    state.producerCounts.fabrik = 1;
    state.ownedUpgrades = [...SORTEN.map((s) => s.id), 'papers'];
    state.lifetimeMoney = 1_000_000;
    state.reputation = 1;
    const vor = structuredClone(state);

    const neu = checkAchievements(state);

    assert.deepEqual(neu, ACHIEVEMENTS.map((a) => a.id), 'alles freigeschaltet');
    assert.deepEqual(
      Object.keys(state).sort(),
      Object.keys(vor).sort(),
      'keine neuen/gelöschten Felder',
    );
    for (const key of Object.keys(vor)) {
      if (key === 'unlockedAchievements') continue;
      assert.deepEqual(state[key], vor[key], `Feld ${key} darf sich nicht ändern`);
    }
    assert.deepEqual(
      state.unlockedAchievements,
      [...vor.unlockedAchievements, ...neu],
      'unlockedAchievements = alter Inhalt + Neu-Ergänzung (Reihenfolge)',
    );
  });

  test('Defensiv: fehlendes/ungültiges unlockedAchievements-Feld wird mit [] initialisiert', () => {
    const fehlt = initialState();
    delete fehlt.unlockedAchievements; // State außerhalb des initialState-Vertrags
    fehlt.bluntsTotal = 1;
    assert.deepEqual(checkAchievements(fehlt), ['erste-zug'], 'funktioniert trotz fehlendem Feld');
    assert.deepEqual(fehlt.unlockedAchievements, ['erste-zug'], 'Feld wurde mit [] initialisiert und befüllt');

    const nullWert = initialState();
    nullWert.unlockedAchievements = null;
    nullWert.bluntsTotal = 1;
    assert.deepEqual(checkAchievements(nullWert), ['erste-zug'], 'null-Feld wird ebenfalls geheilt');
    assert.deepEqual(nullWert.unlockedAchievements, ['erste-zug']);
  });
});

describe('isUnlocked', () => {
  test('positiv, negativ, unbekannte id, defektes Feld → korrekt, nie Crash', () => {
    const state = initialState();
    state.unlockedAchievements = ['erste-zug'];
    assert.equal(isUnlocked(state, 'erste-zug'), true, 'freigeschaltete id → true');
    assert.equal(isUnlocked(state, 'haendig'), false, 'nicht freigeschaltete id → false');
    assert.equal(isUnlocked(state, 'gibtEsNicht'), false, 'unbekannte id → false');

    delete state.unlockedAchievements;
    assert.equal(isUnlocked(state, 'erste-zug'), false, 'fehlendes Feld → false, kein Crash');

    state.unlockedAchievements = null;
    assert.equal(isUnlocked(state, 'erste-zug'), false, 'null-Feld → false, kein Crash');
  });
});

describe('Robustheit: unbekannter Prüftyp (Config-Versehen)', () => {
  test('unbekannter Typ crasht nicht — der Erfolg bleibt gesperrt (default-Branch)', () => {
    // Temporäres Config-Experiment: ACHIEVEMENTS ist ein veränderbares Array
    // (const verbietet nur das Rebinden). node:test führt Tests innerhalb einer
    // Datei sequenziell aus; der finally-Block stellt den Zustand sicher her.
    const falschang = { id: 'test-unbekannt-typ', name: 'Test', desc: 'Test', type: 'quatsch', target: 1 };
    ACHIEVEMENTS.push(falschang);
    try {
      const state = initialState();
      state.bluntsTotal = 999_999;
      let neu;
      assert.doesNotThrow(() => { neu = checkAchievements(state); }, 'unbekannter Typ darf nicht werfen');
      assert.equal(neu.includes('test-unbekannt-typ'), false, 'Erfolg mit unbekanntem Typ bleibt gesperrt');
    } finally {
      ACHIEVEMENTS.pop();
    }
    assert.equal(ACHIEVEMENTS.length, 10, 'Config nach dem Experiment unverändert');
  });
});