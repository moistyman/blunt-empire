// Darstellung von Blunt Empire — DOM-Zugriff NUR in diesem File (und src/main.js),
// niemals in src/logic. Reine Anzeige-Funktionen: keine Spiellogik, ausser
// Aufrufen von producerPrice()/bluntsPerSecond() aus src/logic/game.js und dem
// Auslesen von state. Events werden nicht hier verdrahtet, sondern kommen von
// main.js via handlers ({ onClick, onBuy }).

import { PRODUCERS } from '../logic/config.js';
import { producerPrice, bluntsPerSecond } from '../logic/game.js';
import { formatNumber } from '../logic/format.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Eine Anzeige-Zeile: Label + Wert (Wert bekommt die uebergebene id).
function statRow(id, label) {
  const row = el('div', 'stat');
  const value = el('span', 'stat-value', '');
  value.id = id;
  row.append(el('span', 'stat-label', label), value);
  return row;
}

// Eine Produzenten-Karte: Name, Anzahl, Blunts/s, Kauf-Button mit Preis.
function producerCard(producer, handlers) {
  const card = el('article', 'producer-card');
  card.dataset.id = producer.id;

  card.appendChild(el('h3', 'producer-name', producer.name));

  const meta = el('p', 'producer-meta');
  const count = el('span', 'producer-count');
  meta.append(count, document.createTextNode(' · '));
  meta.appendChild(el('span', 'producer-rate', formatNumber(producer.bluntsPerSecond) + ' Blunts/s'));
  card.appendChild(meta);

  const button = el('button', 'buy-button');
  button.type = 'button';
  button.dataset.id = producer.id;
  button.addEventListener('click', () => handlers.onBuy(producer.id));
  card.appendChild(button);

  return card;
}

/**
 * Baut die komplette UI-Struktur in root (dem #app-Container) auf:
 *   a) Kopfbereich mit Titel
 *   b) grosser quadratischer Klick-Bereich (button#click-area)
 *   c) Anzeige-Zeilen: Geld (#stat-money), «Blunts gedreht» (#stat-blunts,
 *      kumulativer Zähler state.bluntsTotal — NICHT das Reservoir, das jeder
 *      Tick leert), Produktion (#stat-rate) — alle formatiert mit formatNumber
 *   d) Produzenten-Liste (#producers): pro Eintrag aus config.PRODUCERS eine Karte
 *
 * @param {HTMLElement} root Container-Element (z. B. document.getElementById('app'))
 * @param {{ onClick: () => void, onBuy: (id: string) => void }} handlers Callbacks aus main.js
 */
export function buildUI(root, handlers) {
  root.textContent = ''; // Placeholder-Text aus index.html ersetzen

  // a) Kopfbereich
  const header = el('header', 'app-header');
  header.appendChild(el('h1', 'app-title', 'Blunt Empire'));
  root.appendChild(header);

  // b) Grosser Klick-Bereich (button = nativ bedienbar, Touch-Target gross)
  const clickArea = el('button', 'click-area', '🌿');
  clickArea.type = 'button';
  clickArea.id = 'click-area';
  clickArea.addEventListener('click', () => handlers.onClick());
  root.appendChild(clickArea);

  // c) Anzeige-Zeilen
  const stats = el('section', 'stats');
  stats.append(
    statRow('stat-money', 'Geld'),
    statRow('stat-blunts', 'Blunts gedreht'),
    statRow('stat-rate', 'Produktion'),
  );
  root.appendChild(stats);

  // d) Produzenten-Liste
  const producers = el('section', 'producers');
  producers.id = 'producers';
  producers.appendChild(el('h2', 'producers-title', 'Produzenten'));
  for (const producer of PRODUCERS) {
    producers.appendChild(producerCard(producer, handlers));
  }
  root.appendChild(producers);
}

/**
 * Aktualisiert alle Anzeigen aus dem Spielzustand und schaltet die Kaufbuttons
 * frei/gesperrt (grau via CSS :disabled), wenn money unter dem Preis liegt.
 *
 * @param {HTMLElement} root Container-Element (wie bei buildUI)
 * @param {object} state Spielzustand aus src/logic/state.js
 */
export function updateUI(root, state) {
  root.querySelector('#stat-money').textContent = formatNumber(state.money) + ' $';
  // Kumulativer Zähler statt Reservoir: state.blunts wird jeden Tick auf 0
  // gesetzt (Auto-Verkauf) und würde flackern — Anzeige ist state.bluntsTotal.
  root.querySelector('#stat-blunts').textContent = formatNumber(state.bluntsTotal);
  root.querySelector('#stat-rate').textContent = formatNumber(bluntsPerSecond(state)) + ' Blunts/s';

  for (const producer of PRODUCERS) {
    const card = root.querySelector(`.producer-card[data-id="${producer.id}"]`);
    const price = producerPrice(state, producer.id);

    card.querySelector('.producer-count').textContent =
      'Anzahl: ' + formatNumber(state.producerCounts[producer.id]);

    const button = card.querySelector('.buy-button');
    button.textContent = 'Kaufen · ' + formatNumber(price) + ' $';
    button.disabled = state.money < price;
  }
}
