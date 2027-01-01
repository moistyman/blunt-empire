// Darstellung von Blunt Empire — DOM-Zugriff NUR in diesem File (und src/main.js),
// niemals in src/logic. Reine Anzeige-Funktionen: keine Spiellogik, ausser
// Aufrufen von producerPrice()/bluntsPerSecond()/salePrice()/hasUpgrade()/
// milestoneMultiplier()/prestigeGain()/canPrestige()/prestigeMultiplier() aus
// src/logic/game.js, isUnlocked() aus src/logic/achievements.js und dem
// Auslesen von state/config.
// Events werden nicht hier verdrahtet, sondern kommen von main.js via handlers
// ({ onClick, onBuy, onBuyUpgrade, onPrestige }).
// Schritt 5.3: zusaetzlich Toast-System (zeigeToast) + Erfolge-Panel; main.js
// entscheidet WAS angezeigt wird (checkAchievements, Offline-Differenz) und
// reicht fertigen Text oder ids hierher.
// Schritt 5.4: Klassen-Toggles fuer die CSS-Animationen (styles.css, nur
// transform/opacity): Klick-Puls (.pulsed), Stat-Pop (.pop) und Toast-
// Slide-in (.toast-enter) — Mechanismus siehe «pulsieren» unten.

import {
  PRODUCERS,
  PRODUCER_MILESTONES,
  CLICK_UPGRADES,
  SORTEN,
  PRESTIGE_NAME,
  PRESTIGE_BONUS,
  PRESTIGE_DIVISOR,
  ACHIEVEMENTS,
  PURCHASE_EPSILON,
} from '../logic/config.js';
import {
  producerPrice,
  bluntsPerSecond,
  salePrice,
  hasUpgrade,
  erreichteStufen,
  clickPower,
  milestoneMultiplier,
  prestigeGain,
  canPrestige,
  prestigeMultiplier,
} from '../logic/game.js';
import { isUnlocked } from '../logic/achievements.js';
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

// M1-Kosmetik (Schritt 5.6): «Blunt»/«Blunts» korrekt Ein-/Mehrzahl —
// entscheidet am ANZEIGE-TEXT (formatNumber), nicht am Rohwert: sind 1 und
// «1» als Anzeige identisch, soll auch die Einheit im Singular stehen
// («1 Blunt/s», «1 Blunt/Klick»). Reine Anzeige-Ableitung, keine Logik;
// gilt fuer die Produktions-Rate («…/s») und die Klickstaerke («…/Klick»).
function bluntsText(menge) {
  const anzeige = formatNumber(menge);
  return `${anzeige} Blunt${anzeige === '1' ? '' : 's'}`;
}

// Verfall-Warnung (Schritt 5.8, Review-Befund 2 zu N42): dieselbe
// Anzeigetext-Regel wie bluntsText (formatNumber(menge) === '1' -> Singular),
// aber als ganzer Satz mit korrekter Grammatik (Adjektivendung + Verb):
// «1 unverkaufter Blunt verfällt.» vs. «2 unverkaufte Blunts verfallen.» bzw.
// «1.5K unverkaufte Blunts verfallen.» (Kurzformat bleibt Plural). Eigener
// Helfer statt zweitem Parameter, weil sich hier NICHT nur die Einheit,
// sondern auch Adjektiv und Verb mit ändern — die bestehenden Nutzer von
// bluntsText («…/s», «…/Klick») bleiben unverändert.
function verfallSatz(menge) {
  const anzeige = formatNumber(menge);
  return anzeige === '1'
    ? `${anzeige} unverkaufter Blunt verfällt.`
    : `${anzeige} unverkaufte Blunts verfallen.`;
}

// Kauf-Button-Guard (Schritt 5.8, Review-Befund 1): deckungsgleich zum
// Float-Safe-Guard der Kauf-Checks in src/logic/game.js (buy()/buyUpgrade():
// `money + PURCHASE_EPSILON >= Preis`). Ohne denselben Epsilon bliebe der
// Button im Float-Restfall (z. B. money 9.999999999999998 bei Preis 10)
// disabled, obwohl die Logik den Kauf erlauben würde — UI-Guard und
// Logik-Check müssen übereinstimmen (PLAN.md 5.8).
function kaufbar(money, price) {
  return money + PURCHASE_EPSILON >= price;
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

// --- Klick-Puls + Stat-Pop (Schritt 5.4) ----------------------------------------
//
// Restart-Mechanismus fuer die CSS-Keyframe-Animationen (styles.css:
// klick-puls / stat-pop — nur transform/opacity): Remove/Add-Reflow-Trick.
// Klasse entfernen, Reflow erzwingen (offsetWidth lesen — im Browser
// noetig, damit der Browser die Entfernung als Stilchange sieht; im
// Test-Stub ist der Wert undefiniert, ein harmloses No-op), Klasse wieder
// setzen. Dadurch startet die Animation auch bei schnellen Folge-Klicks
// bzw. Folge-Aenderungen NEU — ohne animationend-Listener und ohne
// zusaetzliche Timer (der bestehende Toast-Timer bleibt der einzige).
// Der Klick-Handler-Vertrag (handlers.onClick) bleibt unveraendert:
// pulsieren ist reine Darstellung.

const PULS_KLASSE = 'pulsed'; // CSS: .click-area.pulsed (Klick-Puls)
const POP_KLASSE = 'pop';     // CSS: .stat-value.pop (Stat-Pop)

function pulsieren(node, klasse) {
  // 1) Klasse entfernen …
  node.className = node.className
    .split(/\s+/)
    .filter((teil) => teil && teil !== klasse)
    .join(' ');
  // 2) … Reflow erzwingen …
  void node.offsetWidth;
  // 3) … wieder setzen -> Animation startet neu.
  node.className = [...node.className.split(/\s+/).filter(Boolean), klasse].join(' ');
}

// --- Stat-Pop-Merkliste (Schritt 5.4) --------------------------------------------
//
// updateUI merkt sich den letzten angezeigten Text je Stat-Wert-Knoten
// (Modul-State, Muster wie prestigeBestaetigung/toastQueue): Knoten-id ->
// angezeigter Text. Die Pop-Klasse wird NUR bei echter Aenderung dieses
// Textes gesetzt — bleibt der Wert ueber mehrere Ticks gleich (z. B. rate
// ohne Produzenten), pulst nichts. buildUI leert die Map (Isolation wie
// prestigeBestaetigung/Toast-Queue): der erste updateUI nach einem Neubau
// nimmt nur auf, pulst aber nicht.
const gemerkteStatTexte = new Map();

function setzeStatText(wertKnoten, text) {
  const vorherigerText = gemerkteStatTexte.get(wertKnoten.id);
  wertKnoten.textContent = text;
  if (vorherigerText !== undefined && vorherigerText !== text) {
    pulsieren(wertKnoten, POP_KLASSE);
  }
  gemerkteStatTexte.set(wertKnoten.id, text);
}

// --- Toast-System (Schritt 5.3) ------------------------------------------------
//
// Warteschlange (neuester zuerst) fuer Kurz-Meldungen, geteilt fuer
// Erfolgs-Freischaltungen UND Offline-Ertrag (PLAN.md, Meilenstein 5). Jeder
// Toast verschwindet automatisch nach TOAST_DAUER_MS (~4 s); mehrere Toasts
// werden gestapelt. Die Queue ist eine Modul-Variable (Muster wie
// prestigeBestaetigung): updateUI rendert sie NICHT — der Tick darf offene
// Toasts nie wegrendern. buildUI setzt die Queue zurueck (Isolation, wie
// prestigeBestaetigung) und loescht alte Timer.
//
// Timer-Injektion (Test-Hook): Auto-Verschwinden nutzt toastSetTimeoutFn/
// toastClearTimeoutFn — standardmaessig die globalen setTimeout/clearTimeout.
// Tests ersetzen sie via konfiguriereToastTimer() durch Fake-Timer und
// schreiben die «Zeit» selbst vor: node --test wartet KEINE 4 s pro Test.

// UI-Timing, bewusst KEIN Spielwert aus config.js (Analogie: das
// Autosave-Intervall in main.js, Schritt 2.3).
const TOAST_DAUER_MS = 4000;

let toastSetTimeoutFn = setTimeout;
let toastClearTimeoutFn = clearTimeout;

// Neuester zuerst: [{ text, timer }]. Der Timer-Handler entfernt seinen
// Eintrag per Referenz (indexOf-Guard: ein bereits durch buildUI-Reset
// entfernen Eintrag darf keinen falschen Treffer loeschen).
const toastQueue = [];
let toastContainer = null;

/**
 * Test-Hook (Schritt 5.3): ersetzt die Timer-Funktionen, mit denen Toasts
 * auto-verschwinden lassen. Ohne Argument (bzw. nicht-funktionale Werte) gilt
 * wieder der globale Standard. main.js ruft das NIE auf — Production laeuft
 * immer mit den echten Timern.
 *
 * @param {{ setTimeout?: Function, clearTimeout?: Function }} [timer]
 */
export function konfiguriereToastTimer(timer = {}) {
  toastSetTimeoutFn = typeof timer.setTimeout === 'function' ? timer.setTimeout : globalThis.setTimeout;
  toastClearTimeoutFn = typeof timer.clearTimeout === 'function' ? timer.clearTimeout : globalThis.clearTimeout;
}

// Spiegelt die Queue in den Container: kompletter Neuaufbau (vereinfacht und
// stub-freundlich — der Fake-DOM kennt kein removeChild). DOM-Reihenfolge =
// Queue-Reihenfolge = neuester zuerst.
// Schritt 5.4: Der Slide-in (.toast-enter, styles.css) geht NUR frische
// Toasts — jeder Eintrag merkt sich sein einmaliges Eingeblendet-Sein, damit
// ein Neuaufbau des Stapels (z. B. beim Entfernen eines Toasts) bereits
// sichtbare Toasts NICHT erneut einblenden laesst.
function renderToasts() {
  if (!toastContainer) return;
  toastContainer.textContent = '';
  for (const eintrag of toastQueue) {
    const knoten = el('div', eintrag.eingeblendet ? 'toast' : 'toast toast-enter', eintrag.text);
    eintrag.eingeblendet = true;
    toastContainer.appendChild(knoten);
  }
}

/**
 * Reicht einen Text in die Toast-Warteschlange (neuester zuerst) und startet
 * den Auto-Verschwinden-Timer (~4 s). Wird von main.js aufgerufen — beim
 * Laden (Erfolge + Offline-Toast) und im Tick (neue Erfolge). Wirkt nur auf
 * eine gebaute UI (buildUI lief): ohne Container wird der Toast verworfen
 * (kein Crash) — main.js verdrahtet die Aufrufe bewusst erst nach buildUI.
 *
 * @param {string} text Anzeigetext (fertige Meldung aus main.js)
 */
export function zeigeToast(text) {
  if (!toastContainer) return;
  const eintrag = { text, timer: null, eingeblendet: false };
  eintrag.timer = toastSetTimeoutFn(() => {
    const idx = toastQueue.indexOf(eintrag);
    if (idx !== -1) toastQueue.splice(idx, 1);
    renderToasts();
  }, TOAST_DAUER_MS);
  toastQueue.unshift(eintrag);
  renderToasts();
}

/**
 * Toast-Text fuer einen neu freigeschalteten Erfolg (Schritt 5.3): Name aus
 * config.ACHIEVEMENTS (Reihenfolge/Anzahl der Liste bleiben datengetrieben —
 * keine Hardcodierung). Unbekannte id faellt defensiv auf die id zurueck,
 * statt zu crashen.
 *
 * @param {string} id Erfolgs-id aus dem Rueckgabewert von checkAchievements()
 * @returns {string}
 */
export function erfolgToastText(id) {
  const eintrag = ACHIEVEMENTS.find((achievement) => achievement.id === id);
  return `Erfolg freigeschaltet: ${eintrag ? eintrag.name : id}`;
}

/**
 * Offline-Toast-Text (Schritt 5.3): lifetimeMoney VOR und NACH applyOffline
 * vergleichen (Differenz = Offline-Erloes, DESIGN-Entscheidung aus PLAN.md —
 * keine API-Aenderung an save.js noetig). Differenz > 0 -> «Waehrend du weg
 * warst: +X $» (X via formatNumber); Differenz 0 (oder weniger) -> null, und
 * main.js zeigt DANN KEINEN Toast.
 *
 * @param {number} verdientVor lifetimeMoney vor applyOffline
 * @param {number} verdientNach lifetimeMoney nach applyOffline
 * @returns {string|null} Toast-Text oder null (kein Toast)
 */
export function offlineToastText(verdientVor, verdientNach) {
  const differenz = verdientNach - verdientVor;
  return differenz > 0 ? `Während du weg warst: +${formatNumber(differenz)} $` : null;
}

/**
 * Triviale Ableitung NUR für die Anzeige (Schritt 3.3, bewusst KEINE
 * Spiellogik): wie viele Stufen hat der Bestand erreicht (für den
 * Fortschritts-Text)? Seit Schritt 5.6 (N32-Umnahme) kommt die Stufen-Zählung
 * NICHT mehr aus einer hier duplizierten Filter-Logik über
 * config.PRODUCER_MILESTONES, sondern aus dem Export erreichteStufen() aus
 * src/logic/game.js — dieselbe Quelle wie milestoneMultiplier()/
 * bluntsPerSecond(), kein Divergenz-Risiko. Der Multiplikator kommt aus
 * milestoneMultiplier(), die nächste Schwelle (Anzeige-Reihenfolge) aus
 * config.PRODUCER_MILESTONES. Die Rate selbst kommt unverändert aus
 * bluntsPerSecond().
 */
function milestoneInfo(count) {
  const erreicht = erreichteStufen(count);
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
  // M1 (Schritt 5.6): Ein-/Mehrzahl via bluntsText — die Basisrate der Karte
  // kommt unverändert aus config (producer.bluntsPerSecond).
  meta.appendChild(el('span', 'producer-rate', bluntsText(producer.bluntsPerSecond) + '/s'));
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
 *      Tick leert), Produktion (#stat-rate), Klickstärke (#stat-click-power,
 *      Schritt 5.6/N33 — clickPower() aus src/logic) und Verkaufspreis
 *      (#stat-sale-price — seit Schritt 4.3 der EFFETTIVE Preis
 *      salePrice × prestigeMultiplier, plus Hinweis-Span #stat-sale-hint bei
 *      reputation > 0)
 *   d) Produzenten-Liste (#producers): pro Eintrag aus config.PRODUCERS eine
 *      Karte inkl. Stufen-Fortschritt (config.PRODUCER_MILESTONES, Schritt 3.3)
 *   e) Upgrade-Fläche (#upgrades): zwei Gruppen — Klick-Upgrades aus
 *      config.CLICK_UPGRADES und Sorten aus config.SORTEN — je eine Karte mit
 *      Name, Preis und Kauf-Button (Schritt 3.3)
 *   f) Prestige-Bereich (#prestige, Schritt 4.3): Titel aus
 *      config.PRESTIGE_NAME, Ruf-Anzeige (#prestige-ruf), Gewinn-Vorschau bzw.
 *      Hinweistext (#prestige-preview), Verfall-Warnung (#prestige-verfall,
 *      Schritt 5.6/N42 — im Bestaetigungsmodus bei Reservoir > 0) und die
 *      zweistufige Aktion — Bestätigen-Button (#prestige-button) plus
 *      Abbrechen-Button (#prestige-cancel, standardmässig versteckt via
 *      .hidden). Die Texte kommen aus updateUI, hier stehen nur Struktur und
 *      Anker.
 *   g) Erfolge-Panel (#achievements, Schritt 5.3): Überschrift
 *      (#achievements-title, Text «Erfolge X/Y» setzt updateUI) plus Liste
 *      (#achievements-list) — eine Zeile pro Eintrag aus config.ACHIEVEMENTS
 *      (keine hartcodierte Anzahl) mit ✓-Anker, Name und desc aus der Config.
 *   h) Toast-Container (#toast-container, Schritt 5.3): Anker für die
 *      Toast-Warteschlange (zeigeToast); Einträge rendert zeigeToast selbst,
 *      nicht updateUI.
 *
 * Ein Neuaufbau setzt DREI Modul-Zustände zurück (Isolation): den
 * Prestige-Bestätigungsmodus, die Toast-Warteschlange (inkl. offener
 * Timer) und die Stat-Pop-Merkliste (gemerkteStatTexte, Schritt 5.4) — wie
 * prestigeBestaetigung darf auch der Toast-Zustand keinen Neubau
 * überleben; die Merkliste startet frisch (der erste updateUI nach einem
 * Neubau nimmt nur auf, pulst nicht).
 *
 * @param {HTMLElement} root Container-Element (z. B. document.getElementById('app'))
 * @param {{ onClick: () => void, onBuy: (id: string) => void, onBuyUpgrade?: (id: string) => void, onPrestige?: () => void }} handlers
 *   Callbacks aus main.js. onBuyUpgrade und onPrestige sind optional; main.js
 *   verdrahtet onPrestige erst in Schritt 4.4. Fehlt ein Handler, tut der
 *   Klick nichts (kein Throw).
 */
export function buildUI(root, handlers) {
  // Leert den Container: index.html#app ist von Anfang an leer — das Leeren
  // dient dem Neuaufbau (altes UI entfernen), nicht einem Placeholder.
  root.textContent = '';

  // a) Kopfbereich
  const header = el('header', 'app-header');
  header.appendChild(el('h1', 'app-title', 'Blunt Empire'));
  root.appendChild(header);

  // b) Grosser Klick-Bereich (button = nativ bedienbar, Touch-Target gross)
  const clickArea = el('button', 'click-area', '🌿');
  clickArea.type = 'button';
  clickArea.id = 'click-area';
  clickArea.addEventListener('click', () => {
    // Klick-Puls (Schritt 5.4): reine CSS-Animation via Klasse (Remove/Add-
    // Reflow-Start, siehe pulsieren) — VOR dem Handler, damit das Feedback
    // unabhaengig vom Handler-Erfolg kommt. Der Vertrag von handlers.onClick
    // bleibt unveraendert (gleiche Signatur, ein Aufruf pro Klick).
    pulsieren(clickArea, PULS_KLASSE);
    handlers.onClick();
  });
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
  // Klickstaerke-Zeile (Schritt 5.6, N33): macht clickPower() (Klick-Upgrades)
  // sichtbar — Anker #stat-click-power, Text setzt updateUI.
  stats.append(
    statRow('stat-money', 'Geld'),
    statRow('stat-blunts', 'Blunts gedreht'),
    statRow('stat-rate', 'Produktion'),
    statRow('stat-click-power', 'Klickstärke'),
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

  // Stat-Pop-Merkliste zuruecksetzen (Schritt 5.4, Isolation wie der
  // Bestaetigungsmodus oben und die Toast-Queue unten): ein Neubau startet
  // mit frischer Aufnahme — der erste updateUI pulst nicht.
  gemerkteStatTexte.clear();

  // Toast-Reset (Schritt 5.3, Isolation wie prestigeBestaetigung): ein
  // Neubau verwirft die alte Warteschlange UND loescht deren offene
  // Auto-Verschwinden-Timer — sonst koennten alte Timer auf den neuen
  // Container rendern bzw. fremde Einträge fassen.
  for (const eintrag of toastQueue) {
    toastClearTimeoutFn(eintrag.timer);
  }
  toastQueue.length = 0;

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

  // Verfall-Warnung (Schritt 5.6, N42): im Bestaetigungsmodus sichtbar, wenn
  // noch unverkaufte Blunts im Reservoir liegen — prestige() setzt state.blunts
  // auf 0, OHNE zu verkaufen (DESIGN-Entscheidung: Warnung, KEIN Auto-Verkauf).
  // Struktur + Anker hier (standardmaessig versteckt via .hidden), Text und
  // Sichtbarkeit setzt updateUI (liest prestigeBestaetigung + state.blunts).
  const verfall = el('p', 'prestige-verfall hidden', '');
  verfall.id = 'prestige-verfall';
  prestige.appendChild(verfall);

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

  // g) Erfolge-Panel (Schritt 5.3): eine Zeile pro Eintrag aus
  //    config.ACHIEVEMENTS — keine hartcodierte Anzahl, Name/desc aus der
  //    Config (Reihenfolge = Config-Reihenfolge). Der Freischalt-Zustand
  //    (✓ + .unlocked/.locked-Klassen) kommt aus updateUI; hier stehen nur
  //    Struktur und Anker (Muster wie die Prestige-Texte).
  const achievements = el('section', 'achievements');
  achievements.id = 'achievements';

  const achievementsTitel = el('h2', 'achievements-title', '');
  achievementsTitel.id = 'achievements-title';
  achievements.appendChild(achievementsTitel);

  const achievementsListe = el('ul', 'achievements-list');
  achievementsListe.id = 'achievements-list';
  for (const achievement of ACHIEVEMENTS) {
    const eintrag = el('li', 'achievement locked'); // Start gesperrt; updateUI schaltet um
    eintrag.dataset.id = achievement.id;
    eintrag.appendChild(el('span', 'achievement-check', ''));
    eintrag.appendChild(el('span', 'achievement-name', achievement.name));
    eintrag.appendChild(el('span', 'achievement-desc', achievement.desc));
    achievementsListe.appendChild(eintrag);
  }
  achievements.appendChild(achievementsListe);
  root.appendChild(achievements);

  // h) Toast-Container (Schritt 5.3): leerer Anker — die Warteschlange
  //    rendert zeigeToast direkt in diesen Container.
  toastContainer = el('div', 'toast-container');
  toastContainer.id = 'toast-container';
  root.appendChild(toastContainer);
}

/**
 * Aktualisiert alle Anzeigen aus dem Spielzustand und schaltet die Kaufbuttons
 * frei/gesperrt (grau via CSS :disabled), wenn money + PURCHASE_EPSILON unter
 * dem Preis liegt (kaufbar(), Schritt 5.8 — deckungsgleich zum Check in
 * buy()/buyUpgrade(), src/logic/game.js).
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
 *     Gewinn-Vorschau/Hinweis (#prestige-preview), Verfall-Warnung
 *     (#prestige-verfall, Schritt 5.6/N42: nur im Bestaetigungsmodus bei
 *     Reservoir > 0) und die zweistufige Aktion
 *     (#prestige-button/#prestige-cancel). Der Bestaetigungsmodus lebt in der
 *     Modul-Variable prestigeBestaetigung und wird von hier NUR gelesen —
 *     zurueckgesetzt wird er nie durch einen Tick, sondern nur durch Klick
 *     (Bestaetigen/Abbrechen, siehe buildUI) oder wenn prestige nicht mehr
 *     möglich ist (canPrestige false).
 * Erfolge (Schritt 5.3):
 *   - Überschrift #achievements-title («Erfolge X/Y», Y aus
 *     config.ACHIEVEMENTS.length) und je Eintrag ✓/.unlocked vs. .locked —
 *     Status nur aus isUnlocked(state, id), keine Freischalt-Logik hier.
 * Toasts (Schritt 5.3):
 *   - werden von hier NICHT gerendert — zeigeToast owns den
 *     #toast-container-Inhalt, damit der Tick offene Toasts nicht wegrendert.
 * Stats (Schritt 5.4, erweitert 5.6):
 *   - die funf .stat-value-Knoten (Geld, Blunts gedreht, Produktion,
 *     Klickstaerke, Verkaufspreis) laufen durch setzeStatText: Text wie
 *     bisher, PLUS Pop-Klasse (.pop, CSS-Animation stat-pop) nur bei
 *     ECHTER Aenderung des angezeigten Textes gegen die gemerkteStatTexte-
 *     Liste (Modul-State, von buildUI zurueckgesetzt) — derselbe Wert
 *     ueber mehrere Ticks pulst nicht.
 *   - N33 (Schritt 5.6): neue Zeile #stat-click-power zeigt clickPower() aus
 *     src/logic/game.js (formatiert, Einheit «/Klick»).
 *   - M1 (Schritt 5.6): die Rate-Anzeigen («…/s», «…/Klick») nutzen
 *     bluntsText() — korrekte Ein-/Mehrzahl («1 Blunt/s»), entschieden am
 *     Anzeigetext; auch der producer-rate-Text in producerCard() zieht mit.
 *
 * @param {HTMLElement} root Container-Element (wie bei buildUI)
 * @param {object} state Spielzustand aus src/logic/state.js
 */
export function updateUI(root, state) {
  // Stats (Schritt 5.4): Text wie bisher, aber ueber setzeStatText — die
  // Pop-Klasse (.pop) kommt NUR bei echter Aenderung des angezeigten Textes.
  setzeStatText(root.querySelector('#stat-money'), formatNumber(state.money) + ' $');
  // Kumulativer Zähler statt Reservoir: state.blunts wird jeden Tick auf 0
  // gesetzt (Auto-Verkauf) und würde flackern — Anzeige ist state.bluntsTotal.
  setzeStatText(root.querySelector('#stat-blunts'), formatNumber(state.bluntsTotal));
  // M1 (Schritt 5.6): Ein-/Mehrzahl via bluntsText — «1 Blunt/s» statt
  // «1 Blunts/s», entscheidet am Anzeigetext (formatNumber).
  setzeStatText(root.querySelector('#stat-rate'), bluntsText(bluntsPerSecond(state)) + '/s');
  // Klickstaerke (Schritt 5.6, N33): clickPower() aus src/logic/game.js
  // (CLICK_POWER × 2^Anzahl Klick-Upgrades, Bereich 1–4) — formatiert wie die
  // uebrigen Stats, Einheit «/Klick» analog «/s» und «$/Blunt».
  setzeStatText(root.querySelector('#stat-click-power'), bluntsText(clickPower(state)) + '/Klick');
  // Verkaufspreis (Schritt 4.3): der EFFETTIVE Preis ist salePrice(state) ×
  // prestigeMultiplier(state) — beide Funktionen aus src/logic/game.js (keine
  // UI-Formel). salePrice allein waere nur der Sorten-Preis; der Prestige-
  // Bonus (+10 %/Punkt) kommt aus prestigeMultiplier. Bei reputation 0 ist der
  // Multiplikator 1 -> Anzeige unverändert zu Schritt 3.3.
  const effektiverPreis = salePrice(state) * prestigeMultiplier(state);
  setzeStatText(root.querySelector('#stat-sale-price'), formatNumber(effektiverPreis) + ' $/Blunt');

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
    // Schritt 5.8: Epsilon-Guard (kaufbar) statt reinem money < price —
    // deckungsgleich zum buy()-Check in game.js.
    button.disabled = !kaufbar(state.money, price);
  }

  // Upgrade-Karten (Schritt 3.3): Klick-Upgrades UND Sorten aus config.
  // Einmal-Kauf: besessene Karte bekommt .owned, Button disabled + «Besitzt»
  // (auch wenn sie bezahlbar wäre — der owned-Zweig ist keine Kauf-
  // Entscheidung und bleibt unverändert); sonst Bezahlbarkeit via kaufbar()
  // (Epsilon-Guard wie game.js, 5.8).
  for (const upgrade of [...CLICK_UPGRADES, ...SORTEN]) {
    const card = root.querySelector(`.upgrade-card[data-id="${upgrade.id}"]`);
    const owned = hasUpgrade(state, upgrade.id);

    card.className = owned ? 'upgrade-card owned' : 'upgrade-card';

    const button = card.querySelector('.buy-button');
    button.disabled = owned || !kaufbar(state.money, upgrade.price);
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

  // Verfall-Warnung (Schritt 5.6, N42; Singular/Plural seit 5.8): NUR im
  // Bestaetigungsmodus und nur bei Reservoir > 0. prestige() setzt
  // state.blunts auf 0, OHNE zu verkaufen — unverkaufte Blunts waere damit
  // verschenkt. DESIGN-Entscheidung aus PLAN.md: warnen, KEIN Auto-Verkauf.
  // Der Satz kommt aus verfallSatz() (M1-Regel: Anzeigetext === '1' ->
  // Singular, Grammatik inklusive; keine Logik-Duplikation). RUHEZONE oder
  // blunts 0 -> verborgen (leerer Text + .hidden); der automatische
  // Rueckfall in den Ruhezustand (canPrestige false, oben) versteckt die
  // Warnung mit.
  const verfall = root.querySelector('#prestige-verfall');
  if (prestigeBestaetigung === BESTAETIGUNG && state.blunts > 0) {
    verfall.textContent = verfallSatz(state.blunts);
    verfall.className = 'prestige-verfall';
  } else {
    verfall.textContent = '';
    verfall.className = 'prestige-verfall hidden';
  }

  // Aktions-Buttons: Text/Klassen wie im Klick-Handler (geteilter Helfer),
  // disabled nur im RUHEZONE-Modus und nur wenn Prestige nicht möglich ist —
  // im Bestaetigungsmodus muss «Wirklich zurücksetzen?» immer klickbar
  // bleiben.
  const prestigeButton = root.querySelector('#prestige-button');
  const prestigeCancel = root.querySelector('#prestige-cancel');
  schreibePrestigeAktionen(prestigeButton, prestigeCancel, prestigeBestaetigung);
  prestigeButton.disabled = prestigeBestaetigung === RUHEZONE && !prestigeMoeglich;

  // Erfolge-Panel (Schritt 5.3): Überschrift «Erfolge X/Y» — X = Anzahl
  // freigeschalteter Erfolge (state.unlockedAchievements), Y =
  // config.ACHIEVEMENTS.length (beide NICHT hardcodiert). Je Config-Eintrag:
  // ✓ + .unlocked wenn freigeschaltet, sonst leer + .locked (visuell
  // unterscheidbar; CSS folgt in 5.4). Der Status kommt ausschliesslich aus
  // isUnlocked(state, id) — keine Logik-Duplikate hier; die Freischaltung
  // selbst passiert in src/logic/achievements.js (main.js-Tick).
  const anzahlFreigeschaltet = state.unlockedAchievements?.length ?? 0;
  root.querySelector('#achievements-title').textContent =
    `Erfolge ${anzahlFreigeschaltet}/${ACHIEVEMENTS.length}`;
  for (const achievement of ACHIEVEMENTS) {
    const eintrag = root.querySelector(`.achievement[data-id="${achievement.id}"]`);
    const freigeschaltet = isUnlocked(state, achievement.id);
    eintrag.className = freigeschaltet ? 'achievement unlocked' : 'achievement locked';
    eintrag.querySelector('.achievement-check').textContent = freigeschaltet ? '✓' : '';
  }
}
