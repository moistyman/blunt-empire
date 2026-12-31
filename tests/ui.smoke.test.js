// Smoke-Test für src/ui/render.js (Schritt 1.4) mit minimalem Fake-DOM.
// Bewusst ohne Abhängigkeiten (kein jsdom): nur die DOM-APIs, die render.js
// tatsächlich benutzt (createElement/createTextNode, appendChild/append,
// textContent, className/id/dataset/type/disabled, addEventListener,
// querySelector für '#id', '.klasse' und '.klasse[data-id="wert"]').

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildUI, updateUI } from '../src/ui/render.js';
import { initialState } from '../src/logic/state.js';
import { click, update } from '../src/logic/game.js';
import { PRODUCERS } from '../src/logic/config.js';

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
