// Smoke-Test für src/ui/render.js (Schritt 1.4, erweitert in 2.1, 3.3, 4.3,
// 5.3, 5.4, 5.6 und 5.8) mit minimalem Fake-DOM.
// Bewusst ohne Abhängigkeiten (kein jsdom): nur die DOM-APIs, die render.js
// tatsächlich benutzt (createElement/createTextNode, appendChild/append,
// textContent, className/id/dataset/type/disabled, addEventListener,
// querySelector für '#id', '.klasse' und '.klasse[data-id="wert"]').

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUI,
  updateUI,
  zeigeToast,
  konfiguriereToastTimer,
  erfolgToastText,
  offlineToastText,
} from '../src/ui/render.js';
import { initialState } from '../src/logic/state.js';
import { click, update, buy, buyUpgrade } from '../src/logic/game.js';
import { checkAchievements } from '../src/logic/achievements.js';
import { applyOffline, serialize, deserialize } from '../src/logic/save.js';
import {
  PRODUCERS,
  CLICK_UPGRADES,
  SORTEN,
  SELL_PRICE_BASE,
  PRESTIGE_NAME,
  PRESTIGE_BONUS,
  PRESTIGE_DIVISOR,
  ACHIEVEMENTS,
} from '../src/logic/config.js';
import { formatNumber } from '../src/logic/format.js';

// --- Minimal-Stub -----------------------------------------------------------

function matches(node, selector) {
  if (selector.startsWith('#')) return node.id === selector.slice(1);
  const m = selector.match(/^\.([\w-]+)(?:\[data-id="([^"]+)"\])?$/);
  assert.ok(m, `Stub: Selector nicht unterstützt: ${selector}`);
  if (!node.className.split(/\s+/).includes(m[1])) return false;
  return m[2] === undefined || String(node.dataset.id) === m[2];
}

function makeNode(tag) {
  return {
    tagName: tag,
    children: [],
    className: '',
    id: '',
    type: '',
    disabled: false,
    dataset: {},
    _text: '',
    _listeners: {},
    get textContent() { return this._text; },
    set textContent(value) { this._text = String(value); this.children = []; },
    appendChild(child) { this.children.push(child); return child; },
    append(...nodes) { this.children.push(...nodes); },
    addEventListener(type, fn) { (this._listeners[type] ??= []).push(fn); },
    querySelector(selector) {
      const found = [];
      (function walk(node) {
        for (const child of node.children) {
          if (matches(child, selector)) found.push(child);
          walk(child);
        }
      })(this);
      return found[0] ?? null;
    },
  };
}

function useFakeDom() {
  globalThis.document = {
    createElement: makeNode,
    createTextNode: (text) => {
      const node = makeNode('#text');
      node._text = text;
      return node;
    },
  };
  return makeNode('div'); // #app-Container
}

// Label der Stat-Zeile, die den Wert-Knoten mit der uebergebenen id enthaelt.
function statLabel(root, valueId) {
  const stats = root.querySelector('.stats');
  const row = stats.children.find((child) => child.querySelector(`#${valueId}`));
  assert.ok(row, `keine Stat-Zeile mit #${valueId} gefunden`);
  return row.querySelector('.stat-label').textContent;
}

// --- Tests ------------------------------------------------------------------

test('buildUI: Klick-Fläche, Stat-Zeilen und genau eine Karte pro Config-Produzent (Schritt 2.1)', () => {
  const root = useFakeDom();
  const clicks = [];
  const buys = [];
  buildUI(root, { onClick: () => clicks.push(1), onBuy: (id) => buys.push(id) });

  const clickArea = root.querySelector('#click-area');
  assert.ok(clickArea, '#click-area existiert');
  for (const id of ['stat-money', 'stat-blunts', 'stat-rate']) {
    assert.ok(root.querySelector(`#${id}`), `#${id} existiert`);
  }
  // Schritt 1.7: die Blunts-Zeile zeigt den kumulativen Zaehler, nicht das
  // Reservoir — das Label sagt das auch.
  assert.equal(statLabel(root, 'stat-blunts'), 'Blunts gedreht');

  // Schritt 2.1: Die Liste wird aus config.PRODUCERS abgeleitet — genau eine
  // Karte pro Eintrag, keine hartcodierte Anzahl (früher: zwei Produzenten).
  const section = root.querySelector('.producers');
  assert.ok(section, '.producers-Sektion existiert');
  const cards = section.children.filter((child) => child.className.split(/\s+/).includes('producer-card'));
  assert.equal(cards.length, PRODUCERS.length, `genau ${PRODUCERS.length} Produzenten-Karten (eine pro Config-Eintrag)`);

  for (const producer of PRODUCERS) {
    const card = root.querySelector(`.producer-card[data-id="${producer.id}"]`);
    assert.ok(card, `Produzenten-Karte für "${producer.id}" existiert`);
    const button = card.querySelector('.buy-button');
    assert.ok(button, `Kauf-Button in Karte "${producer.id}" existiert`);
    // Event-Delegation: Klick erreicht nur den Handler, keine Logik in render.js.
    button._listeners.click[0]();
  }
  clickArea._listeners.click[0]();
  assert.deepEqual(buys, PRODUCERS.map((p) => p.id), 'Kauf-Buttons melden die Config-ids in Reihenfolge');
  assert.deepEqual(clicks, [1]);
});

test('updateUI: kumpel-Button disabled bei money=0, enabled bei money>=10', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState(); // money: 0

  updateUI(root, state);
  const kumpel = root.querySelector('.buy-button[data-id="kumpel"]');
  assert.equal(kumpel.disabled, true, 'money=0 < Preis 10 -> disabled');
  assert.equal(root.querySelector('#stat-money').textContent, '0 $');
  assert.equal(root.querySelector('#stat-rate').textContent, '0 Blunts/s');
  assert.equal(root.querySelector('#stat-blunts').textContent, '0');

  // Schritt 1.7: die Blunts-Zeile folgt state.bluntsTotal (kumulativ) und
  // NICHT state.blunts (Reservoir, das jeder Tick auf 0 setzt).
  state.blunts = 99; // Reservoir — darf nicht in der Anzeige landen
  state.bluntsTotal = 42;
  updateUI(root, state);
  assert.equal(
    root.querySelector('#stat-blunts').textContent,
    '42',
    'Anzeige zeigt den kumulativen Zaehler, nicht das Reservoir',
  );

  state.money = 10; // genau genug für Kumpel (10), nicht für Drehmaschine (120)
  updateUI(root, state);
  assert.equal(kumpel.disabled, false, 'money=10 >= Preis 10 -> enabled');
  assert.equal(
    root.querySelector('.buy-button[data-id="maschine"]').disabled,
    true,
    'maschine (120) bleibt disabled',
  );
  assert.equal(root.querySelector('#stat-money').textContent, '10 $');
  assert.match(kumpel.textContent, /^Kaufen · 10 \$$/);
});

// Regressionstest zum Review-Befund von Schritt 1.7: Die Zeile «Blunts
// gedreht» muss den kumulativen Zaehler zeigen — auch wenn das Reservoir
// gerade durch den Auto-Verkauf geleert wurde.
test('Schritt 1.7 Regression: «Blunts gedreht» zeigt 5 nach 5 Klicks + update, obwohl Reservoir 0 ist', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();

  // Echten Spielablauf statt manueller State-Zuweisung: 5 Klicks + 1 Tick.
  for (let i = 0; i < 5; i += 1) {
    click(state);
  }
  update(state, 1); // keine Produzenten → Reservoir (5) wird verkauft, Reservoir = 0

  assert.equal(state.blunts, 0, 'Vorbedingung: Reservoir ist nach dem Auto-Verkauf leer');
  assert.equal(state.bluntsTotal, 5, 'Vorbedingung: kumulativer Zaehler zählt 5');

  updateUI(root, state);
  assert.equal(
    root.querySelector('#stat-blunts').textContent,
    '5',
    'Zeile «Blunts gedreht» zeigt bluntsTotal (5), nicht das geleerte Reservoir (0)',
  );
});

// Schritt 2.1: Auch der teuerste neue Produzent (fabrik, 200000 $) kommt
// allein aus config.PRODUCERS — bei money=0 sind alle 5 Kauf-Buttons
// disabled, und die Preise stehen im Button-Text im Kurzformat («200K»).
test('updateUI: bei money=0 sind alle 5 Kauf-Buttons disabled; fabrik-Preis als «200K» formatiert', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState(); // money: 0

  updateUI(root, state);

  for (const producer of PRODUCERS) {
    const button = root.querySelector(`.buy-button[data-id="${producer.id}"]`);
    assert.ok(button, `Kauf-Button für "${producer.id}" existiert`);
    assert.equal(
      button.disabled,
      true,
      `${producer.id} (Preis ${producer.basePrice}) muss bei money=0 disabled sein`,
    );
  }

  // Kurzformat gemäss SPIEL.md («Grosse Zahlen als 1.2K, 3.4M, ...»):
  // 200000 -> «200K», 16000 -> «16K», 1400 -> «1.4K»; darunter normal.
  assert.match(
    root.querySelector('.buy-button[data-id="fabrik"]').textContent,
    /^Kaufen · 200K \$$/,
    'fabrik-Preis 200000 wird als «200K» angezeigt',
  );
  assert.match(
    root.querySelector('.buy-button[data-id="gewachshaus"]').textContent,
    /^Kaufen · 16K \$$/,
    'gewachshaus-Preis 16000 wird als «16K» angezeigt',
  );
  assert.match(
    root.querySelector('.buy-button[data-id="growbox"]').textContent,
    /^Kaufen · 1.4K \$$/,
    'growbox-Preis 1400 wird als «1.4K» angezeigt',
  );
  assert.match(
    root.querySelector('.buy-button[data-id="maschine"]').textContent,
    /^Kaufen · 120 \$$/,
    'maschine-Preis 120 liegt unter 1000 und bleibt ohne Kurzformat',
  );

  // money = 200000: fabrik ist gerade bezahlbar -> enabled.
  state.money = 200000;
  updateUI(root, state);
  assert.equal(
    root.querySelector('.buy-button[data-id="fabrik"]').disabled,
    false,
    'money=200000 >= Preis 200000 -> enabled',
  );
});

// --- Schritt 3.3: Upgrade-Bereiche + Stufen-Badges ----------------------------

// Karten einer Upgrade-Gruppe (Gruppe > .upgrade-grid > .upgrade-card-Karten).
function gridCards(groupEl) {
  const grid = groupEl.children.find((c) => c.className.split(/\s+/).includes('upgrade-grid'));
  assert.ok(grid, 'upgrade-grid in der Gruppe gefunden');
  return grid.children;
}

test('buildUI: Upgrade-Fläche mit 2 Klick-Upgrade- und 4 Sorten-Karten (data-id) + Verkaufspreis-Zeile (Schritt 3.3)', () => {
  const root = useFakeDom();
  const upgradeBuys = [];
  buildUI(root, {
    onClick() {},
    onBuy() {},
    onBuyUpgrade: (id) => upgradeBuys.push(id),
  });

  // Eine Upgrade-Sektion mit Überschrift «Upgrades» und genau zwei Gruppen.
  const section = root.querySelector('#upgrades');
  assert.ok(section, '#upgrades-Sektion existiert');
  const heading = section.children.find((c) => c.tagName === 'h2');
  assert.equal(heading.textContent, 'Upgrades');

  const gruppen = section.children.filter((c) => c.className.split(/\s+/).includes('upgrade-group'));
  assert.equal(gruppen.length, 2, 'zwei Gruppen: Klick-Upgrades und Sorten');
  const [klickGruppe, sortenGruppe] = gruppen;
  assert.equal(
    klickGruppe.children.find((c) => c.tagName === 'h3').textContent,
    'Klick-Upgrades',
  );
  assert.equal(
    sortenGruppe.children.find((c) => c.tagName === 'h3').textContent,
    'Sorten',
  );

  // Genau eine Karte pro Config-Eintrag — abgeleitet, nicht hartcodiert:
  // 2 Klick-Upgrades + 4 Sorten.
  assert.equal(CLICK_UPGRADES.length, 2);
  assert.equal(SORTEN.length, 4);
  assert.equal(gridCards(klickGruppe).length, 2, 'zwei Klick-Upgrade-Karten');
  assert.equal(gridCards(sortenGruppe).length, 4, 'vier Sorten-Karten');

  // Event-Delegation wie beim Kauf-Button: Klick meldet die Config-id an
  // handlers.onBuyUpgrade — Reihenfolge wie in den Config-Listen.
  for (const upgrade of [...CLICK_UPGRADES, ...SORTEN]) {
    const card = root.querySelector(`.upgrade-card[data-id="${upgrade.id}"]`);
    assert.ok(card, `Upgrade-Karte für "${upgrade.id}" existiert`);
    const button = card.querySelector('.buy-button');
    assert.ok(button, `Kauf-Button in Upgrade-Karte "${upgrade.id}" existiert`);
    button._listeners.click[0]();
  }
  assert.deepEqual(
    upgradeBuys,
    [...CLICK_UPGRADES, ...SORTEN].map((u) => u.id),
    'Upgrade-Buttons melden die Config-ids in Reihenfolge',
  );

  // Stats: zusätzliche Zeile «Verkaufspreis» mit Wert-Knoten #stat-sale-price.
  assert.ok(root.querySelector('#stat-sale-price'), '#stat-sale-price existiert');
  assert.equal(statLabel(root, 'stat-sale-price'), 'Verkaufspreis');
});

test('buildUI: Upgrade-Button-Klick ohne onBuyUpgrade-Handler wirft nicht (Verdrahtung erst in 3.4)', () => {
  // Bisheriger main.js-Stand: handlers haben nur onClick/onBuy — der optionale
  // Handler darf fehlen, ohne dass ein Klick crashen darf.
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const button = root.querySelector('.buy-button[data-id="papers"]');
  assert.ok(button, 'papers-Button existiert');
  assert.doesNotThrow(() => button._listeners.click[0]());
});

test('updateUI: Verkaufspreis-Zeile folgt salePrice; bei money=0 alle Upgrade-Buttons disabled; besessene Karte .owned + «Besitzt» (Schritt 3.3)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {}, onBuyUpgrade() {} });
  const state = initialState(); // money: 0, keine Upgrades

  updateUI(root, state);
  assert.equal(root.querySelector('#stat-sale-price').textContent, '1 $/Blunt');

  for (const upgrade of [...CLICK_UPGRADES, ...SORTEN]) {
    const button = root.querySelector(`.buy-button[data-id="${upgrade.id}"]`);
    assert.ok(button, `Upgrade-Button für "${upgrade.id}" existiert`);
    assert.equal(button.disabled, true, `${upgrade.id} (Preis ${upgrade.price}) ist bei money=0 disabled`);
  }

  // Besitzt-Zustand: papers gekauft — die Karte ist auch bei genug Geld
  // (1000 >= 50) disabled und zeigt «Besitzt»; finger (500) bleibt kaufbar.
  state.money = 1000;
  state.ownedUpgrades = ['papers'];
  updateUI(root, state);

  const papersCard = root.querySelector('.upgrade-card[data-id="papers"]');
  assert.ok(
    papersCard.className.split(/\s+/).includes('owned'),
    'papers-Karte hat die Klasse .owned',
  );
  const papersButton = root.querySelector('.buy-button[data-id="papers"]');
  assert.equal(papersButton.disabled, true, 'besessenes Upgrade bleibt disabled');
  assert.equal(papersButton.textContent, 'Besitzt');

  const fingerCard = root.querySelector('.upgrade-card[data-id="finger"]');
  assert.ok(!fingerCard.className.split(/\s+/).includes('owned'), 'ungekaufte Karte ohne .owned');
  const fingerButton = root.querySelector('.buy-button[data-id="finger"]');
  assert.equal(fingerButton.disabled, false, 'finger (500) ist bei money=1000 kaufbar');
  assert.match(fingerButton.textContent, /^Kaufen · 500 \$$/);

  // Die Verkaufspreis-Zeile macht die Sorten-Wirkung sichtbar: 1 besessene
  // Sorte -> 2 $/Blunt (salePrice aus src/logic, keine UI-Formel).
  state.ownedUpgrades = ['papers', 'blauerSamt'];
  updateUI(root, state);
  assert.equal(root.querySelector('#stat-sale-price').textContent, '2 $/Blunt');
});

test('updateUI: Stufen-Fortschritt je Produzent — 7 -> «7/10», 50 -> «Alle ... erreicht» (Schritt 3.3)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {}, onBuyUpgrade() {} });
  const state = initialState();
  const kumpel = root.querySelector('.producer-card[data-id="kumpel"]');

  // Stufe 0 (7 < 10): Fortschritt «7/10», kein Badge.
  state.producerCounts.kumpel = 7;
  updateUI(root, state);
  assert.equal(kumpel.querySelector('.milestone-badges').textContent, '');
  assert.equal(
    kumpel.querySelector('.milestone-text').textContent,
    'Nächste ×2 bei 10 Stück: 7/10',
  );

  // Stufe 1 erreicht (12 >= 10): Badge «×2 ✓», nächste Schwelle 25.
  state.producerCounts.kumpel = 12;
  updateUI(root, state);
  assert.equal(kumpel.querySelector('.milestone-badges').textContent, '×2 ✓');
  assert.equal(
    kumpel.querySelector('.milestone-text').textContent,
    'Nächste ×2 bei 25 Stück: 12/25',
  );

  // Alle 3 Stufen erreicht (50): Abschluss-Text mit Maximal-Multiplikator ×8.
  state.producerCounts.kumpel = 50;
  updateUI(root, state);
  assert.match(
    kumpel.querySelector('.milestone-text').textContent,
    /^Alle ×2-Boni erreicht \(×8\)$/,
  );
  assert.equal(kumpel.querySelector('.milestone-badges').textContent, '×8 ✓');

  // Andere Produzenten bleiben unberuehrt: Bestand 0 -> «0/10».
  const maschine = root.querySelector('.producer-card[data-id="maschine"]');
  assert.equal(
    maschine.querySelector('.milestone-text').textContent,
    'Nächste ×2 bei 10 Stück: 0/10',
  );
  assert.equal(maschine.querySelector('.milestone-badges').textContent, '');
});

// --- Tester-Ergaenzungen (Verifikation Schritt 3.3) ----------------------------

// Geld-Grenze EXAKT (keine Rundung im Disabled-Check): papers kostet 50 $ —
// bei 49.999 disabled, bei genau 50 enabled. Die Anzeige rundet zwar
// (Backlog M1), der Kauf-Check nutzt aber volle Floats (render.js:223).
test('Tester: money-Grenze exakt — papers (50 $) bei 49.999 disabled, bei 50 enabled', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {}, onBuyUpgrade() {} });
  const state = initialState();
  const papersButton = root.querySelector('.buy-button[data-id="papers"]');

  state.money = 49.999;
  updateUI(root, state);
  assert.equal(papersButton.disabled, true, 'money=49.999 < 50 -> disabled');

  state.money = 50;
  updateUI(root, state);
  assert.equal(papersButton.disabled, false, 'money=50 >= 50 -> enabled');
  assert.equal(papersButton.textContent, 'Kaufen · 50 $', 'Preis-Text exakt «Kaufen · 50 $»');

  // Nachbarschaft bleibt korrekt: finger (500) und blauerSamt (500) sind bei
  // money=50 weiterhin disabled.
  assert.equal(
    root.querySelector('.buy-button[data-id="finger"]').disabled,
    true,
    'finger (500) bleibt bei money=50 disabled',
  );
  assert.equal(
    root.querySelector('.buy-button[data-id="blauerSamt"]').disabled,
    true,
    'blauerSamt (500) bleibt bei money=50 disabled',
  );
});

// Sorten-Preise im Kurzformat gemäss SPIEL.md («Grosse Zahlen als 1.2K, ...»):
// 5000 -> «5K», 50000 -> «50K», 500000 -> «500K»; 500 bleibt normal.
test('Tester: Sorten-Preise formatiert — «5K $», «50K $», «500K $» im Button-Text', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {}, onBuyUpgrade() {} });
  const state = initialState();
  state.money = 600000; // alle Sorten bezahlbar -> Text + enabled gleichzeitig pruefbar
  updateUI(root, state);

  const erwartet = [
    ['blauerSamt', 'Kaufen · 500 $'], // unter 1000: kein Kurzformat
    ['sonnenschein', 'Kaufen · 5K $'],
    ['mondwasser', 'Kaufen · 50K $'],
    ['drachenhauch', 'Kaufen · 500K $'],
  ];
  for (const [id, text] of erwartet) {
    const button = root.querySelector(`.buy-button[data-id="${id}"]`);
    assert.ok(button, `Sorten-Button für "${id}" existiert`);
    assert.equal(button.textContent, text, `${id}-Preis wird als «${text}» angezeigt`);
    assert.equal(button.disabled, false, `${id} ist bei money=600000 enabled`);
  }
});

// Delegation einzeln (der Stub-Test von 3.3 prueft nur die Reihenfolge im Loop):
// Klick auf Sorten-Button -> onBuyUpgrade('blauerSamt'); Klick auf
// Klick-Upgrade-Button -> onBuyUpgrade('papers').
test('Tester: Delegation — Sorten-Button meldet blauerSamt, Klick-Button meldet papers', () => {
  const root = useFakeDom();
  const upgradeBuys = [];
  buildUI(root, {
    onClick() {},
    onBuy() {},
    onBuyUpgrade: (id) => upgradeBuys.push(id),
  });

  root.querySelector('.buy-button[data-id="blauerSamt"]')._listeners.click[0]();
  assert.deepEqual(upgradeBuys, ['blauerSamt'], 'Sorten-Button meldet genau blauerSamt');

  root.querySelector('.buy-button[data-id="papers"]')._listeners.click[0]();
  assert.deepEqual(
    upgradeBuys,
    ['blauerSamt', 'papers'],
    'Klick-Upgrade-Button meldet genau papers (Reihenfolge der Klicks)',
  );
});

// Kauf-Simulation (Gegencheck zum 3.3-Stub-Test, der papers gekauft hat):
// ownedUpgrades=['finger'] -> finger .owned/disabled/«Besitzt», papers bleibt
// kaufbar. Finger ist ein Klick-Upgrade, darf die Verkaufspreis-Zeile also
// NICHT veraendern (1 $/Blunt).
test('Tester: Kauf-Simulation ownedUpgrades=[finger] — finger owned, papers kaufbar, Verkaufspreis unveraendert', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {}, onBuyUpgrade() {} });
  const state = initialState();
  state.money = 600; // >= 50 (papers kaufbar) und >= 500 (blauerSamt waere es auch)
  state.ownedUpgrades = ['finger'];
  updateUI(root, state);

  const fingerCard = root.querySelector('.upgrade-card[data-id="finger"]');
  assert.ok(
    fingerCard.className.split(/\s+/).includes('owned'),
    'finger-Karte hat die Klasse .owned',
  );
  const fingerButton = root.querySelector('.buy-button[data-id="finger"]');
  assert.equal(fingerButton.disabled, true, 'besessenes finger bleibt disabled');
  assert.equal(fingerButton.textContent, 'Besitzt');

  const papersCard = root.querySelector('.upgrade-card[data-id="papers"]');
  assert.ok(!papersCard.className.split(/\s+/).includes('owned'), 'papers-Karte ohne .owned');
  const papersButton = root.querySelector('.buy-button[data-id="papers"]');
  assert.equal(papersButton.disabled, false, 'papers (50) ist bei money=600 kaufbar');
  assert.equal(papersButton.textContent, 'Kaufen · 50 $');

  // Klick-Upgrade wirkt nicht auf den Verkaufspreis (das waere salePrice-Logik).
  assert.equal(root.querySelector('#stat-sale-price').textContent, '1 $/Blunt');
});

// Stufen-Anker auf JEDEM Produzenten-Header (DER 3.3-Stub-Test prueft nur
// kumpel + maschine): nach updateUI hat jede der 5 Karten Badge + Text.
test('Tester: alle 5 Produzenten-Karten haben gefuellte Stufen-Anker nach updateUI', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {}, onBuyUpgrade() {} });
  const state = initialState(); // alle Bestaende 0
  updateUI(root, state);

  for (const producer of PRODUCERS) {
    const card = root.querySelector(`.producer-card[data-id="${producer.id}"]`);
    assert.ok(card, `Karte für "${producer.id}" existiert`);
    const badges = card.querySelector('.milestone-badges');
    const text = card.querySelector('.milestone-text');
    assert.ok(badges, `Badge-Anker in Karte "${producer.id}" vorhanden`);
    assert.ok(text, `Text-Anker in Karte "${producer.id}" vorhanden`);
    assert.equal(badges.textContent, '', `${producer.id}: bei Bestand 0 kein Badge`);
    assert.equal(
      text.textContent,
      'Nächste ×2 bei 10 Stück: 0/10',
      `${producer.id}: Fortschrittstext bei Bestand 0`,
    );
  }
});

// --- Schritt 4.3: Prestige-UI «Neue Stadt» ------------------------------------
//
// Hinweis zur Prozent-Ableitung: Die Anzeige leitet Y aus config ab —
// reputation × PRESTIGE_BONUS × 100. PRESTIGE_BONUS ist ein Anteil (0.1 =
// +10 % pro Punkt gem. SPIEL.md), ×100 macht daraus den Prozentwert
// (reputation 2 -> 20). Die Tests leiten ihre Erwartungswerte ebenfalls aus
// config ab (keine hartcodierten Prozentzahlen).

test('buildUI: #prestige-Bereich existiert, Titel aus config, Anker + Buttons (Schritt 4.3)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {}, onPrestige() {} });

  const section = root.querySelector('#prestige');
  assert.ok(section, '#prestige-Sektion existiert');
  const heading = section.children.find((c) => c.tagName === 'h2');
  assert.equal(heading.textContent, PRESTIGE_NAME, 'Titel stammt aus config.PRESTIGE_NAME');

  assert.ok(root.querySelector('#prestige-ruf'), '#prestige-ruf-Anker existiert');
  assert.ok(root.querySelector('#prestige-preview'), '#prestige-preview-Anker existiert');

  const button = root.querySelector('#prestige-button');
  assert.ok(button, '#prestige-button existiert');
  // Ruhezustand: Aktions-Text aus PRESTIGE_NAME, bis updateUI lief gesperrt.
  assert.equal(button.textContent, `${PRESTIGE_NAME} gründen`);
  assert.equal(button.disabled, true, 'Vor dem ersten updateUI gesperrt');

  const cancel = root.querySelector('#prestige-cancel');
  assert.ok(cancel, '#prestige-cancel existiert');
  assert.equal(cancel.textContent, 'Abbrechen');
  assert.ok(
    cancel.className.split(/\s+/).includes('hidden'),
    'Abbrechen-Button ist im Ruhezustand versteckt',
  );
});

test('updateUI: Ruf-Anzeige — reputation 0 zeigt «+0 %», reputation 2 «Ruf: 2 · +20 % Einnahmen» (Schritt 4.3)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();

  // Bei reputation 0 bleibt die Zeile sichtbar — «+0 % Einnahmen».
  updateUI(root, state);
  assert.equal(
    root.querySelector('#prestige-ruf').textContent,
    'Ruf: 0 · +0 % Einnahmen',
  );

  // reputation 2: Y = 2 × PRESTIGE_BONUS × 100 = 20 (aus config abgeleitet,
  // formatiert wie in render.js).
  state.reputation = 2;
  updateUI(root, state);
  assert.equal(
    root.querySelector('#prestige-ruf').textContent,
    `Ruf: 2 · +${formatNumber(2 * PRESTIGE_BONUS * 100)} % Einnahmen`,
  );
  assert.equal(
    root.querySelector('#prestige-ruf').textContent,
    'Ruf: 2 · +20 % Einnahmen',
    'Expliziter Erwartungstext (PLAN.md-Beispiel)',
  );
});

test('updateUI: Prestige-Button — lifetimeMoney 999999 disabled + Hinweistext, 1M enabled + Vorschau «+1 Ruf» (Schritt 4.3)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  const button = root.querySelector('#prestige-button');

  // Knapp unter der Schwelle (PRESTIGE_DIVISOR = 1M): deaktiviert, statt
  // Vorschau der dezente Hinweistext. Bei reputation 0 leitet
  // naechsteRufSchwelle (render.js, Schritt 4.6) (0+1)^2 * PRESTIGE_DIVISOR
  // ab -> Erwartung bleibt 1M wie vor dem Fix, nur «nächsten» statt
  // «ersten» Rufpunkt.
  state.lifetimeMoney = PRESTIGE_DIVISOR - 1;
  updateUI(root, state);
  assert.equal(button.disabled, true, 'lifetimeMoney 999999 < 1M -> disabled');
  assert.equal(
    root.querySelector('#prestige-preview').textContent,
    `Verdiene insgesamt ${formatNumber(PRESTIGE_DIVISOR)} $ Einnahmen für den nächsten Rufpunkt`,
  );

  // Stub-Sicherheit: feuert der Listener trotz disabled (der Stub kennt kein
  // natives disabled-Verhalten), darf kein Bestaetigungsmodus starten.
  button._listeners.click[0]();
  assert.equal(
    button.textContent,
    `${PRESTIGE_NAME} gründen`,
    'Disabled-Button wechselt nicht in den Bestaetigungsmodus',
  );

  // Genau an der Schwelle: Gewinn 1 -> aktiv + Vorschau-Text.
  state.lifetimeMoney = PRESTIGE_DIVISOR;
  updateUI(root, state);
  assert.equal(button.disabled, false, 'lifetimeMoney 1M -> enabled');
  assert.equal(root.querySelector('#prestige-preview').textContent, 'Beim Neustart: +1 Ruf');
});

test('updateUI: Hinweistext nach Prestige — rep 2, lifetimeMoney 4M (Gain 0) zeigt Schwellwert «9M» + «nächsten» (Schritt 4.6)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();

  // Szenario direkt nach einem Prestige: lifetimeMoney ist schon ueber 1M
  // (hier 4M), Reputation = Gesamt-Ruf -> Gain 0. Der Hinweis darf NICHT
  // starr 1M zeigen (widersprüchlich), sondern den tatsächlichen nächsten
  // Schwellwert: (2+1)^2 * PRESTIGE_DIVISOR = 9M (Herleitung in
  // render.js naechsteRufSchwelle).
  state.reputation = 2;
  state.lifetimeMoney = 4 * PRESTIGE_DIVISOR;
  updateUI(root, state);

  const button = root.querySelector('#prestige-button');
  assert.equal(button.disabled, true, 'Gain 0 -> Button disabled');

  const hinweis = root.querySelector('#prestige-preview').textContent;
  assert.ok(hinweis.includes('9M'), `Hinweis enthält Schwellwert «9M» (ist: «${hinweis}»)`);
  assert.ok(hinweis.includes('nächsten'), `Hinweis formuliert «nächsten» (ist: «${hinweis}»)`);
  assert.ok(
    !hinweis.includes(formatNumber(PRESTIGE_DIVISOR)),
    `Hinweis enthält nicht das alte starre 1M (ist: «${hinweis}»)`
  );
});

test('updateUI: zweistufige Bestaetigung — 1. Klick nur Bestaetigungsmodus (ueberlebt updateUI), 2. Klick onPrestige genau einmal (Schritt 4.3)', () => {
  const root = useFakeDom();
  let prestigeCalls = 0;
  buildUI(root, {
    onClick() {},
    onBuy() {},
    onPrestige: () => {
      prestigeCalls += 1;
    },
  });
  const state = initialState();
  state.lifetimeMoney = PRESTIGE_DIVISOR; // Gewinn 1 -> Button aktiv
  updateUI(root, state);

  const button = root.querySelector('#prestige-button');
  const cancel = root.querySelector('#prestige-cancel');

  // Erster Klick: nur Bestaetigungsmodus — kein Prestige.
  button._listeners.click[0]();
  assert.equal(prestigeCalls, 0, 'Erster Klick darf onPrestige NICHT aufrufen');
  assert.equal(button.textContent, 'Wirklich zurücksetzen?', 'Bestaetigungs-Text sichtbar');
  assert.ok(
    !cancel.className.split(/\s+/).includes('hidden'),
    'Abbrechen-Button ist im Bestaetigungsmodus sichtbar',
  );

  // Der Modus muss updateUI-Aufrufe UEBERLEBEN (der Tick rendert alle 250 ms):
  // ein Tick setzt den Bestaetigungsmodus nicht zurueck.
  updateUI(root, state);
  updateUI(root, state);
  assert.equal(
    button.textContent,
    'Wirklich zurücksetzen?',
    'updateUI setzt den Bestaetigungsmodus nicht zurueck',
  );
  assert.ok(
    !cancel.className.split(/\s+/).includes('hidden'),
    'Abbrechen bleibt nach updateUI sichtbar',
  );

  // Zweiter Klick = Bestaetigen: onPrestige genau EINMAL, zurueck in Ruhezustand.
  button._listeners.click[0]();
  assert.equal(prestigeCalls, 1, 'Bestaetigen ruft onPrestige genau einmal auf');
  assert.equal(button.textContent, `${PRESTIGE_NAME} gründen`, 'Zurueck im Ruhezustand');
  assert.ok(
    cancel.className.split(/\s+/).includes('hidden'),
    'Abbrechen nach Bestaetigen wieder versteckt',
  );
});

test('updateUI: Abbrechen faellt in den Ruhezustand zurueck, onPrestige wird nie aufgerufen (Schritt 4.3)', () => {
  const root = useFakeDom();
  let prestigeCalls = 0;
  buildUI(root, {
    onClick() {},
    onBuy() {},
    onPrestige: () => {
      prestigeCalls += 1;
    },
  });
  const state = initialState();
  state.lifetimeMoney = PRESTIGE_DIVISOR;
  updateUI(root, state);

  const button = root.querySelector('#prestige-button');
  const cancel = root.querySelector('#prestige-cancel');

  button._listeners.click[0](); // in den Bestaetigungsmodus
  cancel._listeners.click[0](); // ABBRECHEN

  assert.equal(prestigeCalls, 0, 'Abbrechen darf onPrestige NIE aufrufen');
  assert.equal(button.textContent, `${PRESTIGE_NAME} gründen`, 'Zurueck im Ruhezustand');
  assert.ok(cancel.className.split(/\s+/).includes('hidden'), 'Abbrechen wieder versteckt');

  // Ein weiterer Klick waere wieder nur der erste Klick (Ruhezone) — kein
  // Prestige, weil Bestaetigung inzwischen verworfen wurde.
  button._listeners.click[0]();
  assert.equal(prestigeCalls, 0, 'Auch danach bleibt die Aktion unbestaetigt');
  assert.equal(button.textContent, 'Wirklich zurücksetzen?');
});

test('updateUI: Rueckfall in den Ruhezustand, wenn Prestige im Bestaetigungsmodus nicht mehr moeglich ist (Schritt 4.3)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  state.lifetimeMoney = PRESTIGE_DIVISOR;
  updateUI(root, state);

  const button = root.querySelector('#prestige-button');
  button._listeners.click[0](); // in den Bestaetigungsmodus
  assert.equal(button.textContent, 'Wirklich zurücksetzen?');

  // Prestige wird plötzlich nicht mehr möglich (Gesamt-Ruf 1, besessener Ruf
  // 1 -> Gewinn 0, z. B. direkt nach einem Prestige): updateUI erzwingt
  // Ruhezustand + disabled — der Einzige automatische Rueckfall.
  state.reputation = 1;
  updateUI(root, state);
  assert.equal(
    button.textContent,
    `${PRESTIGE_NAME} gründen`,
    'Rueckfall in den Ruhezustand, wenn canPrestige false',
  );
  assert.equal(button.disabled, true, 'Button disabled bei Gewinn < 1');
  const cancel = root.querySelector('#prestige-cancel');
  assert.ok(cancel.className.split(/\s+/).includes('hidden'), 'Abbrechen wieder versteckt');
});

test('updateUI: Verkaufspreis-Zeile zeigt den effektiven Preis — reputation 3 «1.3 $/Blunt» + Hinweis, reputation 0 «1 $/Blunt» ohne Hinweis (Schritt 4.3)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState(); // keine Sorten: salePrice = 1

  // reputation 0: unveraendert «1 $/Blunt», Hinweis versteckt.
  updateUI(root, state);
  assert.equal(root.querySelector('#stat-sale-price').textContent, '1 $/Blunt');
  const hint = root.querySelector('#stat-sale-hint');
  assert.ok(hint, '#stat-sale-hint-Anker existiert');
  assert.ok(
    hint.className.split(/\s+/).includes('hidden'),
    'Hinweis bei reputation 0 versteckt',
  );

  // reputation 3, keine Sorten: effektiver Preis = 1 × (1 + 0.1×3) = 1.3 —
  // formatiert mit formatNumber (Testwert hier direkt abgeleitet).
  state.reputation = 3;
  updateUI(root, state);
  assert.equal(
    root.querySelector('#stat-sale-price').textContent,
    `${formatNumber(1 * (1 + PRESTIGE_BONUS * 3))} $/Blunt`,
  );
  assert.equal(
    root.querySelector('#stat-sale-price').textContent,
    '1.3 $/Blunt',
    'formatNumber(1.3) = «1.3»',
  );
  assert.equal(
    hint.textContent,
    `inkl. +${formatNumber(3 * PRESTIGE_BONUS * 100)} % Ruf`,
    'Kurzer Hinweis auf den Ruf-Bonus (gleiche Formatierung wie in render.js)',
  );
  assert.ok(!hint.className.split(/\s+/).includes('hidden'), 'Hinweis bei reputation > 0 sichtbar');
});

test('buildUI: Klick auf Prestige-Buttons ohne onPrestige-Handler wirft nicht (Verdrahtung erst in 4.4) (Schritt 4.3)', () => {
  // Bisheriger main.js-Stand: handlers haben nur onClick/onBuy — der optionale
  // Handler darf fehlen, ohne dass ein Klick crashen darf (wie onBuyUpgrade).
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  state.lifetimeMoney = PRESTIGE_DIVISOR;
  updateUI(root, state);

  const button = root.querySelector('#prestige-button');
  const cancel = root.querySelector('#prestige-cancel');
  assert.doesNotThrow(() => button._listeners.click[0](), 'Erster Klick (Bestaetigungsmodus)');
  assert.doesNotThrow(() => cancel._listeners.click[0](), 'Abbrechen-Klick');
  assert.doesNotThrow(() => button._listeners.click[0](), 'Erster Klick erneut');
  assert.doesNotThrow(() => button._listeners.click[0](), 'Bestaetigen ohne Handler');
  assert.equal(button.textContent, `${PRESTIGE_NAME} gründen`, 'Zurueck im Ruhezustand');
});

// --- Tester-Ergaenzungen (Verifikation Schritt 4.3) ----------------------------

// Gewinn-Vorschau im grossen Zahlenbereich: lifetimeMoney 25M bei
// PRESTIGE_DIVISOR 1M -> Gesamt-Ruf floor(sqrt(25)) = 5 (Formel aus
// src/logic, hier nur als Erwartungswert). Gain 5 und 3 liegen unter 1000 —
// formatNumber liefert also normale Schreibweise («+5 Ruf» / «+3 Ruf»).
test('Tester: Gewinn-Vorschau gross — 25M bei rep 0 «+5 Ruf», bei rep 2 «+3 Ruf»', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  state.lifetimeMoney = 25 * PRESTIGE_DIVISOR; // 25M -> Gesamt-Ruf 5

  updateUI(root, state);
  const button = root.querySelector('#prestige-button');
  assert.equal(button.disabled, false, 'Gewinn 5 >= 1 -> Button aktiv');
  assert.equal(
    root.querySelector('#prestige-preview').textContent,
    'Beim Neustart: +5 Ruf',
    'Vorschau bei rep 0 (Gain 5)',
  );

  // Besessener Ruf 2 -> Gewinn = 5 - 2 = 3; die Vorschau folgt dem Delta.
  state.reputation = 2;
  updateUI(root, state);
  assert.equal(
    root.querySelector('#prestige-preview').textContent,
    'Beim Neustart: +3 Ruf',
    'Vorschau bei rep 2 (Gain 3)',
  );
  assert.equal(button.disabled, false, 'Gewinn 3 >= 1 -> bleibt aktiv');
});

// Hinweis-Span in der Verkaufspreis-Zeile: bei rep 0 versteckt UND leer
// (Klassen-Toggle plus Text-Zuruecksetzen), bei rep 1 «inkl. +10 % Ruf»
// sichtbar — Prozentwert aus PRESTIGE_BONUS abgeleitet (1 x 0.1 x 100,
// formatiert wie in render.js).
test('Tester: #stat-sale-hint — rep 0 versteckt/leer, rep 1 «inkl. +10 % Ruf» sichtbar', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  const hint = root.querySelector('#stat-sale-hint');
  assert.ok(hint, '#stat-sale-hint-Anker existiert');

  // rep 0: Hinweistext geleert und via .hidden ausgeblendet.
  updateUI(root, state);
  assert.ok(hint.className.split(/\s+/).includes('hidden'), 'rep 0: .hidden gesetzt');
  assert.equal(hint.textContent, '', 'rep 0: Text geleert');

  // rep 1: sichtbar, Text aus config abgeleitet.
  state.reputation = 1;
  updateUI(root, state);
  assert.ok(!hint.className.split(/\s+/).includes('hidden'), 'rep 1: .hidden entfernt');
  assert.equal(hint.textContent, `inkl. +${formatNumber(1 * PRESTIGE_BONUS * 100)} % Ruf`);
  assert.equal(hint.textContent, 'inkl. +10 % Ruf', 'Expliziter Erwartungstext');
});

// Punkt 4a der Verifikation: buildUI setzt den Bestaetigungsmodus bei JEDEM
// Aufruf auf RUHEZONE (Modul-Variable, render.js:248). Mehrere Aufbauten in
// Folge duerfen sich nicht gegenseitig verwirren: ein im Altaufbau geoeffneter
// Bestaetigungsmodus darf im neuen Aufbau NICHT als bereits bestaetigt
// durchgehen (der erste Klick muesste sonst sofort prestigen).
test('Tester: Mehrfach-buildUI-Isolation — neuer Aufbau startet in RUHEZONE (Punkt 4a)', () => {
  const root = useFakeDom();
  let prestigeCalls = 0;
  const handlers = {
    onClick() {},
    onBuy() {},
    onPrestige: () => {
      prestigeCalls += 1;
    },
  };
  const state = initialState();
  state.lifetimeMoney = PRESTIGE_DIVISOR; // Gewinn 1 -> Button aktiv

  // Erster Aufbau: Vorschau aktiv, Bestaetigung OEFFEN.
  buildUI(root, handlers);
  updateUI(root, state);
  const button1 = root.querySelector('#prestige-button');
  button1._listeners.click[0]();
  assert.equal(button1.textContent, 'Wirklich zurücksetzen?', 'Modus im Altaufbau offen');

  // Zweiter Aufbau auf demselben Root: MUSS in RUHEZONE starten.
  buildUI(root, handlers);
  const button2 = root.querySelector('#prestige-button');
  assert.notEqual(button1, button2, 'zweiter Aufbau erzeugt neue Nodes');
  assert.equal(button2.textContent, `${PRESTIGE_NAME} gründen`, 'Neuer Aufbau startet in RUHEZONE');

  updateUI(root, state);
  assert.equal(button2.disabled, false, 'Nach updateUI wieder aktiv (Gewinn 1)');

  // Erster Klick im neuen Aufbau: nur Bestaetigungsmodus — ein evtl.
  // ueberlebender Modus aus dem Altaufbau darf ihn nicht ueberspringen.
  button2._listeners.click[0]();
  assert.equal(prestigeCalls, 0, 'Erster Klick nach Neuaufbau ruft onPrestige NICHT auf');
  assert.equal(button2.textContent, 'Wirklich zurücksetzen?');

  // Zweiter Klick = Bestaetigen: genau EINMAL, zurueck in RUHEZONE.
  button2._listeners.click[0]();
  assert.equal(prestigeCalls, 1, 'Bestaetigen nach Neuaufbau: onPrestige genau einmal');
  assert.equal(button2.textContent, `${PRESTIGE_NAME} gründen`);
});

// Effektiver Preis aus BEIDEN Multiplikatoren kombiniert: 1 Sorte (salePrice
// x2) UND reputation 2 (prestigeMultiplier x1.2) -> 2.4 $/Blunt. Erwartung
// aus src/logic-Werten abgeleitet (formatNumber-Toleranz) plus expliziter Wert.
test('Tester: Verkaufspreis mit Sorte UND Prestige — rep 2 (x1.2) + 1 Sorte (x2) -> 2.4 $/Blunt', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  state.reputation = 2;
  state.ownedUpgrades = ['blauerSamt']; // 1 Sorte -> salePrice x2

  updateUI(root, state);
  const erwartet = formatNumber(SELL_PRICE_BASE * 2 * (1 + PRESTIGE_BONUS * 2));
  assert.equal(
    root.querySelector('#stat-sale-price').textContent,
    `${erwartet} $/Blunt`,
    'Erwartung aus src/logic-Werten abgeleitet (formatNumber)',
  );
  assert.equal(
    root.querySelector('#stat-sale-price').textContent,
    '2.4 $/Blunt',
    'Expliziter Wert: 1 $ x 2 (Sorte) x 1.2 (Ruf 2)',
  );
});

// --- Schritt 5.3: Toast-System + Erfolge-UI + Offline-Toast ---------------------
//
// Timer-Steuerung: render.js bietet den dokumentierten Test-Hook
// konfiguriereToastTimer() — die Auto-Verschwinden-Timer (~4 s) laufen gegen
// injizierbare setTimeout/clearTimeout-Funktionen. Die Tests steuern die
// «Zeit» selbst: node --test wartet KEINE 4 s pro Toast-Test und haengt nicht
// an echten Timern.

// Fake-Timer: verwaltet offene Timer (Einfuege-Reihenfolge = Toast-Reihenfolge,
// aeltester zuerst) und laesst sie auf Kommando ausloesen.
function installiereFakeToastTimer() {
  const aktiv = new Map();
  const fake = {
    setTimeout(fn) {
      const id = { fn };
      aktiv.set(id, fn);
      return id;
    },
    clearTimeout(id) {
      aktiv.delete(id);
    },
    // Laesst den AELTESTen offenen Timer aus (Einfuege-Reihenfolge der Map).
    ausloesenAeltesten() {
      const aeltester = aktiv.keys().next();
      if (aeltester.done) return false;
      const fn = aktiv.get(aeltester.value);
      aktiv.delete(aeltester.value);
      fn();
      return true;
    },
    // Laesst ALLE offenen Timer aus.
    ausloesenAlle() {
      for (const [id, fn] of [...aktiv]) {
        aktiv.delete(id);
        fn();
      }
    },
    ausstehend() {
      return aktiv.size;
    },
  };
  konfiguriereToastTimer(fake);
  return fake;
}

// Fuehrt fn mit installierten Fake-Timern aus und stellt danach den globalen
// Standard wieder her (Modul-State von render.js ueberlebt Tests — keine
// Leak in spatere Toast-Tests).
function mitFakeToastTimern(fn) {
  const fake = installiereFakeToastTimer();
  try {
    fn(fake);
  } finally {
    konfiguriereToastTimer({}); // zurueck auf globalThis.setTimeout/clearTimeout
  }
}

// Aktuell sichtbare Toast-Texte in DOM-Reihenfolge (= Queue-Reihenfolge =
// neuester zuerst).
function toastTexte(root) {
  const container = root.querySelector('#toast-container');
  assert.ok(container, '#toast-container existiert');
  return container.children.map((child) => child.textContent);
}

test('Schritt 5.3: Toast erscheint bei Freischaltung — newest-first, Mehrfachstapel, Auto-Verschwinden mit kontrollierbarer Zeit', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  assert.deepEqual(toastTexte(root), [], 'frischer Aufbau: leerer Toast-Container');

  mitFakeToastTimern((fake) => {
    // Echter Freischalt-Pfad (Logic 5.1/5.2 + Glue 5.3): Klick ->
    // checkAchievements -> erfolgToastText -> zeigeToast.
    const state = initialState();
    click(state); // 1 Blunt gedreht -> «erste-zug»
    const neu = checkAchievements(state);
    assert.deepEqual(neu, [ACHIEVEMENTS[0].id], 'Vorbedingung: genau ein neuer Erfolg');
    for (const id of neu) {
      zeigeToast(erfolgToastText(id));
    }
    assert.deepEqual(
      toastTexte(root),
      [`Erfolg freigeschaltet: ${ACHIEVEMENTS[0].name}`],
      'Toast mit Config-Namen sichtbar',
    );
    assert.equal(fake.ausstehend(), 1, 'ein Auto-Verschwinden-Timer pro Toast');

    // Newest-first + Mehrfachstapel: zwei weitere Toasts oben drauf — der
    // NEUESTE steht vorne, die älteren bleiben gestapelt sichtbar.
    zeigeToast(`Während du weg warst: +${formatNumber(5000)} $`);
    zeigeToast(erfolgToastText(ACHIEVEMENTS[1].id));
    assert.deepEqual(
      toastTexte(root),
      [
        erfolgToastText(ACHIEVEMENTS[1].id),
        `Während du weg warst: +${formatNumber(5000)} $`,
        erfolgToastText(ACHIEVEMENTS[0].id),
      ],
      'neuester zuerst; ältere Toasts bleiben gestapelt',
    );
    assert.equal(fake.ausstehend(), 3, 'drei offene Timer');

    // Auto-Verschwinden PRO Toast (Zeit wird von uns vorgeschrieben): der
    // aelteste Toast verschwindet, die neueren bleiben.
    assert.equal(fake.ausloesenAeltesten(), true);
    assert.deepEqual(
      toastTexte(root),
      [
        erfolgToastText(ACHIEVEMENTS[1].id),
        `Während du weg warst: +${formatNumber(5000)} $`,
      ],
      'nur der älteste Toast ist nach seinem Timer weg',
    );

    // Rest ausloesen -> Stapel leer.
    fake.ausloesenAlle();
    assert.deepEqual(toastTexte(root), [], 'nach Ablauf sind alle Toasts verschwunden');
    assert.equal(fake.ausstehend(), 0);
  });
});

test('Schritt 5.3: Erfolge-Panel — «Erfolge 0/10» initial, genau eine Zeile pro Config-Eintrag, Name/desc aus config', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();

  updateUI(root, state);
  assert.equal(
    root.querySelector('#achievements-title').textContent,
    `Erfolge 0/${ACHIEVEMENTS.length}`,
    'Überschrift leitet X aus State und Y aus config.ACHIEVEMENTS.length ab',
  );
  assert.equal(
    root.querySelector('#achievements-title').textContent,
    'Erfolge 0/10',
    'Expliziter Erwartungstext (10 Einträge in der aktuellen Config)',
  );

  const liste = root.querySelector('#achievements-list');
  assert.ok(liste, '#achievements-list existiert');
  assert.equal(
    liste.children.length,
    ACHIEVEMENTS.length,
    'genau eine Zeile pro Config-Eintrag (nicht hardcodiert)',
  );
  for (const achievement of ACHIEVEMENTS) {
    const eintrag = root.querySelector(`.achievement[data-id="${achievement.id}"]`);
    assert.ok(eintrag, `Zeile für "${achievement.id}" existiert`);
    assert.equal(
      eintrag.querySelector('.achievement-name').textContent,
      achievement.name,
      `Name von "${achievement.id}" stammt aus der Config`,
    );
    assert.equal(
      eintrag.querySelector('.achievement-desc').textContent,
      achievement.desc,
      `Beschreibung von "${achievement.id}" stammt aus der Config`,
    );
    assert.ok(
      eintrag.className.split(/\s+/).includes('locked'),
      `initial gesperrt (.locked) — "${achievement.id}"`,
    );
    assert.equal(eintrag.querySelector('.achievement-check').textContent, '', 'gesperrt: kein ✓');
  }
});

test('Schritt 5.3: Erfolge-Panel — ein freigeschaltet -> «Erfolge 1/10» + ✓ sichtbar, übrige bleiben .locked', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();

  // Echter Pfad: 1 Klick -> checkAchievements schaltet «erste-zug» frei.
  click(state);
  checkAchievements(state);
  updateUI(root, state);

  assert.equal(
    root.querySelector('#achievements-title').textContent,
    `Erfolge 1/${ACHIEVEMENTS.length}`,
    'X = unlockedAchievements.length (State)',
  );
  assert.equal(root.querySelector('#achievements-title').textContent, 'Erfolge 1/10');

  const freigeschaltet = root.querySelector(`.achievement[data-id="${ACHIEVEMENTS[0].id}"]`);
  assert.ok(
    freigeschaltet.className.split(/\s+/).includes('unlocked'),
    'freigeschaltete Zeile hat .unlocked',
  );
  assert.equal(freigeschaltet.querySelector('.achievement-check').textContent, '✓', '✓ sichtbar');

  // Visuell unterscheidbar: alle übrigen bleiben .locked ohne ✓.
  for (const achievement of ACHIEVEMENTS.slice(1)) {
    const eintrag = root.querySelector(`.achievement[data-id="${achievement.id}"]`);
    assert.ok(
      eintrag.className.split(/\s+/).includes('locked'),
      `${achievement.id}: bleibt .locked`,
    );
    assert.equal(eintrag.querySelector('.achievement-check').textContent, '');
  }
});

test('Schritt 5.3: Offline-Toast — lifetimeMoney-Differenz als formatierter Text; Differenz 0 -> KEIN Toast', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });

  mitFakeToastTimern(() => {
    // Echter Pfad wie main.js (Browser-Zweig): lifetimeMoney VOR und NACH
    // applyOffline vergleichen; 1 Kumpel (0.1/s) x 60 s = 6 $ Erloes.
    const state = initialState();
    const verdientVor = state.lifetimeMoney; // 0
    state.producerCounts.kumpel = 1;
    applyOffline(state, 60);
    const text = offlineToastText(verdientVor, state.lifetimeMoney);
    assert.notEqual(text, null, 'Differenz > 0 -> Toast-Text');
    zeigeToast(text); // main.js: Text !== null -> zeigeToast
    assert.deepEqual(
      toastTexte(root),
      [`Während du weg warst: +${formatNumber(state.lifetimeMoney - verdientVor)} $`],
      'Betrag via formatNumber im Toast-Text',
    );
    assert.deepEqual(
      toastTexte(root),
      ['Während du weg warst: +6 $'],
      'Expliziter Erwartungstext (6 Blunts zu 1 $)',
    );

    // Differenz 0 -> KEIN Toast: offlineToastText liefert null und main.js
    // zeigt in dem Fall nichts (pfadgetreu gespiegelt).
    buildUI(root, { onClick() {}, onBuy() {} }); // frischer Stapel (Isolation)
    const stateOhneErloes = initialState();
    const textOhneErloes = offlineToastText(stateOhneErloes.lifetimeMoney, stateOhneErloes.lifetimeMoney);
    assert.equal(textOhneErloes, null, 'Differenz 0 -> null');
    if (textOhneErloes !== null) {
      zeigeToast(textOhneErloes); // darf bei Differenz 0 nicht eintreten
    }
    assert.deepEqual(toastTexte(root), [], 'kein Toast bei Differenz 0');
  });
});

test('Schritt 5.3: buildUI-Isolation — Toast-Zustand ueberlebt keinen Neubau (Queue verworfen + Timer geloescht)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });

  mitFakeToastTimern((fake) => {
    zeigeToast('alter Toast');
    assert.deepEqual(toastTexte(root), ['alter Toast']);
    assert.equal(fake.ausstehend(), 1, 'Timer für den Toast offen');

    // Neubau auf demselben Root (Muster wie die Prestige-Isolation aus 4.3):
    // Queue zurueckgesetzt UND offene Timer geloescht.
    buildUI(root, { onClick() {}, onBuy() {} });
    assert.deepEqual(toastTexte(root), [], 'neuer Aufbau: leerer Toast-Container');
    assert.equal(fake.ausstehend(), 0, 'offene Timer beim Neubau geloescht');

    // Der neue Aufbau funktioniert normal weiter.
    zeigeToast('neuer Toast');
    assert.deepEqual(toastTexte(root), ['neuer Toast']);
  });
});

// --- Tester-Ergaenzungen (Verifikation Schritt 5.3) ----------------------------

// Tick-Isolation: updateUI rendert den Toast-Container NIE (sein Code spricht
// nur Stats/Produzenten/Upgrades/Prestige/Erfolge an) — offene Toasts muessen
// einen Tick (250 ms) ueberleben und die Auto-Verschwinden-Timer laufen weiter.
test('Tester: updateUI laesst offenen Toast-Stapel unangetastet (Tick rendert Toasts nie)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();

  mitFakeToastTimern((fake) => {
    zeigeToast('alter Toast');
    zeigeToast('neuer Toast');
    assert.deepEqual(toastTexte(root), ['neuer Toast', 'alter Toast']);

    // Mehrere Ticks (updateUI): der Stapel darf nicht weggerendert werden.
    for (let i = 0; i < 3; i += 1) updateUI(root, state);
    assert.deepEqual(
      toastTexte(root),
      ['neuer Toast', 'alter Toast'],
      'updateUI rendert den Toast-Container nicht — beide Toasts ueberleben den Tick',
    );
    assert.equal(fake.ausstehend(), 2, 'beide Auto-Verschwinden-Timer laufen weiter');

    // Auto-Verschwinden funktioniert parallel zu Ticks weiter.
    assert.equal(fake.ausloesenAeltesten(), true);
    assert.deepEqual(toastTexte(root), ['neuer Toast'], 'nur der Aelteste ist nach seinem Timer weg');
  });
});

// Panel-Zwischenzustand 3/10: eine Zeile pro Config-Eintrag in
// CONFIG-Reihenfolge (nicht nur «alle ids existieren»), gemischte
// .unlocked/.locked-Klassen, und der defensive 0-Fall bei fehlendem
// State-Feld (render.js liest state.unlockedAchievements?.length ?? 0).
test('Tester: Erfolge-Panel 3/10 gemischt — Zeilen in Config-Reihenfolge, defensive 0 bei fehlendem Feld', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  state.unlockedAchievements = ACHIEVEMENTS.slice(0, 3).map((a) => a.id);

  updateUI(root, state);
  assert.equal(
    root.querySelector('#achievements-title').textContent,
    'Erfolge 3/10',
    'X = unlockedAchievements.length, Y = ACHIEVEMENTS.length',
  );

  const liste = root.querySelector('#achievements-list');
  assert.deepEqual(
    liste.children.map((child) => child.dataset.id),
    ACHIEVEMENTS.map((a) => a.id),
    'Zeilen in genau der Config-Reihenfolge',
  );
  for (const [index, eintrag] of liste.children.entries()) {
    const freigeschaltet = index < 3;
    assert.ok(
      eintrag.className.split(/\s+/).includes(freigeschaltet ? 'unlocked' : 'locked'),
      `Zeile ${index} (${ACHIEVEMENTS[index].id}): ${freigeschaltet ? '.unlocked' : '.locked'}`,
    );
    assert.equal(
      eintrag.querySelector('.achievement-check').textContent,
      freigeschaltet ? '✓' : '',
      `Zeile ${index}: ✓-Zustand`,
    );
  }

  // Defensive: fehlt unlockedAchievements (manipulierter State), zeigt die
  // Ueberschrift 0/10 und alles bleibt .locked — kein Crash.
  delete state.unlockedAchievements;
  updateUI(root, state);
  assert.equal(root.querySelector('#achievements-title').textContent, 'Erfolge 0/10');
  assert.ok(
    liste.children.every((eintrag) => eintrag.className.split(/\s+/).includes('locked')),
    'fehlendes Feld -> alle Zeilen .locked',
  );
});

// Text-Funktionen am Rand: erfolgToastText faellt fuer unbekannte ids auf die
// id zurueck (kein Crash, kein «undefined»); offlineToastText liefert bei
// NEGATIVER Differenz null wie bei 0 (kein «-X $»-Toast).
test('Tester: erfolgToastText-Fallback fuer unbekannte ids; offlineToastText negativ -> null', () => {
  assert.equal(
    erfolgToastText(ACHIEVEMENTS[0].id),
    `Erfolg freigeschaltet: ${ACHIEVEMENTS[0].name}`,
    'bekannte id -> Config-Name',
  );
  assert.doesNotThrow(() => erfolgToastText('gibt-es-nicht'), 'unbekannte id crasht nicht');
  assert.equal(
    erfolgToastText('gibt-es-nicht'),
    'Erfolg freigeschaltet: gibt-es-nicht',
    'unbekannte id -> Fallback auf die id selbst',
  );
  assert.equal(offlineToastText(100, 50), null, 'Differenz negativ -> null (kein Toast)');
  assert.equal(offlineToastText(0, 0), null, 'Differenz 0 -> null');
});

// --- Schritt 5.4: Animationen (Klassen-Toggles) + Stat-Pop -------------------------
//
// Die Animationen selbst sind CSS (styles.css: klick-puls / stat-pop /
// toast-slide-in, nur transform/opacity, prefers-reduced-motion schaltet ab)
// — hier geprueft wird der JS-Anteil: render.js setzt die Klassen
// (.pulsed am Klick-Button, .pop an Stat-Werten nur bei echter Aenderung,
// .toast-enter nur beim frischen Toast) und haelt die Handler-Vertraege.
// Der Stub kann Animation-Restarts (Remove/Add-Reflow-Trick) nicht messen —
// geprueft wird die Klassensetzung.

// Klick-Puls: Klasse nach Klick gesetzt, onClick-Vertrag unveraendert
// (genau ein Aufruf pro Klick), Grundklasse bleibt erhalten.
test('Schritt 5.4: Klick-Puls — Klick auf #click-area setzt .pulsed, onClick-Vertrag unveraendert', () => {
  const root = useFakeDom();
  const clicks = [];
  buildUI(root, { onClick: () => clicks.push(1), onBuy() {} });
  const clickArea = root.querySelector('#click-area');

  clickArea._listeners.click[0]();
  assert.ok(
    clickArea.className.split(/\s+/).includes('pulsed'),
    '.pulsed nach Klick gesetzt (CSS: .click-area.pulsed -> klick-puls)',
  );
  assert.deepEqual(clicks, [1], 'onClick-Vertrag: genau ein Aufruf pro Klick');
  assert.ok(
    clickArea.className.split(/\s+/).includes('click-area'),
    'Grundklasse bleibt erhalten (.click-area-Selektor matcht weiter)',
  );

  // Folge-Klicks: der Remove/Add-Reflow-Trick startet die Animation neu —
  // die Klasse bleibt gesetzt, der Vertrag gilt weiterhin pro Klick.
  clickArea._listeners.click[0]();
  clickArea._listeners.click[0]();
  assert.ok(clickArea.className.split(/\s+/).includes('pulsed'), '.pulsed bleibt nach Folge-Klicks');
  assert.equal(clicks.length, 3, 'drei Klicks -> genau drei onClick-Aufrufe');
});

// Stat-Pop NUR bei echter Aenderung: gleicher Wert ueber mehrere updateUI
// -> KEINE Klasse; Aenderung -> Klasse (und nur am geaenderten Wert). Die
// Stat-Texte bleiben dabei unveraendert richtig (die bestehenden Text-Tests
// duerfen nicht durch die Pop-Klasse brechen).
test('Schritt 5.4: Stat-Pop nur bei echter Aenderung — gleicher Wert ueber mehrere updateUI: keine .pop-Klasse', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  const geld = root.querySelector('#stat-money');
  const blunts = root.querySelector('#stat-blunts');
  const rate = root.querySelector('#stat-rate');

  const hatPop = (knoten) => knoten.className.split(/\s+/).includes('pop');

  // Erster Aufruf nach buildUI: nur Aufnahme in die Merkliste, kein Pop.
  updateUI(root, state);
  assert.ok(!hatPop(geld) && !hatPop(blunts) && !hatPop(rate), 'erster Aufruf: kein Pop');

  // Gleicher Wert ueber mehrere updateUI (Tick-Szenario): KEINE Pop-Klasse.
  updateUI(root, state);
  updateUI(root, state);
  assert.ok(!hatPop(geld), 'gleicher Wert: kein Pop bei Geld');
  assert.ok(!hatPop(blunts), 'gleicher Wert: kein Pop bei Blunts');
  assert.ok(!hatPop(rate), 'gleicher Wert: kein Pop bei Rate');

  // Echte Aenderung: NUR der geaenderte Wert pulst; Texte bleiben korrekt.
  state.money = 5;
  updateUI(root, state);
  assert.ok(hatPop(geld), 'Geld-Aenderung 0 -> 5: .pop gesetzt');
  assert.ok(
    geld.className.split(/\s+/).includes('stat-value'),
    'Grundklasse .stat-value bleibt erhalten',
  );
  assert.equal(geld.textContent, '5 $', 'Pop-Klasse laesst den Stat-Text unveraendert');
  assert.ok(!hatPop(blunts), 'unveraenderter Wert: kein Pop bei Blunts');
  assert.ok(!hatPop(rate), 'unveraenderter Wert: kein Pop bei Rate');

  // Erneute echte Aenderung (neuer Wert): Klasse (wieder) gesetzt, Text korrekt.
  state.money = 7;
  updateUI(root, state);
  assert.ok(hatPop(geld), 'zweite Geld-Aenderung 5 -> 7: .pop (Reflow-Restart im Browser)');
  assert.equal(geld.textContent, '7 $');

  // Blunts-Aenderung pulst ebenfalls — und rate bleibt bei 0 Produzenten
  // konstant («0 Blunts/s»), also ohne Pop.
  state.bluntsTotal = 10;
  updateUI(root, state);
  assert.ok(hatPop(blunts), 'bluntsTotal-Aenderung: .pop bei Blunts');
  assert.equal(blunts.textContent, '10');
  assert.ok(!hatPop(rate), 'rate unveraendert (keine Produzenten): kein Pop');
});

// buildUI-Isolation der gemerkten Stat-Werte (gemerkteStatTexte): ein Neubau
// leert die Merkliste — der erste updateUI pulst nicht, auch nicht bei
// abweichendem Wert (ohne Reset waere ein Pop-Sturm beim Neuaufbau).
test('Schritt 5.4: buildUI-Isolation der Stat-Merkliste — Neubau nimmt frischen Wert auf, pulst nicht', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  updateUI(root, state); // Altaufbau merkt «0 $»

  // Neubau auf demselben Root (Muster wie Prestige-/Toast-Isolation).
  buildUI(root, { onClick() {}, onBuy() {} });
  const geld = root.querySelector('#stat-money');

  // Der erste updateUI im Neuaufbau pulst NICHT — auch nicht bei Wert
  // abweichend vom Altaufbau (0 -> 5 waere ohne Reset eine «Aenderung»).
  state.money = 5;
  updateUI(root, state);
  assert.ok(
    !geld.className.split(/\s+/).includes('pop'),
    'Neubau: Aufnahme ohne Pop (Merkliste wurde von buildUI geleert)',
  );

  // Ab jetzt gilt die Merkliste wieder im Neuaufbau: gleicher Wert -> kein Pop.
  updateUI(root, state);
  assert.ok(!geld.className.split(/\s+/).includes('pop'), 'gleicher Wert nach Aufnahme: kein Pop');

  // Echte Aenderung nach Neuaufbau -> Pop.
  state.money = 6;
  updateUI(root, state);
  assert.ok(geld.className.split(/\s+/).includes('pop'), 'Aenderung nach Neuaufbau: .pop');
  assert.equal(geld.textContent, '6 $');
});

// Toast-Slide-in: .toast-enter nur beim FRISCHEN Toast — ein Neuaufbau des
// Stapels (neuer Toast oben drauf oder Entfernen) blendet sichtbare Alte
// nicht erneut ein (der Eintrag merkt sich das einmalige Eingeblendet-Sein).
test('Schritt 5.4: Toast-Slide-in-Klasse .toast-enter nur beim frischen Toast', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const container = root.querySelector('#toast-container');

  mitFakeToastTimern((fake) => {
    zeigeToast('erster');
    assert.ok(
      container.children[0].className.split(/\s+/).includes('toast-enter'),
      'frischer Toast: .toast-enter gesetzt',
    );

    // Zweiter Toast: renderToasts baut neu (neues children-Array) — frisch
    // lesen. Der NEUE hat .toast-enter, der alte NICHT mehr (kein
    // erneutes Einblenden beim Stapel-Neuaufbau).
    zeigeToast('zweiter');
    const [neuer, alter] = container.children;
    assert.equal(neuer.textContent, 'zweiter');
    assert.equal(alter.textContent, 'erster');
    assert.ok(neuer.className.split(/\s+/).includes('toast-enter'), 'neuester Toast: .toast-enter');
    assert.ok(
      !alter.className.split(/\s+/).includes('toast-enter'),
      'alter Toast nach Neuaufbau: ohne .toast-enter',
    );

    // Aeltester verschwindet (Timer): der Rest blendet sich ebenfalls
    // NICHT erneut ein.
    assert.equal(fake.ausloesenAeltesten(), true, 'Timer fuer «erster»');
    assert.equal(container.children.length, 1);
    assert.equal(container.children[0].textContent, 'zweiter');
    assert.ok(
      !container.children[0].className.split(/\s+/).includes('toast-enter'),
      'Rest nach Entfernen: kein erneutes Einblenden',
    );
  });
});

// --- Tester-Ergaenzungen (Verifikation Schritt 5.4) -----------------------------
//
// Lücken, die die 5.4-Tests oben NICHT abdecken: das Mini-Fix-Szenario des
// Auftrags (Tick- UND Ladepfad als Stub), der Text-Identitaets-Randfall des
// Stat-Pop (Rohwert aendert, Anzeigetext NICHT) und die Remove-Hygiene des
// pulsieren-Reflow-Tricks (keine Doppel-Klassen bei Folge-Klicks).

// Mini-Fix (Schritt 5.4) Tick-Reihenfolge: update -> pruefeErfolgeUndToaste ->
// updateUI (main.js, setInterval-Body). Auftragsszenario: bluntsTotal 0, Klick,
// EIN Tick -> der Panel-Zaehler zeigt im GLEICHEN Bildstand schon 1/10 UND der
// Freischalt-Toast ist vorhanden. Der Stub kann keinen Browser-Frame messen —
// wie die 5.3-Szenario-Tests wird der main.js-Pfad hier 1:1 gespiegelt
// (onClick-Head = click + updateUI, Tick-Body = update + pruefe + updateUI).
test('Tester 5.4: Mini-Fix Tick — Klick + ein Tick: Panel-Zaehler 1/10 UND Toast im selben Bildstand', () => {
  const root = useFakeDom();
  const state = initialState(); // bluntsTotal 0
  buildUI(root, {
    onClick: () => {
      // main.js onClick-Head (Zeilen 102-105): click + updateUI — KEIN
      // Achievements-Check im Head (der passiert erst im Tick).
      click(state);
      updateUI(root, state);
    },
    onBuy() {},
  });
  assert.equal(state.bluntsTotal, 0, 'Vorbedingung: bluntsTotal 0');

  mitFakeToastTimern(() => {
    // 1 Klick ueber den echten Listener (pulsieren laeuft nebenbei mit).
    root.querySelector('#click-area')._listeners.click[0]();
    assert.equal(state.bluntsTotal, 1, 'Klick zaehlt auf bluntsTotal');
    assert.equal(
      root.querySelector('#achievements-title').textContent,
      `Erfolge 0/${ACHIEVEMENTS.length}`,
      'Nach dem Klick (vor dem Tick): Zaehler noch 0/10 — der Check laeuft im Tick',
    );
    assert.deepEqual(toastTexte(root), [], 'Nach dem Klick: noch kein Toast');

    // Ein Tick — Body gespiegelt (main.js): update -> pruefe -> updateUI.
    update(state, 0.25); // keine Produzenten: das Reservoir (1) wird verkauft
    for (const id of checkAchievements(state)) {
      zeigeToast(erfolgToastText(id));
    }
    updateUI(root, state);

    // GLEICHER Bildstand nach dem Tick: Zaehler UND Toast aktuell (zuvor
    // hinkte der Zaehler dem Toast einen Tick hinterher — genau das fixt 5.4).
    assert.equal(
      root.querySelector('#achievements-title').textContent,
      `Erfolge 1/${ACHIEVEMENTS.length}`,
      'Mini-Fix: Zaehler zeigt 1/10 im SELBEN Tick-Bildstand wie der Toast',
    );
    assert.deepEqual(
      toastTexte(root),
      [`Erfolg freigeschaltet: ${ACHIEVEMENTS[0].name}`],
      'Freischalt-Toast im selben Bildstand vorhanden',
    );
    // Der Tick hat tatsaechlich gerechnet (Auto-Verkauf des Reservoirs).
    assert.equal(root.querySelector('#stat-money').textContent, '1 $');
  });
});

// Mini-Fix (Schritt 5.4) Ladepfad: buildUI -> pruefeErfolgeUndToaste ->
// Offline-Toast -> updateUI (main.js Zeilen 150-155). Der Offline-Toast darf
// vom SPAETEREN updateUI nicht weggerendert werden (updateUI rendert Toasts
// nie — hier im konkreten Ladeszenario geprueft), und die newest-first-Queue
// platziert ihn gemaeß main.js-Kommentar GANZ OBEN (Willkommens-
// Zusammenfassung zuerst, Erfolgs-Toasts darunter als Sekundaer-Kontext).
test('Tester 5.4: Mini-Fix Ladepfad — Offline-Toast ueberlebt das letzte updateUI und steht ganz oben', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });

  mitFakeToastTimern(() => {
    // Lade-Szenario: Save mit 1 Kumpel (0.1/s), 60 s Offline -> 6 Blunts
    // verkauft (+6 $ Erloes, bluntsTotal zaehlt auf -> erste-zug faellt frei;
    // 1 Produzent -> crew faellt frei).
    const state = initialState();
    const verdientVor = state.lifetimeMoney; // 0
    state.producerCounts.kumpel = 1;
    applyOffline(state, 60);

    // Ladepfad in main.js-Reihenfolge (buildUI lief oben):
    const neu = checkAchievements(state); // pruefeErfolgeUndToaste
    assert.deepEqual(neu, ['erste-zug', 'crew'], 'Config-Reihenfolge: erste-zug + crew');
    for (const id of neu) {
      zeigeToast(erfolgToastText(id));
    }
    const offlineText = offlineToastText(verdientVor, state.lifetimeMoney);
    assert.notEqual(offlineText, null, 'Vorbedingung: Offline-Erloes > 0 -> Toast');
    zeigeToast(offlineText); // Offline-Toast ZULETZT (main.js-Entscheidung)
    updateUI(root, state); // letzter updateUI des Ladepfads

    // Panel-Zaehler synchron zur Freischaltung (kein Tick-Hinterher-Hinken).
    assert.equal(
      root.querySelector('#achievements-title').textContent,
      `Erfolge 2/${ACHIEVEMENTS.length}`,
      'Mini-Fix: Zaehler 2/10 im selben Bildstand wie die Toaste',
    );
    // Alle drei Toasts ueberleben das letzte updateUI; Offline-Toast GANZ
    // OBEN, die Erfolgs-Toaste in Queue-Reihenfolge (neuester zuerst) darunter.
    assert.deepEqual(
      toastTexte(root),
      [offlineText, erfolgToastText('crew'), erfolgToastText('erste-zug')],
      'Offline-Toast oben, Erfolgs-Toaste darunter — nach updateUI unveraendert',
    );
    assert.equal(toastTexte(root)[0], 'Während du weg warst: +6 $', 'Expliziter Erwartungstext');
  });
});

// Stat-Pop vergleicht den ANZEIGE-TEXT, nicht den Rohwert (render.js
// setzeStatText + gemerkteStatTexte: «Pop nur bei echter TEXTaenderung»).
// Ändert sich der Rohwert, der Anzeigetext aber NICHT (Bruchteile unterhalb
// der 2-Nachkommastellen-Aufloesung von formatNumber — im Spiel erreichbar
// ueber frac-Veraeufe, z. B. 0.1 Blunts/s im 250-ms-Tick), darf NICHT
// gepulst werden. Die bestehenden 5.4-Tests decken nur Werteaenderungen MIT
// Textaenderung ab — dieser Randfall war eine echte Luecke.
test('Tester 5.4: Stat-Pop — Rohwertaenderung bei identischem Anzeigetext: kein Pop', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  const blunts = root.querySelector('#stat-blunts');
  const hatPop = (knoten) => knoten.className.split(/\s+/).includes('pop');

  // Erstaufnahme mit 0.012 -> «0.01» (formatNumber rundet auf 2 Stellen).
  state.bluntsTotal = 0.012;
  updateUI(root, state);
  assert.equal(blunts.textContent, '0.01', 'Vorbedingung: Anzeigetext 0.01');
  assert.ok(!hatPop(blunts), 'Aufnahme: kein Pop');

  // Rohwert steigt (0.012 -> 0.014), Text bleibt «0.01» -> KEIN Pop.
  state.bluntsTotal = 0.014;
  updateUI(root, state);
  assert.equal(blunts.textContent, '0.01', 'Anzeigetext unveraendert');
  assert.ok(!hatPop(blunts), 'identischer Text: kein Pop (nur echte TEXTaenderung pulst)');

  // Echte Textaenderung (0.014 -> 0.02 -> «0.02») -> Pop.
  state.bluntsTotal = 0.02;
  updateUI(root, state);
  assert.equal(blunts.textContent, '0.02');
  assert.ok(hatPop(blunts), 'Textaenderung: .pop gesetzt');
});

// pulsieren-Remove/Add-Hygiene: der Reflow-Trick darf bei Folge-Klicks keine
// Doppel-Klassen akkumulieren (weg-gesetzt-wieder-da, einmal pro Klick). Die
// bestehenden 5.4-Tests pruefen das Vorhandensein von .pulsed bzw. den
// Handler-Vertrag, nicht die Sauberheit des Remove-Schritts — hier explizit:
// nach N Klicks besteht die Klasseliste exakt aus Grundklasse + einmal .pulsed.
test('Tester 5.4: pulsieren-Remove/Add — Folge-Klicks akkumulieren keine Doppel-Klasse', () => {
  const root = useFakeDom();
  const clicks = [];
  buildUI(root, { onClick: () => clicks.push(1), onBuy() {} });
  const clickArea = root.querySelector('#click-area');

  for (let i = 0; i < 5; i += 1) {
    clickArea._listeners.click[0]();
  }
  assert.deepEqual(
    clickArea.className.split(/\s+/).filter(Boolean),
    ['click-area', 'pulsed'],
    'Klasseliste nach 5 Klicks: genau einmal .pulsed (Remove-Schritt laeuft)',
  );
  assert.equal(clicks.length, 5, 'Handler-Vertrag: genau ein Aufruf pro Klick');
});

// --- Schritt 5.6: UI-/Format-Cleanup + Multi-Tab-Sync -----------------------------
//
// Zwei Themen-Blöcke hier:
// 1) render.js-Tests (N33 Klickstaerke-Zeile, M1 Ein-/Mehrzahl, N42
//    Verfall-Warnung) — normaler DOM-Stub-Stil wie oben.
// 2) main.js-Glue gespiegelt (F5 savedAt-Helfer + Plausibilitaet, F3/N41
//    Multi-Tab-Adoption). Die Helfer/der Listener-Body sind Browser-Glue in
//    src/main.js und NICHT importierbar: der main.js-Top-Level ist
//    Seiteneffekt-behaftet (ohne DOM laeuft der Node-Smoke-Zweig mit
//    Console-Ausgabe; mit installiertem Fake-DOM startet der Browser-Zweig
//    Tick-/Storage-Timer gegen den Stub). Also 1:1-Spiegelung der Pfade wie
//    bei den Tester-Tests 5.3/5.4 — die Helper-Logik ist jeweils weniger
//    Zeilen, das Divergenz-Risiko ist damit der gleiche akzeptierte Trade-Off
//    wie bei den bestehenden gespiegelten main.js-Pfaden.

// 1:1-Spiegel aus main.js (Schritt 5.6, F5-Buendelung): savedAt aus Roh-Save.
function savedAtAusRohSave(rohSave) {
  try {
    const savedAt = JSON.parse(rohSave).savedAt;
    return typeof savedAt === 'number' && Number.isFinite(savedAt) ? savedAt : null;
  } catch {
    return null;
  }
}

// 1:1-Spiegel aus main.js (Schritt 5.6, F5-Buendelung + Plausibilitaets-Guard).
function offlineSekundenAusSavedAt(savedAt, jetzt) {
  if (!Number.isFinite(savedAt) || savedAt <= 0 || savedAt > jetzt) {
    return 0;
  }
  return (jetzt - savedAt) / 1000;
}

// 1) N33: Stats-Zeile «Klickstaerke».
test('Schritt 5.6/N33: #stat-click-power existiert und zeigt clickPower formatiert — «1 Blunt/Klick» bis «4 Blunts/Klick»', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();

  const knoten = root.querySelector('#stat-click-power');
  assert.ok(knoten, '#stat-click-power-Anker existiert (buildUI)');
  assert.equal(statLabel(root, 'stat-click-power'), 'Klickstärke');

  // clickPower = CLICK_POWER (1) x 2^Anzahl Klick-Upgrades — Quelle src/logic
  // (game.js), hier nur als Erwartungswert gespiegelt.
  updateUI(root, state);
  assert.equal(knoten.textContent, '1 Blunt/Klick', 'clickPower 1 -> Singular');

  state.ownedUpgrades = ['papers']; // ein Klick-Upgrade -> 2
  updateUI(root, state);
  assert.equal(knoten.textContent, '2 Blunts/Klick');

  state.ownedUpgrades = ['papers', 'finger']; // beide -> 4
  updateUI(root, state);
  assert.equal(knoten.textContent, '4 Blunts/Klick');
});

// 2) M1: Ein-/Mehrzahl an den Rate-Anzeigen.
test('Schritt 5.6/M1: Ein-/Mehrzahl — «1 Blunt/s» vs «2 Blunts/s» (#stat-rate und Producer-Card)', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();

  // Producer-Card-Rate (statisch aus config.PRODUCERS): kumpel 0.1/s -> Plural
  // (Anzeigetext «0.1» ≠ «1»), maschine 1/s -> Singular.
  assert.equal(
    root.querySelector('.producer-card[data-id="kumpel"]').querySelector('.producer-rate').textContent,
    '0.1 Blunts/s',
    'Bruchzahl bleibt Plural',
  );
  assert.equal(
    root.querySelector('.producer-card[data-id="maschine"]').querySelector('.producer-rate').textContent,
    '1 Blunt/s',
    'genau 1 -> Singular',
  );

  // #stat-rate folgt der tatsaechlichen Produktions-Rate (bluntsPerSecond).
  state.producerCounts.maschine = 1; // 1 Blunt/s
  updateUI(root, state);
  assert.equal(root.querySelector('#stat-rate').textContent, '1 Blunt/s');

  state.producerCounts.maschine = 2; // 2 Blunts/s
  updateUI(root, state);
  assert.equal(root.querySelector('#stat-rate').textContent, '2 Blunts/s');

  // 0 -> Plural («0» ≠ «1»): die bestehende Erwartung aus den 2.1-Tests
  // («0 Blunts/s») bleibt gueltig.
  state.producerCounts.maschine = 0;
  updateUI(root, state);
  assert.equal(root.querySelector('#stat-rate').textContent, '0 Blunts/s');
});

// 3) N42: Verfall-Warnung im Prestige-Bestaetigungsmodus.
test('Schritt 5.6/N42: #prestige-verfall — sichtbar nur bei BESTAETIGUNG && Reservoir > 0, Bestaetigungsablauf unveraendert', () => {
  const root = useFakeDom();
  let prestigeCalls = 0;
  buildUI(root, {
    onClick() {},
    onBuy() {},
    onPrestige: () => {
      prestigeCalls += 1;
    },
  });
  const state = initialState();
  state.lifetimeMoney = PRESTIGE_DIVISOR; // Gewinn 1 -> Button aktiv
  state.blunts = 1500; // Reservoir mit unverkaufte(n) Blunts
  const verfall = root.querySelector('#prestige-verfall');
  assert.ok(verfall, '#prestige-verfall-Anker existiert (buildUI)');
  assert.ok(verfall.className.split(/\s+/).includes('hidden'), 'buildUI startet versteckt');
  updateUI(root, state);

  // RUHEZONE + Reservoir > 0: bleibt verborgen (Warnung nur im Bestaetigungs-
  // modus — im Ruhezustand laeuft der Auto-Verkauf ohnehin ueber den Tick).
  assert.ok(verfall.className.split(/\s+/).includes('hidden'), 'RUHEZONE: verborgen');
  assert.equal(verfall.textContent, '');

  // 1. Klick -> BESTAETIGUNG; updateUI -> Warnung sichtbar, X formatiert.
  const button = root.querySelector('#prestige-button');
  button._listeners.click[0]();
  updateUI(root, state);
  assert.ok(!verfall.className.split(/\s+/).includes('hidden'), 'BESTAETIGUNG + blunts>0: sichtbar');
  assert.equal(verfall.textContent, `${formatNumber(1500)} unverkaufte Blunts verfallen.`);
  assert.equal(verfall.textContent, '1.5K unverkaufte Blunts verfallen.', 'X via formatNumber');

  // Reservoir 0 -> verborgen (auch im Bestaetigungsmodus).
  state.blunts = 0;
  updateUI(root, state);
  assert.ok(verfall.className.split(/\s+/).includes('hidden'), 'blunts=0: verborgen');
  assert.equal(verfall.textContent, '', 'Text zuruecgesetzt');
  state.blunts = 7;

  // Bestaetigungsablauf UNVERAENDERT (RUHEZONE -> BESTAETIGUNG -> RUHEZONE):
  // 2. Klick = Bestaetigen — onPrestige genau einmal, zurueck im Ruhezustand;
  // die Warnung verschwindet beim naechsten updateUI mit.
  button._listeners.click[0]();
  assert.equal(prestigeCalls, 1, 'Bestaetigen ruft onPrestige genau einmal auf');
  assert.equal(button.textContent, `${PRESTIGE_NAME} gründen`, 'zurueck im Ruhezustand');
  updateUI(root, state);
  assert.ok(verfall.className.split(/\s+/).includes('hidden'), 'RUHEZONE nach Bestaetigen: verborgen');
});

// 4) F5: savedAt-Plausibilitaet (Helfer-Logik als Snippet gegen die Spiegel).
test('Schritt 5.6/F5: savedAt-Plausibilitaet — 0/negativ/Zukunft/null/NaN -> 0 s; Vergangenheitswerte wie bisher', () => {
  const jetzt = 1_700_000_000_000; // fixer Referenzzeitstempel fuer das Szenario

  // offlineSekundenAusSavedAt (1:1-Spiegel, s. Kopf des Blocks):
  assert.equal(offlineSekundenAusSavedAt(0, jetzt), 0, 'savedAt 0 -> 0 s (5.5-Restkante geschlossen)');
  assert.equal(offlineSekundenAusSavedAt(-5_000, jetzt), 0, 'negatives savedAt -> 0 s');
  assert.equal(offlineSekundenAusSavedAt(jetzt + 60_000, jetzt), 0, 'Zukunft -> 0 s (vorher negatives Fenster)');
  assert.equal(offlineSekundenAusSavedAt(null, jetzt), 0, 'null (aus savedAtAusRohSave) -> 0 s');
  assert.equal(offlineSekundenAusSavedAt(NaN, jetzt), 0, 'NaN -> 0 s');
  assert.equal(offlineSekundenAusSavedAt(jetzt, jetzt), 0, 'exakt jetzt -> 0 s');

  // Normaler Vergangenheitswert: Fenster wie bisher (jetzt - savedAt) in s.
  assert.equal(offlineSekundenAusSavedAt(jetzt - 60_000, jetzt), 60);
  assert.equal(offlineSekundenAusSavedAt(jetzt - 2_500, jetzt), 2.5, 'Bruchteile bleiben Bruchteile');
  // Riesige Vergangenheit: das ROHE Fenster — der Cap (28800 s) kommt aus
  // applyOffline (src/logic), nicht aus dem Helfer.
  assert.equal(
    offlineSekundenAusSavedAt(jetzt - 30 * 24 * 3600 * 1000, jetzt),
    30 * 24 * 3600,
  );

  // End-to-Spiegel des Ladepfads: manipuliertes savedAt = 0 gewaehrt KEIN
  // Cap-Fenster mehr (vor 5.6: Date.now()/1000 s -> applyOffline-Cap = 8 h
  // Produktion aus dem Nichts).
  const state = initialState();
  state.producerCounts.fabrik = 1; // 500/s — wuerden im Cap-Fenster 14.4M $ einbringen
  const vor = JSON.stringify(state);
  applyOffline(state, offlineSekundenAusSavedAt(0, jetzt));
  assert.equal(JSON.stringify(state), vor, 'savedAt=0 -> State exakt unveraendert');

  // savedAtAusRohSave (1:1-Spiegel, s. Kopf des Blocks):
  assert.equal(savedAtAusRohSave(JSON.stringify({ version: 1, savedAt: 123, state: {} })), 123);
  assert.equal(savedAtAusRohSave('nicht-json'), null, 'JSON-Kaputt -> null (kein Throw)');
  assert.equal(savedAtAusRohSave(JSON.stringify({ version: 1 })), null, 'fehlendes savedAt -> null');
  assert.equal(savedAtAusRohSave(JSON.stringify({ savedAt: '123' })), null, 'String-savedAt -> null');
  assert.equal(savedAtAusRohSave('{"savedAt":1e999}'), null, 'Infinity-savedAt -> null (nicht finite)');
  assert.equal(savedAtAusRohSave(JSON.stringify({ savedAt: null })), null, 'null-savedAt -> null');
});

// 5) F3/N41: Multi-Tab-Sync — storage-Adoption in ui.smoke-Stil gespiegelt.
test('Schritt 5.6/F3: Multi-Tab-Sync — streng neuere fremde savedAt adoptiert (KEIN applyOffline, KEIN buildUI), aeltere/gleichwertige/kaputte verworfen', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const buttonVorAdoption = root.querySelector('#prestige-button');

  // --- Spiegel des main.js-Browser-Zweigs (Schritt 5.6) ---
  // Tracking-Variablen + Lade-Block + storage-Listener-Body. Der
  // Event-Wrapper (window.addEventListener + Key-Check gegen SAVE_KEY) ist
  // Browser-Plumbing — aufgerufen wird adoptiereFremdenSave(newValue) direkt.
  const zeitBasis = 1_700_000_000_000; // fixer «Jetzt» fuer das Szenario
  let letzterEigenerAutosave = 0;
  let stateSavedAt = 0;

  // Lade-Block gespiegelt (relevant: deserialize + savedAt-Tracking; das
  // applyOffline beim LADEN ist der in 5.3/5.4 abgedeckte Pfad — hier nicht
  // Gegenstand des Tests).
  const startState = initialState();
  startState.money = 100;
  const eigenesLoadSavedAt = zeitBasis - 60_000; // eigener Load: Save von vor 60 s
  const eigenSave = serialize(startState, eigenesLoadSavedAt);
  let state = deserialize(eigenSave);
  stateSavedAt = savedAtAusRohSave(eigenSave) ?? 0; // Spiegel: savedAt ?? 0
  assert.equal(stateSavedAt, eigenesLoadSavedAt);
  assert.equal(state.money, 100);
  updateUI(root, state);
  assert.equal(root.querySelector('#stat-money').textContent, '100 $');

  // storage-Listener-Body gespiegelt (main.js, Schritt 5.6/F3): true =
  // adoptiert, false = verworfen.
  function adoptiereFremdenSave(newValue) {
    if (newValue === null) return false; // Loeschung: kein neuerer Spielstand
    const fremdSavedAt = savedAtAusRohSave(newValue);
    if (fremdSavedAt === null) return false; // kein verwertbarer Zeitstempel
    // Adoption nur bei STRENG neuer fremder savedAt gegen BEIDE Referenzen.
    if (fremdSavedAt <= letzterEigenerAutosave || fremdSavedAt <= stateSavedAt) return false;
    state = deserialize(newValue);
    stateSavedAt = fremdSavedAt; // Referenz nachziehen
    updateUI(root, state); // nur Anzeige — KEIN applyOffline, kein buildUI
    return true;
  }

  function fremderSave(money, savedAt, kumpel = 0) {
    const s = initialState();
    s.money = money;
    s.producerCounts.kumpel = kumpel;
    return serialize(s, savedAt);
  }

  // a) Streng neuere fremde savedAt -> Adoption.
  // Der fremde Save ist 30 s ALT und hat 1 Kumpel (0.1/s): Wuerde der
  // Listener applyOffline aufrufen, waeren +3 $ und bluntsTotal 3
  // zustande gekommen. Der andere Tab laeuft LIVE — seine Zeit ist dort
  // schon verrechnet, eine Nachzahlung hier wuerde sie doppeln.
  assert.equal(adoptiereFremdenSave(fremderSave(500, zeitBasis - 30_000, 1)), true, 'neuere fremde savedAt -> adoptiert');
  assert.equal(state.money, 500, 'State uebernommen');
  assert.equal(stateSavedAt, zeitBasis - 30_000, 'Referenz nachgezogen');
  assert.equal(root.querySelector('#stat-money').textContent, '500 $', 'updateUI hat gerendert');
  assert.equal(state.money, 500, 'KEIN applyOffline bei der Adoption (sonst 503)');
  assert.equal(state.bluntsTotal, 0, 'KEINE Offline-Produktion bei der Adoption');

  // Kein buildUI-Neubau: derselbe Button-Knoten lebt weiter (nur updateUI).
  assert.equal(root.querySelector('#prestige-button'), buttonVorAdoption, 'kein buildUI-Neubau — nur updateUI');

  // b) Gleichwertige savedAt -> verwerfen (nur STRENG neuer zaehlt).
  assert.equal(adoptiereFremdenSave(fremderSave(999, zeitBasis - 30_000)), false, 'gleiche savedAt -> verworfen');
  assert.equal(state.money, 500, 'State unveraendert bei gleichwertiger savedAt');

  // c) Aeltere savedAt -> verwerfen.
  assert.equal(adoptiereFremdenSave(fremderSave(777, zeitBasis - 120_000)), false, 'aeltere savedAt -> verworfen');
  assert.equal(state.money, 500, 'State unveraendert bei aelterer savedAt');

  // d) Eigener Autosave dazwischen (Spiegel von speichere(): letzterEigener-
  // AutSave zaehlt nur bei ERFOLGREICHEM Write): ein fremder Save, der
  // juenger ist als der eigene Write, darf den eigenen Stand nicht
  // zurueckbauen — obwohl er juenger ist als stateSavedAt.
  letzterEigenerAutosave = zeitBasis - 10_000;
  assert.equal(
    adoptiereFremdenSave(fremderSave(888, zeitBasis - 20_000)),
    false,
    'aelter als der eigene Autosave -> verworfen',
  );
  assert.equal(state.money, 500, 'eigener (neuerer) Stand bleibt stehen');

  // e) Kaputte/geloeschte newValue -> verwerfen, kein Crash.
  assert.equal(adoptiereFremdenSave('nicht-json'), false, 'JSON-Kaputt -> verworfen');
  assert.equal(adoptiereFremdenSave(null), false, 'Loeschung -> verworfen');
  assert.equal(state.money, 500, 'State unveraendert');

  // f) Nach dem eigenen Autosave: wieder eine streng neuere fremde savedAt
  // (juenger als BEIDE Referenzen) -> Adoption wirkt erneut (Ping-Pong
  // bleibt taktschlagfaehig: jeder streng neuere Stand gewinnt genau einmal).
  assert.equal(adoptiereFremdenSave(fremderSave(640, zeitBasis - 5_000)), true, 'streng neu -> adoptiert');
  assert.equal(state.money, 640);
  assert.equal(root.querySelector('#stat-money').textContent, '640 $');
  assert.equal(stateSavedAt, zeitBasis - 5_000, 'Referenz wieder nachgezogen');
});

// --- Schritt 5.8: Review-Nacharbeit (Epsilon-UI-Guard + Verfall-Singular) ----------

// 1) Review-Befund 1 (Wichtig): Epsilon-UI-Guard. Die Disabled-Logik der
//    Kauf-Buttons nutzt kaufbar() (money + PURCHASE_EPSILON >= Preis) und ist
//    damit deckungsgleich zum Check in buy()/buyUpgrade() (src/logic/game.js).
//    Vorher: state.money < price — im Float-Restfall (money knapp unter dem
//    Preis, innerhalb von PURCHASE_EPSILON = 1e-9) blieb der Button disabled,
//    obwohl die Logik den Kauf erlauben würde.
test('Schritt 5.8: Epsilon-UI-Guard — money = Preis - 1e-12 aktiviert Kauf-Buttons (Produzent + Upgrade), Klick wirkt; Preis - 0.01 bleibt disabled; owned-Zweig unveraendert', () => {
  const root = useFakeDom();
  const buys = [];
  const upgradeBuys = [];
  buildUI(root, {
    onClick() {},
    onBuy: (id) => buys.push(id),
    onBuyUpgrade: (id) => upgradeBuys.push(id),
  });
  const state = initialState();

  const kumpel = PRODUCERS.find((producer) => producer.id === 'kumpel'); // Basispreis 10
  const papers = CLICK_UPGRADES.find((upgrade) => upgrade.id === 'papers'); // Preis 50
  const kumpelButton = root.querySelector('.buy-button[data-id="kumpel"]');
  const papersButton = root.querySelector('.buy-button[data-id="papers"]');

  // a) Float-Restfall INNERHALB des Epsilons (config.PURCHASE_EPSILON = 1e-9;
  //    1e-12 darunter): Buttons AKTIV und der Klick erreicht die Handler.
  state.money = kumpel.basePrice - 1e-12; // 9.999999999999 bei Preis 10
  updateUI(root, state);
  assert.equal(kumpelButton.disabled, false, 'money innerhalb Epsilon unter dem Preis -> Producer-Button aktiv');
  kumpelButton._listeners.click[0]();
  assert.deepEqual(buys, ['kumpel'], 'Klick auf aktivem Producer-Button feuert onBuy');

  state.money = papers.price - 1e-12; // 49.999999999998 bei Preis 50
  updateUI(root, state);
  assert.equal(papersButton.disabled, false, 'money innerhalb Epsilon unter dem Preis -> Upgrade-Button (nicht owned) aktiv');
  papersButton._listeners.click[0]();
  assert.deepEqual(upgradeBuys, ['papers'], 'Klick auf aktivem Upgrade-Button feuert onBuyUpgrade');

  // Kreuzcheck mit der Logik: bei DEMSELBEN money erlaubt buy()/buyUpgrade()
  // den Kauf — genau das verspricht die Deckungsgleichheit von UI und Check.
  const kaufState = initialState();
  kaufState.money = kumpel.basePrice - 1e-12;
  assert.equal(buy(kaufState, 'kumpel'), true, 'buy() erlaubt den Float-Restfall-Kauf (deckungsgleich zur UI)');
  const upgradeState = initialState();
  upgradeState.money = papers.price - 1e-12;
  assert.equal(buyUpgrade(upgradeState, 'papers'), true, 'buyUpgrade() erlaubt den Float-Restfall-Kauf (deckungsgleich zur UI)');

  // b) Deutlich unter dem Preis (ausserhalb des Epsilons): Buttons bleiben
  //    disabled — der Guard darf keine Koepfe oeffnen.
  state.money = kumpel.basePrice - 0.01;
  updateUI(root, state);
  assert.equal(kumpelButton.disabled, true, 'money = Preis - 0.01 -> Producer-Button disabled');
  state.money = papers.price - 0.01;
  updateUI(root, state);
  assert.equal(papersButton.disabled, true, 'money = Preis - 0.01 -> Upgrade-Button disabled');

  // c) Owned-Zweig UNVERAENDERT: besessenes Upgrade bleibt auch bei ueber-
  //    fluessigem Geld disabled + «Besitzt» (keine Kauf-Entscheidung).
  state.ownedUpgrades = ['papers'];
  state.money = 1000;
  updateUI(root, state);
  assert.equal(papersButton.disabled, true, 'owned bleibt disabled (kein Epsilon-Effekt)');
  assert.equal(papersButton.textContent, 'Besitzt');
});

// 2) Review-Befund 2 (Kosmetik): Verfall-Warnung mit korrekter Ein-/Mehrzahl
//    (verfallSatz(), M1-Anzeigetext-Regel): Singular «1 unverkaufter Blunt
//    verfällt.» — Grammatik (Adjektivendung + Verb) inklusive. Der bestehende
//    N42-Test (1500 -> «1.5K unverkaufte Blunts verfallen.») bleibt gueltig:
//    Kurzform ist Plural.
test('Schritt 5.8: Verfall-Warnung Singular/Plural — «1 unverkaufter Blunt verfaellt.» vs. «2 unverkaufte Blunts verfallen.» / «1.5K …»', () => {
  const root = useFakeDom();
  buildUI(root, { onClick() {}, onBuy() {} });
  const state = initialState();
  state.lifetimeMoney = PRESTIGE_DIVISOR; // Prestige moeglich -> Bestaetigungsmodus erreichbar
  const verfall = root.querySelector('#prestige-verfall');
  const button = root.querySelector('#prestige-button');
  updateUI(root, state);
  button._listeners.click[0](); // RUHEZONE -> BESTAETIGUNG (Warnung wird sichtbar)
  updateUI(root, state);

  // Anzeigetext exakt «1» -> SINGULAR (Adjektivendung + Verb mitgeaendert).
  state.blunts = 1;
  updateUI(root, state);
  assert.equal(verfall.textContent, '1 unverkaufter Blunt verfällt.', 'Singular: Grammatik korrekt');

  // Plural: ganze Zahl und Kurzformat.
  state.blunts = 2;
  updateUI(root, state);
  assert.equal(verfall.textContent, '2 unverkaufte Blunts verfallen.', 'Plural bei 2');

  state.blunts = 1500;
  updateUI(root, state);
  assert.equal(verfall.textContent, '1.5K unverkaufte Blunts verfallen.', 'Kurzformat bleibt Plural (wie der N42-Test)');
});
