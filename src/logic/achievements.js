// Erfolgs-Logik von Blunt Empire (Schritt 5.1) — reine Funktionen, ohne DOM
// und ohne Browser-Storage. Die Erfolgs-Definitionen (id/name/desc plus
// Prüftyp/Ziel) liegen datengetrieben in config.js (ACHIEVEMENTS); dieses
// Modul wertet sie NUR gegen den State aus — keine eigenen Spielwerte hier.
//
// Aufruf von checkAchievements(state) passiert im main.js-Tick + einmal beim
// Laden (Schritt 5.3) — bewusst NICHT in game.js update(), damit die
// bestehenden Logik-Tests unverändert bleiben (Design-Entscheidung aus
// PLAN.md, Meilenstein 5).

import { ACHIEVEMENTS, SORTEN } from './config.js';

/**
 * Prüft EINZELN, ob ein Erfolg vom aktuellen State erfüllt ist.
 *
 * Der Prüftyp kommt als Daten aus der Config (achievement.type), die Ziele
 * als achievement.target bzw. achievement.producerId — siehe Typ-Doku in
 * config.js (ACHIEVEMENTS). State-Felder werden defensiv gelesen (?? 0),
 * damit ein unvollständiger State nicht crasht.
 *
 * @param {{ id: string, type: string, target: number|null, producerId?: string }} achievement Config-Eintrag
 * @param {object} state Spielzustand (nicht mutiert)
 * @returns {boolean} ob der Erfolg erfüllt ist
 */
function istErfuellt(achievement, state) {
  const { type, target } = achievement;
  switch (type) {
    case 'bluntsTotal':
      return (state.bluntsTotal ?? 0) >= target;
    case 'produzentenGesamt': {
      const counts = state.producerCounts ?? {};
      let summe = 0;
      for (const anzahl of Object.values(counts)) {
        summe += anzahl;
      }
      return summe >= target;
    }
    case 'produzentId':
      return (state.producerCounts?.[achievement.producerId] ?? 0) >= target;
    case 'upgradesAnzahl': {
      const besessen = Array.isArray(state.ownedUpgrades) ? state.ownedUpgrades : [];
      return besessen.length >= target;
    }
    case 'sortenAlle': {
      const besessen = Array.isArray(state.ownedUpgrades) ? state.ownedUpgrades : [];
      return SORTEN.every((sorte) => besessen.includes(sorte.id));
    }
    case 'lifetimeMoney':
      return (state.lifetimeMoney ?? 0) >= target;
    case 'reputation':
      return (state.reputation ?? 0) >= target;
    default:
      // Unbekannter Prüftyp (Config-Fehler, z. B. Tippfehler in ACHIEVEMENTS):
      // ignorieren statt crashen — ein Config-Versehen soll das Spiel nicht
      // lahmlegen. Der Erfolg bleibt dann schlicht gesperrt.
      return false;
  }
}

/**
 * Ob der Erfolg mit der gegebenen id bereits freigeschaltet ist.
 *
 * @param {object} state Spielzustand
 * @param {string} id Erfolgs-id aus config.ACHIEVEMENTS
 * @returns {boolean}
 */
export function isUnlocked(state, id) {
  return Array.isArray(state.unlockedAchievements) && state.unlockedAchievements.includes(id);
}

/**
 * Durchläuft ALLE Erfolge in Config-Reihenfolge und schaltet neu erfüllte in
 * state.unlockedAchievements frei (Reihenfolge der Freischaltung = Config-
 * Reihenfolge). Gibt NUR die gerade neu freigeschalteten ids zurück — die UI
 * (Schritt 5.3) zeigt dafür Toasts an.
 *
 * Idempotent: bereits freigeschaltete ids werden übersprungen; ein zweiter
 * Aufruf mit unverändertem State liefert [].
 *
 * Defensiv: fehlt state.unlockedAchievements (State außerhalb des
 * initialState-Vertrags), wird das Feld mit [] initialisiert.
 *
 * @param {object} state Spielzustand (wird mutiert: neue ids werden an
 *   unlockedAchievements angehängt)
 * @returns {string[]} ids der NEU freigeschalteten Erfolge (leer, wenn nichts neu)
 */
export function checkAchievements(state) {
  if (!Array.isArray(state.unlockedAchievements)) {
    state.unlockedAchievements = [];
  }
  const neuFreigeschaltet = [];
  for (const achievement of ACHIEVEMENTS) {
    if (isUnlocked(state, achievement.id)) {
      continue; // schon freigeschaltet — Idempotenz
    }
    if (istErfuellt(achievement, state)) {
      state.unlockedAchievements.push(achievement.id);
      neuFreigeschaltet.push(achievement.id);
    }
  }
  return neuFreigeschaltet;
}