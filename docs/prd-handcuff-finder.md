# PRD — Handcuff Finder (toute la NFL)

Statut : livré le 13/12/2026 (V1). Origine : retour d'un assistant IA sur le rapport du Coach.

## Problème

Le rapport des handcuffs ne regardait que les RB de Boukki. Il trouvait les paires présentes dans le roster et le meilleur remplaçant de chaque RB titulaire. Il ne disait rien des autres équipes NFL. Or, pendant les playoffs (S15–S17), un remplaçant agent libre qui deviendrait titulaire après une blessure peut décider un match.

L'estimation existante était une borne basse au rythme actuel du joueur. Elle sous-estimait nettement : de −5,5 pts en moyenne pour un successeur direct, hors échantillon sur 2024–2025.

Enfin, le message « 79 joueurs avec événement absents du board » vient de la limite d'affichage (15 joueurs par poste). Il ne prouve pas que la recherche soit incomplète. Mais le board des waivers n'est de toute façon pas la bonne source pour les handcuffs.

## Solution et périmètre

- **Les 32 backfields.** Pour chaque équipe NFL, le RB1 est le RB qui a eu le plus d'opportunités (courses + cibles) sur les 3 derniers matchs, avec au moins 2 matchs joués.
  - Le deuxième RB est en **comité** s'il atteint 60 % du volume du RB1, sinon il est **successeur direct**. Les suivants sont **RB3**.
  - Le depth chart de Sleeper n'est jamais utilisé : il n'est mis à jour qu'après la blessure.
  - Un joueur qui a changé d'équipe dans la fenêtre est écarté, car son rôle passé appartient à une autre équipe.
  - Un remplaçant indisponible (Out, Doubtful, IR, PUP, Sus, NA) ne peut pas hériter du rôle : il quitte le board et le suivant est classé à sa place, avec la mention « promu ». Ce cas a été signalé par Babacar le 13/12 : Kenny Gainwell, en IR, apparaissait comme successeur de Bucky Irving à TB ; c'est désormais Sean Tucker. Le RB1, lui, reste dans le board même s'il est absent : son absence est justement le scénario.
- **Projection si le RB1 est absent.** Elle vaut (opportunités du remplaçant + part des opportunités du RB1 absorbée par son rôle) × ses points par opportunité. Ces points par opportunité sont ramenés vers la moyenne des RB, avec un poids de 20 opportunités.
  - Les parts absorbées sont calibrées par `npm run calibrate:handcuffs` (`scripts/calibrate-handcuffs.js` → `public/data/handcuff-calibration.json`), sur les absences de RB1 de 2021–2025 (stats hebdomadaires nflverse).
  - L'estimation est conditionnelle à l'absence et n'applique aucune probabilité de blessure. Elle n'est jamais ajoutée au gain, à l'enchère ni au coût de coupe.
- **Vu depuis Boukki :**
  - les agents libres successeurs ou en comité qui ajouteraient des points à la lineup optimale si leur RB1 était absent, avec ce gain ;
  - les RB1 avec une alerte de statut (Questionable à Sus) placés en tête ;
  - la coupe la plus probable selon le moteur, avec un coût « inconnu » si la comparaison n'est pas classée ;
  - les matchs S15–S17 de l'équipe NFL ;
  - les successeurs libres sans gain pour sa lineup (veille, ou blocage d'un rival) ;
  - les handcuffs déjà détenus.
  - Quand l'absence du RB1 est en cours (Out, IR, PUP, Sus), la projection Sleeper de la semaine fait foi.
- **Où le voir :**
  - le panneau « Handcuff Finder » de `/coach/` ;
  - la section `HANDCUFF FINDER` du contexte IA (`/api/context`) et du message détaillé du Coach ;
  - `GET /api/handcuffs` pour le board brut.
  - Le bulletin n8n et le plan ne changent pas.
- **Hors périmètre en V1 :**
  - une probabilité de blessure ;
  - la difficulté des adversaires en playoffs (seuls les adversaires sont listés) ;
  - les handcuffs détenus par les rivaux (déjà couverts pour les titulaires de Boukki par `locateStarterHandcuffs`) ;
  - le portage dans `fantasy-platform` (prévu en R2, à noter dans `engine/PROVENANCE.md`).

## Mesures

Calibration du 13/12/2026, 521 absences de RB1 :

| Rôle | Absences | Part médiane du volume du RB1 absorbée | A joué |
|---|---|---|---|
| Successeur | 128 | 40,7 % | 91 % |
| Comité | 83 | 36,8 % | 92 % |
| RB3 | 310 | 6,1 % | 68 % |

Validation hors échantillon (paramètres ajustés sur 2021–2023, testés sur 2024–2025, 183 cas) : l'erreur absolue moyenne passe de 5,31 à 5,17 pts. Le biais passe de −3,45 à −1,17 pt, et pour les successeurs de −5,48 à +0,12 pt. Le gain porte surtout sur le biais ; la précision par semaine reste faible (environ 5 pts d'erreur), d'où l'affichage seul.

## Cas limites

- Pas de calibration : `CALIBRATION_UNAVAILABLE`, et une ligne « indisponible » dans les sorties.
- RB1 avec moins de 2 matchs dans la fenêtre : backfield non classé.
- Remplaçant sans opportunité dans la fenêtre (joueur rappelé, recrue) : absent du board.
- La disponibilité d'un agent libre est à confirmer dans Sleeper (waivers ou ajout libre).
- Les points utilisés pour la calibration sont des points PPR nflverse, pas le barème exact de la ligue.

## Approche technique

- `public/assets/handcuff-finder.js` : module pur (`classifyBackfield`, `conditionalWeekly`, `buildHandcuffBoard`, `rankHandcuffsForRoster`, `formatHandcuffFinder`).
- `getHandcuffBoard` dans `scripts/league-context.js` assemble : `getUsageReport` sur toute la ligue, l'index joueurs, les rosters pour savoir qui détient chaque joueur, et `getSchedule` pour les matchs de playoffs.
- `scripts/handcuff-coach.js` fournit la vue depuis Boukki.
- `server.js` utilise `getHandcuffs`, injectable dans `createAppServer` ; les tests ne touchent jamais le réseau.
- Tests : `test/handcuff-finder.test.js`, plus `/api/handcuffs` dans `test/free-agents-api.test.js`.
