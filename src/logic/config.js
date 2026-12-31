// Alle Spielwerte von Blunt Empire — einzige Quelle, keine Magic Numbers sonstwo.
// Nur Logik — kein Zugriff auf Anzeige/Umgebung, damit node --test funktioniert.

export const CLICK_POWER = 1;

export const SELL_PRICE_BASE = 1;

// Preis steigt pro Kauf um diesen Faktor.
export const PRICE_FACTOR = 1.15;

// Float-Safe-Guard für Kauf-Checks (Schritt 5.5): buy()/buyUpgrade() erlauben
// den Kauf, wenn money + PURCHASE_EPSILON >= Preis — Gleitkomm-Restaende (z. B.
// 9.999999999999998 statt 10 nach Teil-Beträgen) sollen einen eigentlich
// bezahlbaren Kauf nicht blockieren. Bewusst KEIN Rounding-Fix: Anzeige und
// Check bleiben ungerundet (Kosmetik «Preisanzeige rundet», M1, bleibt
// Backlog). Nach dem Kauf wird money per Math.max(0, …) gegen leicht negative
// Restbeträge abgesichert. Ausgewertet in game.js (buy/buyUpgrade).
export const PURCHASE_EPSILON = 1e-9;

// Offline-Ertrag (SPIEL.md: «Offline-Ertrag max. 8 h»): Produktion während
// fehlender Spielzeit wird zeitlich auf diese Sekunden begrenzt. Verwendet in
// save.js (applyOffline, Schritt 2.2). Bewusst in config.js und nicht in main.js:
// Das ist ein Spielwert, kein UI-Timing (anders z. B. das Autosave-Intervall,
// das UI-Timing ist und in Schritt 2.3 in main.js definiert wird).
export const OFFLINE_CAP_SECONDS = 8 * 60 * 60; // = 28800 s

// Reihenfolge: aufsteigend nach basePrice (Anzeige-Reihenfolge der UI).
export const PRODUCERS = [
  { id: 'kumpel', name: 'Kumpel am Tisch', basePrice: 10, bluntsPerSecond: 0.1 },
  { id: 'maschine', name: 'Drehmaschine', basePrice: 120, bluntsPerSecond: 1 },
  { id: 'growbox', name: 'Growbox', basePrice: 1400, bluntsPerSecond: 9 },
  { id: 'gewachshaus', name: 'Gewächshaus', basePrice: 16000, bluntsPerSecond: 60 },
  { id: 'fabrik', name: 'Blunt-Fabrik', basePrice: 200000, bluntsPerSecond: 500 },
];

// --- Meilenstein 3: Upgrades und Sorten (Design-Entscheidungen aus PLAN.md) ---

// Klick-Upgrades: Einmal-Käufe (Ids landen in state.ownedUpgrades), je ×2
// Klickstärke. Ausgewertet in game.js clickPower(): CLICK_POWER × 2^Anzahl.
export const CLICK_UPGRADES = [
  { id: 'papers', name: 'Bessere Papers', price: 50 },
  { id: 'finger', name: 'Flinke Finger', price: 500 },
];

// Produzenten-Stufen: automatische Multiplikator-Schwellenwerte — KEIN Kauf,
// eine Stufe ist erreicht, sobald der Bestand des Produzenten den Wert
// erreicht/überschreitet. Je erreichte Stufe ×2 Rate des jeweiligen
// Produzenten (max. 3 Stufen → ×8). Wird NICHT im State gespeichert, sondern
// aus producerCounts abgeleitet (game.js bluntsPerSecond/milestoneMultiplier).
export const PRODUCER_MILESTONES = [10, 25, 50];

// Sorten: Einmal-Käufe (Ids landen in state.ownedUpgrades), je ×2
// Verkaufspreis. Ausgewertet in game.js salePrice(): SELL_PRICE_BASE × 2^Anzahl.
export const SORTEN = [
  { id: 'blauerSamt', name: 'Blauer Samt', price: 500 },
  { id: 'sonnenschein', name: 'Sonnenschein', price: 5000 },
  { id: 'mondwasser', name: 'Mondwasser', price: 50000 },
  { id: 'drachenhauch', name: 'Drachenhauch', price: 500000 },
];

// Kanonische Liste ALLER Einmal-Upgrades (Klick-Upgrades + Sorten) — eine
// einzige Quelle für Konsumenten, die beide Listen gebrauchen (game.js
// findUpgrade, save.js BEKANNTE_UPGRADE_IDS). (Schritt 5.5, N35) Die
// separaten Exports bleiben bestehen: render.js (Schritt 5.3) rendert zwei
// getrennte Panels und braucht die Listen einzeln.
export const ALL_UPGRADES = [...CLICK_UPGRADES, ...SORTEN];

// --- Meilenstein 4: Prestige «Neue Stadt» (SPIEL.md:24-27) ---

// Basis-Divisor für die Ruf-Formel: Gesamt-Ruf = floor(sqrt(lifetimeMoney /
// PRESTIGE_DIVISOR)). SPIEL.md: «Ruf = floor(sqrt(insgesamt verdientes Geld /
// 1000000))». Ausgewertet in game.js prestigeGain() (Schritt 4.1).
export const PRESTIGE_DIVISOR = 1000000;

// Dauerhafter Einnahmen-Bonus pro Rufpunkt: jeder Rufpunkt gibt +10 % Einnahmen
// (SPIEL.md: «Jeder Rufpunkt gibt dauerhaft +10 % Einnahmen»). Ausgewertet als
// prestigeMultiplier = 1 + PRESTIGE_BONUS × reputation in game.js (Schritt 4.1).
export const PRESTIGE_BONUS = 0.1;

// Name der Prestige-Aktion («Neue Stadt» aus SPIEL.md). Bewusst als Spielwert
// hier und nicht in render.js hardcodiert (Schritt 4.3 nutzt den Export).
export const PRESTIGE_NAME = 'Neue Stadt';

// --- Meilenstein 5: Erfolge (Design-Entscheidungen aus PLAN.md) ---

// Erfolgs-Liste: REIN DATENGETRIEBEN — Reihenfolge = Anzeigereihenfolge in der
// UI (Schritt 5.3). KEINE Funktionen hier: die Auswertung von type/target/
// producerId gegen den State sitzt in src/logic/achievements.js
// (checkAchievements), aufgerufen im main.js-Tick (Schritt 5.3).
//
// Prüftypen (type) und ihre Ziele:
//   bluntsTotal       state.bluntsTotal >= target (kumulative gedrehte Blunts)
//   produzentenGesamt Summe ALLER producerCounts-Werte >= target
//   produzentId       state.producerCounts[producerId] >= target
//                     (Feld producerId ist Pflicht und verweist auf eine
//                     PRODUCERS-id aus dieser Config)
//   upgradesAnzahl    state.ownedUpgrades.length >= target
//   sortenAlle        JEDE id aus SORTEN liegt in state.ownedUpgrades
//                     (target: null — «alle Sorten» ist das Ziel, kein
//                     numerischer Schwellwert nötig)
//   lifetimeMoney     state.lifetimeMoney >= target
//   reputation        state.reputation >= target
export const ACHIEVEMENTS = [
  { id: 'erste-zug', name: 'Der erste Zug', desc: '1 Blunt gedreht — der Anfang von allem.', type: 'bluntsTotal', target: 1 },
  { id: 'haendig', name: 'Händig gedreht', desc: '100 Blunts gedreht. Die Finger werden warm.', type: 'bluntsTotal', target: 100 },
  { id: 'veteran', name: 'Blunt-Veteran', desc: '1000 Blunts gedreht. Echtes Tisch-Urgestein.', type: 'bluntsTotal', target: 1000 },
  { id: 'crew', name: 'Nicht mehr allein', desc: 'Erster Produzent gekauft. Nicht mehr allein am Tisch.', type: 'produzentenGesamt', target: 1 },
  { id: 'crew-25', name: 'Crew gestartet', desc: '25 Produzenten insgesamt. Die Crew wächst.', type: 'produzentenGesamt', target: 25 },
  { id: 'imperium', name: 'Blunt-Imperium', desc: 'Eine Blunt-Fabrik läuft. Das Imperium nimmt Formen an.', type: 'produzentId', producerId: 'fabrik', target: 1 },
  { id: 'erstes-upgrade', name: 'Erstes Upgrade', desc: 'Erstes Upgrade gekauft. Mehr Power!', type: 'upgradesAnzahl', target: 1 },
  { id: 'sommelier', name: 'Sommelier', desc: 'Alle Sorten gekauft. Ein wahrer Kenner.', type: 'sortenAlle', target: null },
  { id: 'millionaer', name: 'Erste Million', desc: '1 Million $ Einnahmen. Die erste ist die schwerste.', type: 'lifetimeMoney', target: 1000000 },
  { id: 'neuanfang', name: 'Neuanfang', desc: 'Ruf 1 erkämpft. Ein Neuanfang in der neuen Stadt.', type: 'reputation', target: 1 },
];
