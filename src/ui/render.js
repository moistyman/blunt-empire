// Darstellung von Blunt Empire — DOM-Zugriff NUR in diesem File (und src/main.js),
// niemals in src/logic. Reine Anzeige-Funktionen: keine Spiellogik, ausser
// Aufrufen von producerPrice()/bluntsPerSecond()/salePrice()/hasUpgrade()/
// milestoneMultiplier() aus src/logic/game.js und dem Auslesen von state/config.
// Events werden nicht hier verdrahtet, sondern kommen von main.js via handlers
// ({ onClick, onBuy, onBuyUpgrade }).

import { PRODUCERS, PRODUCER_MILESTONES, CLICK_UPGRADES, SORTEN } from '../logic/config.js';
import { producerPrice, bluntsPerSecond, salePrice, hasUpgrade, milestoneMultiplier } from '../logic/game.js';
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

/**
 * Triviale Ableitung NUR für die Anzeige (Schritt 3.3, bewusst KEINE
 * Spiellogik): wie viele Stufen-Schwellen aus config.PRODUCER_MILESTONES hat
 * der Bestand erreicht (für den Fortschritts-Text)? Der Multiplikator kommt
 * seit der Review-Nacharbeit zu 3.3 NICHT mehr aus einer hier duplizierten
 * 2^erreichte-Formel, sondern aus dem Export milestoneMultiplier() aus
 * src/logic/game.js — dieselbe Quelle wie bluntsPerSecond(), kein
 * Divergenz-Risiko. Die Rate selbst kommt unverändert aus bluntsPerSecond().
 */
function milestoneInfo(count) {
  const erreicht = PRODUCER_MILESTONES.filter((schwelle) => count >= schwelle).length;
  return { erreicht, multiplier: milestoneMultiplier(count), naechste: PRODUCER_MILESTONES[erreicht] };
}

// Eine Produzenten-Karte: Name, Anzahl, Blunts/s, Stufen-Fortschritt, Kauf-Button mit Preis.
function producerCard(producer, handlers) {
  const card = el('article', 'producer-card');
  card.dataset.id = producer.id;

  card.appendChild(el('h3', 'producer-name', producer.name));

  const meta = el('p', 'producer-meta');
  const count = el('span', 'producer-count');
  meta.append(count, document.createTextNode(' · '));
  meta.appendChild(el('span', 'producer-rate', formatNumber(producer.bluntsPerSecond) + ' Blunts/s'));
  card.appendChild(meta);

  // Stufen-Anzeige (Schritt 3.3): Badge (aktuelles ×2-Bundle, z. B. «×2 ✓»)
  // plus Fortschrittstext («Nächste ×2 bei 10 Stück: 7/10»). Texte werden in
  // updateUI gesetzt — hier nur die Struktur und die Anker.
  const milestones = el('p', 'milestones');
  milestones.appendChild(el('span', 'milestone-badges', ''));
  milestones.appendChild(el('span', 'milestone-text', ''));
  card.appendChild(milestones);

  const button = el('button', 'buy-button');
  button.type = 'button';
  button.dataset.id = producer.id;
  button.addEventListener('click', () => handlers.onBuy(producer.id));
  card.appendChild(button);

  return card;
}

// Eine Upgrade-Karte (Klick-Upgrade ODER Sorte): Name + Kauf-Button mit Preis.
// Der Besitzt-Zustand (.owned, Button-Text «Besitzt») wird in updateUI gesetzt.
function upgradeCard(upgrade, handlers) {
  const card = el('article', 'upgrade-card');
  card.dataset.id = upgrade.id;

  card.appendChild(el('h3', 'upgrade-name', upgrade.name));

  const button = el('button', 'buy-button');
  button.type = 'button';
  button.dataset.id = upgrade.id;
  button.addEventListener('click', () => {
    // onBuyUpgrade bleibt ein optionaler Handler (defensive Absicherung): main.js
    // verdrahtet ihn seit Schritt 3.4, ein Klick ohne Handler darf aber nichts
    // kaputten (kein Crash).
    handlers.onBuyUpgrade?.(upgrade.id);
  });
  card.appendChild(button);

  return card;
}

/**
 * Baut die komplette UI-Struktur in root (dem #app-Container) auf:
 *   a) Kopfbereich mit Titel
 *   b) grosser quadratischer Klick-Bereich (button#click-area)
 *   c) Anzeige-Zeilen: Geld (#stat-money), «Blunts gedreht» (#stat-blunts,
 *      kumulativer Zähler state.bluntsTotal — NICHT das Reservoir, das jeder
 *      Tick leert), Produktion (#stat-rate), Verkaufspreis (#stat-sale-price,
 *      Verkaufspreis-Effekt der Sorten — Schritt 3.3)
 *   d) Produzenten-Liste (#producers): pro Eintrag aus config.PRODUCERS eine
 *      Karte inkl. Stufen-Fortschritt (config.PRODUCER_MILESTONES, Schritt 3.3)
 *   e) Upgrade-Fläche (#upgrades): zwei Gruppen — Klick-Upgrades aus
 *      config.CLICK_UPGRADES und Sorten aus config.SORTEN — je eine Karte mit
 *      Name, Preis und Kauf-Button (Schritt 3.3)
 *
 * @param {HTMLElement} root Container-Element (z. B. document.getElementById('app'))
 * @param {{ onClick: () => void, onBuy: (id: string) => void, onBuyUpgrade?: (id: string) => void }} handlers
 *   Callbacks aus main.js. onBuyUpgrade ist optional; main.js verdrahtet ihn
 *   seit Schritt 3.4. Fehlt er, tut der Klick auf Upgrade-Buttons nichts.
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
    statRow('stat-sale-price', 'Verkaufspreis'),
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

  // e) Upgrade-Fläche (Schritt 3.3): eine Sektion mit zwei Gruppen — beide
  //    Listen kommen aus config, keine hartcodierten Karten.
  const upgrades = el('section', 'upgrades');
  upgrades.id = 'upgrades';
  upgrades.appendChild(el('h2', 'upgrades-title', 'Upgrades'));

  const groups = [
    { title: 'Klick-Upgrades', list: CLICK_UPGRADES },
    { title: 'Sorten', list: SORTEN },
  ];
  for (const group of groups) {
    const groupEl = el('div', 'upgrade-group');
    groupEl.appendChild(el('h3', 'upgrade-group-title', group.title));
    const grid = el('div', 'upgrade-grid');
    for (const upgrade of group.list) {
      grid.appendChild(upgradeCard(upgrade, handlers));
    }
    groupEl.appendChild(grid);
    upgrades.appendChild(groupEl);
  }
  root.appendChild(upgrades);
}

/**
 * Aktualisiert alle Anzeigen aus dem Spielzustand und schaltet die Kaufbuttons
 * frei/gesperrt (grau via CSS :disabled), wenn money unter dem Preis liegt.
 * Zusätzliche Anzeigen (Schritt 3.3):
 *   - Verkaufspreis-Zeile (#stat-sale-price): macht die Sorten-Wirkung sichtbar.
 *   - Stufen-Fortschritt je Produzent (.milestone-badges/.milestone-text).
 *   - Upgrade-Karten: Besitzt-Zustand (.owned + Button «Besitzt», disabled)
 *     bzw. Bezahlbarkeit via money.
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
  // Verkaufspreis (Schritt 3.3): salePrice() aus src/logic — ohne Sorten
  // unverändert 1 $/Blunt, mit je Sorte ×2 (max. 16 $).
  root.querySelector('#stat-sale-price').textContent = formatNumber(salePrice(state)) + ' $/Blunt';

  for (const producer of PRODUCERS) {
    const card = root.querySelector(`.producer-card[data-id="${producer.id}"]`);
    const price = producerPrice(state, producer.id);
    const count = state.producerCounts[producer.id];

    card.querySelector('.producer-count').textContent =
      'Anzahl: ' + formatNumber(count);

    // Stufen-Fortschritt (Schritt 3.3): Badge + Fortschrittstext aus der
    // trivialen milestoneInfo-Ableitung (config.PRODUCER_MILESTONES). Der
    // Fortschrittstext zeigt den Bestand nur, solange eine Schwelle offen ist
    // (also < 50) — formatNumber ist dort nicht nötig.
    const { erreicht, multiplier, naechste } = milestoneInfo(count);
    card.querySelector('.milestone-badges').textContent = erreicht > 0 ? `×${multiplier} ✓` : '';
    card.querySelector('.milestone-text').textContent =
      naechste === undefined
        ? `Alle ×2-Boni erreicht (×${multiplier})`
        : `Nächste ×2 bei ${naechste} Stück: ${count}/${naechste}`;

    const button = card.querySelector('.buy-button');
    button.textContent = 'Kaufen · ' + formatNumber(price) + ' $';
    button.disabled = state.money < price;
  }

  // Upgrade-Karten (Schritt 3.3): Klick-Upgrades UND Sorten aus config.
  // Einmal-Kauf: besessene Karte bekommt .owned, Button disabled + «Besitzt»
  // (auch wenn sie bezahlbar wäre); sonst Bezahlbarkeit via money.
  for (const upgrade of [...CLICK_UPGRADES, ...SORTEN]) {
    const card = root.querySelector(`.upgrade-card[data-id="${upgrade.id}"]`);
    const owned = hasUpgrade(state, upgrade.id);

    card.className = owned ? 'upgrade-card owned' : 'upgrade-card';

    const button = card.querySelector('.buy-button');
    button.disabled = owned || state.money < upgrade.price;
    button.textContent = owned ? 'Besitzt' : 'Kaufen · ' + formatNumber(upgrade.price) + ' $';
  }
}
