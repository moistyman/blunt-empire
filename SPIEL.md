# Blunt Empire (Arbeitstitel)
Inkrementelles Browserspiel, Deutsch, Comic-Stil, für Erwachsene.
Vom Küchentisch zum Blunt-Imperium.

## Kernschleife
- Klick auf den grossen Blunt = 1 Blunt gedreht
- Blunts werden automatisch verkauft, Startpreis 1 $
- Geld kauft Produzenten und Upgrades

## Produzenten (Preis steigt pro Kauf um Faktor 1.15)
| Name             | Startpreis | Blunts/s |
|------------------|-----------:|---------:|
| Kumpel am Tisch  |         10 |      0.1 |
| Drehmaschine     |        120 |        1 |
| Growbox          |       1400 |        9 |
| Gewächshaus      |      16000 |       60 |
| Blunt-Fabrik     |     200000 |      500 |

## Upgrades
- Klick-Upgrades: bessere Papers, flinke Finger (je x2)
- Produzenten-Upgrades: bei 10, 25 und 50 Stück je x2
- Neue Sorten mit Fantasienamen erhöhen den Verkaufspreis

## Prestige «Neue Stadt»
- Ruf = floor(sqrt(insgesamt verdientes Geld / 1000000))
- Jeder Rufpunkt gibt dauerhaft +10 % Einnahmen
- Reset von Geld, Produzenten und Upgrades

## Technik
- HTML, CSS, JavaScript als ES-Module, keine Build-Tools
- Start über index.html im Projektordner
- Alle Spielwerte in src/logic/config.js
- src/logic ohne DOM-Zugriff, damit node --test funktioniert
- Produktion nach vergangener Zeit berechnen, nicht pro Frame
- Autosave alle 10 s in localStorage, Offline-Ertrag max. 8 h
- Grosse Zahlen als 1.2K, 3.4M, 5.6B
- Bedienbar am Handy

## Meilensteine
1. Klicken, Geld, erste zwei Produzenten, Anzeige
2. Alle Produzenten, Speichern, Offline-Ertrag
3. Upgrades und Sorten
4. Prestige
5. Animationen, Erfolge, Feinschliff
