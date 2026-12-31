// Zahlenformatierung für Blunt Empire — Kurzformat gemäss SPIEL.md
// («Grosse Zahlen als 1.2K, 3.4M, 5.6B»).
// Reine Logik — kein Zugriff auf Anzeige/Umgebung, damit node --test funktioniert.

// Gewähltes Pattern: EIN generisches formatNumber() formatiert alle Zahlen
// (Geld, Blunts, Raten). Ein separates formatMoney() gibt es bewusst nicht —
// die Formatregeln sind wertneutral, Aufrufer übergeben einfach den jeweiligen Wert.

// Kurzformat-Stufen — Grenze: ein Wert >= limitUses diese Stufe.
// SPIEL.md nennt nur K/M/B; T und Qa sind die saubere Fortsetzung.
// Ab 1e18 wächst die Zahl in der Qa-Stufe weiter (z. B. "2500Qa") —
// wer später eine höhere Stufe will, hängt sie einfach hinten an TIERS an.
const TIERS = [
  { limit: 1e15, suffix: 'Qa' },
  { limit: 1e12, suffix: 'T' },
  { limit: 1e9, suffix: 'B' },
  { limit: 1e6, suffix: 'M' },
  { limit: 1e3, suffix: 'K' },
];

// Nachkommastellen-Nullen und evtl. Punkt am Ende abschneiden (nur für
// toFixed-Ausgaben gedacht): "12.50" -> "12.5", "10.0" -> "10", "0.00" -> "0".
function trimZeros(text) {
  return text.replace(/\.?0+$/, '');
}

// Kurzformat für Betrag >= 1000: eine Nachkommastelle + Suffix, ohne
// Tausendertrennzeichen. Gerundet (nicht trunciert): 9999 -> "10.0" -> "10K",
// wobei die Grenze 9.95K auf "10K" rundet — laut Auftrag akzeptabel.
function formatShort(abs) {
  for (const { limit, suffix } of TIERS) {
    if (abs >= limit) {
      return trimZeros((abs / limit).toFixed(1)) + suffix;
    }
  }
  return String(abs); // unerreichbar: abs >= 1000 trifft immer die K-Stufe
}

/**
 * Formatiert eine Zahl kompakt (ohne Tausendertrennzeichen):
 *
 * - < 1000:  normale Schreibweise, maximal 2 Nachkommastellen, ohne
 *            überflüssige Nullen (950 -> "950", 12.5 -> "12.5", 0.5 -> "0.5").
 * - >= 1000: Kurzformat mit einer Nachkommastelle und Suffix:
 *            K (ab 1e3), M (ab 1e6), B (ab 1e9), T (ab 1e12), Qa (ab 1e15).
 *            (1234 -> "1.2K", 9999 -> "10K", 3.4e6 -> "3.4M", 5.6e9 -> "5.6B").
 * - Gerundet, nicht trunciert. Das Runden kann eine Grenze überschreiten
 *   (999.999 -> "1K" statt "1000") — laut Auftrag akzeptabel.
 * - Negative Werte werden mit Vorzeichen formatiert (-1234 -> "-1.2K");
 *   im Spiel nicht erwartet, aber ein Crash ist nicht erlaubt.
 *   M1-Guard (Schritt 5.6): rundet ein negativer Wert auf 0, faellt das
 *   Vorzeichen weg (-0.001 -> "0", nicht "-0") — «-0» wäre irreführend.
 * - NaN/Infinity werden als Text durchgereicht ("NaN", "Infinity") — nie ein Wurf.
 */
export function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(n);

  const abs = Math.abs(n);
  let betrag;
  if (abs < 1000) {
    const rounded = Number(abs.toFixed(2)); // auf 2 Nachkommastellen runden
    betrag = rounded >= 1000 ? formatShort(rounded) : trimZeros(abs.toFixed(2)); // z. B. 999.999 -> "1K"
  } else {
    betrag = formatShort(abs);
  }

  // M1 «-0»-Guard (Schritt 5.6): wird der Betrag textlich «0» (kleine
  // Negative, z. B. -0.001 -> "0.00" -> "0"), haengt das Vorzeichen NICHT
  // mehr an — «-0» wäre für den Spieler irreführend. Beträge >= 1000 sind
  // nie «0», für sie ist der Guard wirkungslos. (-0 selbst ist in JS nicht
  // < 0 und lief schon vorher als «0».)
  return n < 0 && betrag !== '0' ? `-${betrag}` : betrag;
}
