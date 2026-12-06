# Chantier : Compatibilité iOS (iPhone) — Attendancy Chat LAN

## 1. Contexte
Le prochain objectif est de rendre cette architecture compatible avec iOS, en particulier l'iPhone.

il faut une separation entre moteur et adaptation device pour eviter de casser l existant fonctionel sur pc et android 

Lorsquelles diverges les différences entre plateformes doivent être gérées dans les couches adaptées.

pour reference je join le repo open source d une application de partage lan (avec UPD) qui fonctionne deja sur android , pc et ios il servira de repere d implemntation 