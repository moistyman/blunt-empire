// Darstellung von Blunt Empire — DOM-Zugriff NUR in diesem File (und src/main.js),
// niemals in src/logic. Reine Anzeige-Funktionen: keine Spiellogik, ausser
// Aufrufen von producerPrice()/bluntsPerSecond()/salePrice()/hasUpgrade()/
// milestoneMultiplier()/prestigeGain()/canPrestige()/prestigeMultiplier() aus
// src/logic/game.js und dem Auslesen von state/config.
// Events werden nicht hier verdrahtet, sondern kommen von main.js via handlers
// ({ onClick, onBuy, onBuyUpgrade, onPrestige }).

import {
  PRODUCERS,
  PRODUCER_MILESTONES,
  CLICK_UPGRADES,
  SORTEN,
  PRESTIGE_NAME,
  PRESTIGE_BONUS,
  PRESTIGE_DIVISOR,
} from '../logic/config.js';
import {
  producerPrice,
  bluntsPerSecond,
  salePrice,
  hasUpgrade,
  milestoneMultiplier,
  prestigeGain,
  canPrestige,
  prestigeMultiplier,
} from '../logic/game.js';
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

// --- Prestige-Bestaetigungsmodus (Schritt 4.3) --------------------------------
//
// Zustand der zweistufigen Bestaetigung: RUHEZONE (Button «<PRESTIGE_NAME>
// gründen») <-> BESTAETIGUNG (Button «Wirklich zurücksetzen?» + Abbrechen-
// Button). Bewusst eine Modul-Variable und kein DOM-Merkmal: updateUI() wird
// vom Tick alle 250 ms gerufen und darf den Modus NIE einfach zurücksetzen.
// buildUI() setzt ihn beim (Neu-)Bauen auf RUHEZONE, die Klick-Handler schalten
// ihn, updateUI() liest ihn — Rückfall nur bei Klick auf Bestätigen/Abbrechen
// oder wenn Prestige plötzlich nicht mehr möglich ist (updateUI, dort
// kommentiert).

const RUHEZONE = false;
const BESTAETIGUNG = true;
let prestigeBestaetigung = RUHEZONE;

// Text der Aktions-Buttons. «<PRESTIGE_NAME> gründen» leitet den Namen aus
// config.PRESTIGE_NAME ab (keine Hardcodierung); «Wirklich zurücksetzen?» und
// «Abbrechen» sind reine UI-Texte ohne Spielwert-Anteil.
const AKTION_TEXT = `${PRESTIGE_NAME} gründen`;
const BESTAETIGT_TEXT = 'Wirklich zurücksetzen?';
const ABBRECHEN_TEXT = 'Abbrechen';

// Schreibt Button-Text/Klassen für beide Prestige-Buttons. Geteilt zwischen
// buildUI (sofortige Rückmeldung im Klick-Handler) und updateUI (Tick), damit
// beide denselben Zustand produzieren. Der disabled-Zustand kommt bewusst aus
// updateUI (canPrestige braucht state, der Klick-Handler hat keins).
function schreibePrestigeAktionen(button, cancel, bestaetigung) {
  button.textContent = bestaetigung ? BESTAETIGT_TEXT : AKTION_TEXT;
  // Warn-Akzent nur im Bestaetigungsmodus (CSS: .prestige-button.warn).
  button.className = bestaetigung ? 'prestige-button warn' : 'prestige-button';
  // Abbrechen-Button existiert im DOM immer; sichtbar nur im Bestaetigungs-
  //modus (CSS: .hidden).
  cancel.className = bestaetigung ? 'prestige-cancel' : 'prestige-cancel hidden';
}

// Prozent-Einnahmen-Bonus aus dem Ruf: PRESTIGE_BONUS ist ein Anteil (0.1 =
// +10 % pro Punkt gem. SPIEL.md), ×100 macht daraus den Prozentwert für die
// Anzeige (reputation 2 -> 20). Triviale Anzeige-Ableitung aus config —
// die spielende Formel selbst steht in game.js (prestigeMultiplier).
function rufProzent(reputation) {
  return reputation * PRESTIGE_BONUS * 100;
}

/**
 * lifetimeMoney-Schwellwert für den NÄCHSTEN +1-Rufpunkt (Schritt 4.6,
 * Review-Befund 1). Reine Anzeige-Ableitung aus state.reputation +
 * config.PRESTIGE_DIVISOR — die spielende sqrt-Formel steht in game.js
 * (prestigeGain) und wird hier bewusst NICHT nachgebaut.
 *
 * Herleitung: prestigeGain = floor(sqrt(lifetime / Divisor)) - reputation
 * wird >= 1, sobald sqrt(lifetime / Divisor) >= reputation + 1, also
 * lifetime >= (reputation + 1)^2 * Divisor (einmaliges Quadrieren + Mal —
 * keine Formel-Duplikation, nur die Umstellung der Ungleichung).
 * Beispiel: reputation 0 -> 1^2 * 1M = 1M (wie bisher), reputation 2 ->
 * 3^2 * 1M = 9M. Vor dem Fix war der Text starr auf 1M — direkt nach einem
 * Prestige (lifetime schon >= 1M, Gain 0) widersprüchlich.
 */
function naechsteRufSchwelle(reputation) {
  return (reputation + 1) ** 2 * PRESTIGE_DIVISOR;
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
 *      Tick leert), Produktion (#stat-rate), Verkaufspreis (#stat-sale-price —
 *      seit Schritt 4.3 der EFFETTIVE Preis salePrice × prestigeMultiplier,
 *      plus Hinweis-Span #stat-sale-hint bei reputation > 0)
 *   d) Produzenten-Liste (#producers): pro Eintrag aus config.PRODUCERS eine
 *      Karte inkl. Stufen-Fortschritt (config.PRODUCER_MILESTONES, Schritt 3.3)
 *   e) Upgrade-Fläche (#upgrades): zwei Gruppen — Klick-Upgrades aus
 *      config.CLICK_UPGRADES und Sorten aus config.SORTEN — je eine Karte mit
 *      Name, Preis und Kauf-Button (Schritt 3.3)
 *   f) Prestige-Bereich (#prestige, Schritt 4.3): Titel aus
 *      config.PRESTIGE_NAME, Ruf-Anzeige (#prestige-ruf), Gewinn-Vorschau bzw.
 *      Hinweistext (#prestige-preview) und die zweistufige Aktion —
 *      Bestätigen-Button (#prestige-button) plus Abbrechen-Button
 *      (#prestige-cancel, standardmässig versteckt via .hidden). Die Texte
 *      kommen aus updateUI, hier stehen nur Struktur und Anker.
 *
 * @param {HTMLElement} root Container-Element (z. B. document.getElementById('app'))
 * @param {{ onClick: () => void, onBuy: (id: string) => void, onBuyUpgrade?: (id: string) => void, onPrestige?: () => void }} handlers
 *   Callbacks aus main.js. onBuyUpgrade und onPrestige sind optional; main.js
 *   verdrahtet onPrestige erst in Schritt 4.4. Fehlt ein Handler, tut der
 *   Klick nichts (kein Throw).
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
  // Verkaufspreis-Zeile bekommt zusaetzlich einen Hinweis-Span fuer den
  // Prestige-Bonus (Schritt 4.3) — Text/Sichtbarkeit setzt updateUI (nur bei
  // reputation > 0 sichtbar, sonst .hidden).
  const salePriceRow = statRow('stat-sale-price', 'Verkaufspreis');
  const saleHint = el('span', 'stat-hint hidden', '');
  saleHint.id = 'stat-sale-hint';
  salePriceRow.appendChild(saleHint);

  const stats = el('section', 'stats');
  stats.append(
    statRow('stat-money', 'Geld'),
    statRow('stat-blunts', 'Blunts gedreht'),
    statRow('stat-rate', 'Produktion'),
    salePriceRow,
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

  // f) Prestige-Bereich «Neue Stadt» (Schritt 4.3). Ein Neuaufbau der UI
  //    setzt den Bestaetigungsmodus zurueck (frischer Spielstand der Ansicht).
  prestigeBestaetigung = RUHEZONE;

  const prestige = el('section', 'prestige');
  prestige.id = 'prestige';
  prestige.appendChild(el('h2', 'prestige-title', PRESTIGE_NAME));

  // Anker fuer updateUI: Ruf-Anzeige und Gewinn-Vorschau/Hinweis.
  const rufAnzeige = el('p', 'prestige-ruf', '');
  rufAnzeige.id = 'prestige-ruf';
  prestige.appendChild(rufAnzeige);

  const vorschau = el('p', 'prestige-preview', '');
  vorschau.id = 'prestige-preview';
  prestige.appendChild(vorschau);

  // Zweistufige Aktion (PLAN-Entscheidung, kein window.confirm — mobil
  // unzuerraetlich): Variante «zwei Buttons» — der Haupt-Button wechselt im
  // Bestaetigungsmodus von «<PRESTIGE_NAME> gründen» zu «Wirklich
  // zuruecksetzen?» (Warn-Akzent via .warn), daneben erscheint ein neutraler
  // Abbrechen-Button (im DOM immer vorhanden, sichtbar via Klassen-Toggle).
  const aktionen = el('div', 'prestige-actions');

  const prestigeButton = el('button', 'prestige-button', AKTION_TEXT);
  prestigeButton.type = 'button';
  prestigeButton.id = 'prestige-button';
  prestigeButton.disabled = true; // Start gesperrt: updateUI schaltet frei (canPrestige)

  const prestigeCancel = el('button', 'prestige-cancel hidden', ABBRECHEN_TEXT);
  prestigeCancel.type = 'button';
  prestigeCancel.id = 'prestige-cancel';

  prestigeButton.addEventListener('click', () => {
    // Doppelte Absicherung: ein disabled-Button feuert im Browser ohnehin
    // kein click — der Check faengt den Stub-Testfall und alle Pfade ab, in
    // denen updateUI noch nicht lief.
    if (prestigeButton.disabled) {
      return;
    }
    if (prestigeBestaetigung === RUHEZONE) {
      // Erster Klick (nur im Ruhezustand, Button war aktiv): in den
      // Bestaetigungsmodus WECHSELN — noch KEIN Prestige.
      prestigeBestaetigung = BESTAETIGUNG;
    } else {
      // Zweiter Klick = Bestaetigen: Handler aufrufen (optional wie
      // onBuyUpgrade —?.(): fehlt er, passiert nichts, kein Throw) und
      // zurueck in den Ruhezustand.
      handlers.onPrestige?.();
      prestigeBestaetigung = RUHEZONE;
    }
    // DOM sofort nachziehen statt auf den naechsten Tick (<= 250 ms) zu
    // warten — Feedback bei jedem Klick.
    schreibePrestigeAktionen(prestigeButton, prestigeCancel, prestigeBestaetigung);
  });

  prestigeCancel.addEventListener('click', () => {
    // Abbrechen: zurueck in den Ruhezustand, onPrestige wird NIEMALS
    // aufgerufen (die Aktion ist damit verworfen).
    prestigeBestaetigung = RUHEZONE;
    schreibePrestigeAktionen(prestigeButton, prestigeCancel, RUHEZONE);
  });

  aktionen.appendChild(prestigeButton);
  aktionen.appendChild(prestigeCancel);

  prestige.appendChild(aktionen);
  root.appendChild(prestige);
}

/**
 * Aktualisiert alle Anzeigen aus dem Spielzustand und schaltet die Kaufbuttons
 * frei/gesperrt (grau via CSS :disabled), wenn money unter dem Preis liegt.
 * Zusätzliche Anzeigen (Schritt 3.3):
 *   - Verkaufspreis-Zeile (#stat-sale-price): macht die Sorten-Wirkung sichtbar.
 *   - Stufen-Fortschritt je Produzent (.milestone-badges/.milestone-text).
 *   - Upgrade-Karten: Besitzt-Zustand (.owned + Button «Besitzt», disabled)
 *     bzw. Bezahlbarkeit via money.
 * Prestige (Schritt 4.3):
 *   - Verkaufspreis-Zeile zeigt den EFFETTIVEN Preis (salePrice ×
 *     prestigeMultiplier, beide aus src/logic) plus Hinweis-Span
 *     (#stat-sale-hint) bei reputation > 0.
 *   - Prestige-Bereich (#prestige): Ruf-Anzeige (#prestige-ruf),
 *     Gewinn-Vorschau/Hinweis (#prestige-preview) und die zweistufige Aktion
 *     (#prestige-button/#prestige-cancel). Der Bestaetigungsmodus lebt in der
 *     Modul-Variable prestigeBestaetigung und wird von hier NUR gelesen —
 *     zurueckgesetzt wird er nie durch einen Tick, sondern nur durch Klick
 *     (Bestaetigen/Abbrechen, siehe buildUI) oder wenn prestige nicht mehr
 *     möglich ist (canPrestige false).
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
  // Verkaufspreis (Schritt 4.3): der EFFETTIVE Preis ist salePrice(state) ×
  // prestigeMultiplier(state) — beide Funktionen aus src/logic/game.js (keine
  // UI-Formel). salePrice allein waere nur der Sorten-Preis; der Prestige-
  // Bonus (+10 %/Punkt) kommt aus prestigeMultiplier. Bei reputation 0 ist der
  // Multiplikator 1 -> Anzeige unverändert zu Schritt 3.3.
  const effektiverPreis = salePrice(state) * prestigeMultiplier(state);
  root.querySelector('#stat-sale-price').textContent = formatNumber(effektiverPreis) + ' $/Blunt';

  // Hinweis auf den Ruf-Bonus in der Verkaufspreis-Zeile — nur bei Ruf > 0
  // sichtbar (sonst .hidden). Gleicher Prozentwert wie die Ruf-Anzeige unten.
  const saleHint = root.querySelector('#stat-sale-hint');
  if (state.reputation > 0) {
    saleHint.textContent = `inkl. +${formatNumber(rufProzent(state.reputation))} % Ruf`;
    saleHint.className = 'stat-hint';
  } else {
    saleHint.textContent = '';
    saleHint.className = 'stat-hint hidden';
  }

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

  // Prestige-Bereich (Schritt 4.3): Ruf-Anzeige, Gewinn-Vorschau/Hinweis und
  // die zweistufige Aktion. Der Bestaetigungsmodus (Modul-Variable
  // prestigeBestaetigung) wird HIER NUR GELESEN — ein Tick darf ihn nicht
  // zurücksetzen. Einzige automatische Rückfallregel: wird Prestige plötzlich
  // nicht mehr möglich (canPrestige false, z. B. direkt nach einem Prestige),
  // geht die Ansicht in den Ruhezustand zurück.
  const gain = prestigeGain(state);
  const prestigeMoeglich = canPrestige(state);
  if (prestigeBestaetigung === BESTAETIGUNG && !prestigeMoeglich) {
    prestigeBestaetigung = RUHEZONE;
  }

  // Ruf-Anzeige: «Ruf: X · +Y % Einnahmen» — X = state.reputation, Y aus
  // config.PRESTIGE_BONUS abgeleitet (rufProzent). Bei reputation 0 bleibt die
  // Zeile sichtbar: «Ruf: 0 · +0 % Einnahmen».
  root.querySelector('#prestige-ruf').textContent =
    `Ruf: ${formatNumber(state.reputation)} · +${formatNumber(rufProzent(state.reputation))} % Einnahmen`;

  // Gewinn-Vorschau bei Gewinn >= 1, sonst dezenter Hinweistext: der
  // Schwellwert wird aus state.reputation abgeleitet (naechsteRufSchwelle,
  // dortige Herleitung) + config.PRESTIGE_DIVISOR (formatNumber liefert das
  // Kurzformat «9M») — keine hartcodierte Zahl. Bei reputation 0 bleibt es
  // 1M wie bisher; nach einem Prestige (lifetime schon >= 1M, Gain 0) zeigt
  // der Text den tatsächlichen nächsten Schwellwert statt eines starren 1M.
  const vorschau = root.querySelector('#prestige-preview');
  vorschau.textContent = prestigeMoeglich
    ? `Beim Neustart: +${formatNumber(gain)} Ruf`
    : `Verdiene insgesamt ${formatNumber(naechsteRufSchwelle(state.reputation))} $ Einnahmen für den nächsten Rufpunkt`;

  // Aktions-Buttons: Text/Klassen wie im Klick-Handler (geteilter Helfer),
  // disabled nur im RUHEZONE-Modus und nur wenn Prestige nicht möglich ist —
  // im Bestaetigungsmodus muss «Wirklich zurücksetzen?» immer klickbar
  // bleiben.
  const prestigeButton = root.querySelector('#prestige-button');
  const prestigeCancel = root.querySelector('#prestige-cancel');
  schreibePrestigeAktionen(prestigeButton, prestigeCancel, prestigeBestaetigung);
  prestigeButton.disabled = prestigeBestaetigung === RUHEZONE && !prestigeMoeglich;
}
