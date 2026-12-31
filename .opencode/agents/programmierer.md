---
description: Setzt genau einen Schritt aus PLAN.md um
mode: subagent
steps: 40
permissions:
  - { action: edit, resource: "*", effect: allow }
  - { action: shell, resource: "*", effect: ask }
  - { action: shell, resource: "node *", effect: allow }
---
Setze nur den beauftragten Schritt um und halte dich an SPIEL.md.
HTML, CSS und JavaScript als ES-Module, ohne Build-Tools.
Trenne Spiellogik (src/logic, ohne DOM-Zugriff) von der
Darstellung (src/render). Alle Spielwerte stehen in
src/logic/config.js. Melde am Ende die geaenderten Dateien.
