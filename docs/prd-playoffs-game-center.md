# Game Center pendant les playoffs et après la saison

11/12/2026. Demande utilisateur : le Live du Game Center était vide dès la S15
(`/api/live-standings` renvoyait `OUTSIDE_REGULAR_SEASON` après la saison régulière).

## Problème

Les playoffs fantasy (S15–S17, `playoff_week_start` 15, 8 qualifiés, un tour par
semaine) sont les semaines les plus suivies, et l'onglet Live n'affichait rien.

## Solution et périmètre

- Phase lue dans Sleeper (`seasonPhase`, `public/assets/playoff-bracket.js`) :
  `REGULAR` (inchangé), `PLAYOFFS` (semaines du bracket), `COMPLETE` (après la
  dernière semaine du bracket, `season_type: post` ou ligue `complete`), sinon `OUTSIDE`.
- Playoffs : bandeau « saison régulière terminée », bracket Sleeper (`winners_bracket`,
  tableau de consolation `losers_bracket` replié) avec scores du jour, tête de série =
  rang final de saison régulière, affiches de la semaine avec le même détail live
  qu'en saison régulière (libellé du tour à la place de « Match 01 »).
- Saison terminée : « La saison est terminée », champion, places 1–8 issues des
  matchs de classement Sleeper (`p` 1/3/5/7), aucune affiche live.
- Toujours en playoffs ou saison terminée : classement final de la saison régulière
  (V–D–N, PF, PA, qualifiés, place finale) et parcours semaine par semaine d'une
  équipe choisie dans un sélecteur (adversaire, score, résultat, bilan cumulé, tour
  de playoffs ou consolation). Équipe par défaut : celle du Coach dans ce navigateur.

Hors périmètre : bracket à tours de deux semaines (`playoff_round_type` ≠ 0 →
pas de vue playoffs), places 9–12 (le sens de `p` dans le tableau de consolation
n'est pas vérifié), probabilités de titre.

## Règles

- Rien n'est deviné : un adversaire inconnu reste « à déterminer », un vainqueur vient
  de `w` Sleeper, sinon des scores d'une semaine terminée ; jamais d'un match en cours.
- Une semaine de saison régulière manquante suspend le classement final et les têtes de série.
- Aucun identifiant de compte privé dans la réponse.

## Vérification

`test/playoff-bracket.test.js` (phases, classement, libellés, champion, places,
parcours, semaine manquante, service HTTP). Navigateur local 390/1280 px sur une
simulation S15 et saison terminée bâtie sur les vraies données Sleeper du 11/12 ;
saison régulière S14 inchangée (6 affiches, classement provisoire).
