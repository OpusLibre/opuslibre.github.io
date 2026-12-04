# Bonnes pratiques de gravure — Opus Libre

Règle de base (utilisateur, 03/12/2026) : **une partition n'est publiée que si elle passe toute la liste**. Un PDF « de secours » n'est pas une publication acceptable : tant que la qualité n'est pas atteinte, la partition reste hors ligne.

Références : Elaine Gould, *Behind Bars* (Faber, 2011) ; Ted Ross, *The Art of Music Engraving* ; Kurt Stone, *Music Notation in the Twentieth Century* ; usages maison Henle et Bärenreiter ; manuel d'essai de LilyPond (*Essay on automated music engraving*).

Chaque point dit **comment on le vérifie** : [auto] = contrôlé par le build (scripts/engrave.mjs), [œil] = relecture humaine page par page en pleine résolution (≥ 90 dpi), [source] = comparaison mesure par mesure avec l'édition de référence.

## 1. Fidélité au texte

1. Chaque note, durée, altération, liaison, articulation, nuance et indication de la référence est présente, au même endroit. [source]
2. Les altérations de précaution suivent l'usage : rappel après une barre de mesure quand la note altérée revient dans la mesure suivante, à l'octave ou à la même hauteur. Pas d'altérations superflues. [œil]
3. Les ajouts éditoriaux (doigtés, nuances ajoutées, titres traduits) sont distingués du texte de l'auteur ou signalés dans la fiche. [source]
4. Le nombre total de mesures, les reprises, les fins 1 / 2, les D.C. / D.S. et la mesure finale correspondent à la source. [auto] + [source]

## 2. Rythme et voix

5. Chaque mesure est complète dans chaque voix : aucune voix courte ou longue (« Bar number … expected … »). [auto]
6. Les groupements de notes montrent la pulsation : en 6/8 par trois croches, en 2/4 et 4/4 par temps, jamais une ligature qui traverse le milieu d'une mesure à 4 temps sans raison. [œil]
7. Deux voix sur une portée : la voix haute a les hampes en haut, la voix basse en bas, pour toute la pièce. Pas de changement de direction en cours de phrase. [auto] (direction fixée) + [œil]
8. Les silences d'une voix secondaire vide sont cachés ; ceux qui ont un sens musical restent visibles et sont décalés pour ne pas heurter l'autre voix. [œil]
9. Une pause de mesure entière se dessine comme une pause (sous la 4e ligne), centrée, quelle que soit la métrique. [œil]
10. N-olets : une seule convention dans toute la partition et tout le catalogue — le chiffre avec un crochet arrondi, sur chaque n-olet visible ; ceux que l'original cache restent cachés (utilisateur, 04/12/2026). LilyPond : `tuplet-slur` ; Verovio : crochets arrondis au rendu ; MuseScore ne sait pas arrondir (Brahms original : exception jusqu'à son passage au MEI). [auto] + [œil]

## 3. Mise en page

11. Rien ne sort des marges, rien ne touche le pied de page ni l'en-tête. [auto]
12. Densité : l'écart moyen entre deux colonnes de notes d'un système est d'au moins 1,9 interligne (mesuré par LilyPond pour chaque système) ; jamais de notes qui se touchent. [auto] + [œil]
13. Équilibre : systèmes répartis également sur les pages ; jamais une dernière page avec un seul système ; toutes les lignes, la dernière comprise, prennent toute la largeur de la page, et les mesures sont réparties pour que chaque ligne soit étirée à peu près autant (jamais une mesure seule sur la dernière ligne) (utilisateur, 04/12/2026). [auto] (min. 2 systèmes par page ; répartition équilibrée des mesures pour Verovio) + [œil]
14. Tournes de page : une page se termine, si possible, sur une fin de phrase ou un silence, jamais au milieu d'un trait rapide. [œil]
15. Espacement vertical : assez d'espace entre portées pour les nuances, doigtés et liaisons, sans collision ; les deux portées d'un piano restent visuellement liées. [œil]
16. Une portée vide reste affichée au piano (pas de portée de sol qui disparaît). [œil]

## 4. Signes

17. Nuances sous la portée (ou entre les deux portées au piano), alignées sur la note concernée ; soufflets complets, ni trop courts ni coupés. [œil]
18. Liaisons d'expression du côté des têtes de notes, sans traverser les hampes ni les ligatures ; liaisons de prolongation reliant deux têtes de même hauteur. [œil] (liaisons non terminées : voir § 6)
19. Indications de tempo et de caractère au-dessus de la portée, en romain gras pour le tempo, italique pour le caractère ; métronome si connu. [œil]
20. Doigtés au-dessus (main droite) / en dessous (main gauche), petits, sans heurter les liaisons. [œil]

## 5. Présentation

21. Titre en français, titre original, recueil et numéro, compositeur et dates, version : sur la première page de musique. [œil]
22. Couverture seulement pour un original de plusieurs pages, jamais pour un air traditionnel. [auto]
23. Pied de page discret : clef et « Opus Libre · Édition » suivi de l'année de l'édition ; ni source ni licence (page d'édition et site) ; numéros de page à partir de la 2e page de musique. [auto]
24. Couplets imprimés à part : en colonnes, sur leur propre page s'ils ne tiennent pas, jamais au milieu de la musique. [auto]

## 6. Contre-examen (« challenge ») de cette liste

- **Le contrôle automatique ne garantit rien sur la fidélité (§ 1)** : il dit si la gravure est techniquement propre, pas si les notes sont justes. Une note fausse dans la source MusicXML sera gravée proprement. → La comparaison [source] reste obligatoire et ne peut être faite qu'avec la référence sous les yeux ; c'est le point le plus coûteux et le plus important.
- **La densité (§ 12) et les tournes (§ 14) ne sont pas mesurées** : je les juge à l'œil. Risque : laxisme quand il y a beaucoup de pages. → Ajouter au build un compte de notes par système (alerte au-delà d'un seuil) et une alerte quand une page se termine au milieu d'une ligature.
- **« Moins de 6 mesures par ligne » est une règle empirique**, pas une règle d'édition : Henle met parfois 7 mesures simples par ligne. Le vrai critère est l'espace entre notes (≥ une tête de note entre deux notes voisines). → Mesurer l'espacement minimal plutôt que compter les mesures.
- **Les altérations de précaution (§ 2)** dépendent du contexte et de l'époque : MusicXML les transmet telles que saisies ; je ne les ajoute pas automatiquement. → Les relire à l'œil, surtout dans les versions simplifiées écrites en ABC.
- **J'ai retiré le refus pour liaison non terminée**, parce qu'il bloquait un air irlandais dont la source a une liaison qui part vers une reprise. C'est un compromis : une vraie liaison oubliée passe désormais. → Le rétablir, et marquer explicitement dans la source les liaisons qui vont vers une reprise (l'utilisateur corrige dans music-sheet-transcription).
- **Le PDF de secours (Verovio) contredit la règle de base** : aujourd'hui une partition refusée est quand même publiée avec l'ancien moteur. → Proposition : une partition refusée n'est plus publiée du tout (le build échoue ou la retire), jusqu'à correction. Cela concerne aujourd'hui le Brahms original.
- **La relecture à l'œil est faite par moi seul** : un deuxième regard indépendant (l'utilisateur, ou un relecteur qui ne connaît pas mes corrections) attrape ce que je ne vois plus. → Pour chaque nouvelle partition, envoyer les pages à l'utilisateur avant publication, avec la liste cochée.

- **Pédales** : l'usage les place sous la portée de fa ; la conversion actuelle les laisse sous la portée de sol quand la source les y met (Fantaisie danse). Deux tentatives de déplacement automatique ont faussé l'étendue des pédales (fins perdues) : refusées. À corriger dans la source (pédales rattachées à la portée de fa), pas par le convertisseur.

## 7. Décisions (utilisateur, 03/12/2026)

- Une partition refusée par la relecture automatique **n'est pas publiée** : le build échoue tant qu'elle n'est pas corrigée.
- Exception unique, temporaire : les partitions déjà en ligne avant la règle, listées dans `TOLERATED` (scripts/build-scores.mjs) avec la raison. Chaque entrée est une dette à rembourser ; une nouvelle partition n'y entre jamais. Aujourd'hui : aucune (le Brahms original est gravé par MuseScore depuis le 04/12/2026 et passe la relecture).
- Le refus des liaisons non terminées est rétabli ; la densité est mesurée au build.
- Avant chaque publication d'une nouvelle partition : envoyer à l'utilisateur les pages en bonne définition avec cette liste cochée, et attendre son accord.
- Les MusicXML repris de la source de transcription (dépôt music-sheet-transcription) doivent passer `transcription check` et `transcription lint` sans erreur avant d'être importés ; une erreur se corrige dans la source, pas ici.
- Moteur de gravure : LilyPond par défaut ; `gravure: musescore` dans meta.md pour les partitions que la conversion MusicXML → LilyPond abîme (réductions denses, voix d'une portée à l'autre, liaisons entre voix). Même style maison (tools/engrave/opuslibre.mss), même couverture, même relecture des pages. La mesure de densité n'existe que pour LilyPond : relecture à l'œil obligatoire pour MuseScore.
