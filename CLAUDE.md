# Opus Libre — règles pour Claude

> Chaque remarque de l'utilisateur devient une règle ici, dans le même commit que la correction.

## Signature de tous les documents (utilisateur, 27/11/2026)

> « il faut que tu signes tous les documents par Opus Libre - https://opuslibre.github.io - CC0 1.0 Partition libre »
> « Jai acheté le nom de domaine opuslibre.fr il faut mettre a jour les urls sitemap, etc » · « Avec les www » · « Sans les https dans les documents » (04/12/2026)

- Tout document produit pour Opus Libre porte : **Opus Libre - www.opuslibre.fr - CC0 1.0 Partition libre** (domaine opuslibre.fr acheté par l'utilisateur le 04/12/2026, adresse avec www et sans « https:// » dans le texte des documents, à sa demande ; avant : opuslibre.github.io). Le site est publié avec un fichier CNAME `www.opuslibre.fr` (opuslibre.fr redirige vers www) ; toutes les URL absolues (sitemap, canonique, robots, signatures, PDF) viennent de SITE dans scripts/credit.mjs et scripts/pages.mjs.
  - PDF LilyPond : pied de page sur chaque page, `copyright` et `tagline` (`tools/gravure/sign.py`).
  - MusicXML livré : `<identification><rights>`.
  - Site (`scripts/credit.mjs` `signature()`, utilisé par `scripts/build-scores.mjs`) : PDF (cartouche de la page 1 et pied des
    pages suivantes), MusicXML téléchargé (`<rights>`), MIDI (copyright). La licence suit celle du `meta.md` (CC0 1.0, CC BY 4.0).

## Fiches : décrire la partition, jamais le travail fait (utilisateur, 02/12/2026)

> « tu n'as pas à commenter ce que tu as fait » (à propos de la source « …doigtés, commentaires et nuances de l'éditeur retirés »
> imprimée dans le cartouche du PDF)

- `source` et la description du `meta.md` sont imprimées sur le site et dans le PDF : elles disent **ce qu'est** la partition
  (œuvre, recueil, date, domaine public ; contenu de la version), jamais ce qu'on a retiré, corrigé ou choisi.
- Interdit dans les fiches : « retiré », « corrigé », « choisi par Opus Libre », « d'après l'édition X sans ses doigtés »…
  Ces explications vont dans le compte rendu à l'utilisateur, pas sur la partition.
- Exemple : `source: "Albumblätter op. 124 (1854), texte de Schumann, domaine public"`.
- Puis (même jour) : « on doit juste écrire le titre de l'œuvre ainsi que son compositeur » → le cartouche (PDF page 1 et page
  de la partition) n'affiche plus la ligne `source` : seulement compositeur, titre, recueil/opus/version et la signature.
  `source` reste dans les métadonnées (MusicXML `<source>`, PDF Subject), invisible.

## Titres en français (utilisateur, 02/12/2026)

> « pour le titre, il faut mettre le titre en français » ; « R.H. » → notation italienne (« pour rester dans l'esprit piano, forte… »)

- `titre` du `meta.md` et titre dans le MusicXML : **en français** (« Fantaisie danse », pas « Phantasietanz »). Les indications
  de tempo/caractère restent en italien (Molto vivo, Poco allegretto). Le slug peut garder le nom d'origine.
- Dans les détails (cartouche) : **titre dans la langue du compositeur entre parenthèses** (`titre_original`) et **date de l'œuvre** (`date`) quand elle est sûre ; sinon ne rien mettre.
- Indications d'exécution en **italien** comme les nuances : « m.d. » / « m.s. » (mano destra / sinistra), jamais R.H./L.H.

## Un niveau seulement s'il apporte quelque chose (utilisateur, 03/12/2026)

Ne publier un niveau (débutant, intermédiaire, avancé) que s'il se distingue nettement de l'original et des autres niveaux. Pour une pièce courte ou déjà accessible, une version trop proche de l'original n'apporte rien : ne pas la créer. Exemple : Fantaisie danse de Schumann, seuls l'original et le débutant ont été gardés.

## Musiques traditionnelles et instruments (utilisateur, 03/12/2026)

- Compositeur = l'origine : « Traditionnel irlandais » pour tout air irlandais, quelle que soit la source. Le recueil (`recueil`, `reference` = n° de l'air) n'est que la source d'une partition ; un même air pris dans deux recueils = deux versions de la même `oeuvre`.
- `genre` (reel, jig, set dance, air lent…) : facultatif, repris du recueil quand il le donne.
- `formation` = ce pour quoi la partition est écrite (piano, melodie…). `instruments` = les instruments qui peuvent la jouer (tags séparés par des virgules), rangés par famille sur la page Instruments (`FAMILIES` dans src/lib/catalogue.ts).
- Airs traditionnels : publier la version piano (deux mains) ET une version « Mélodie » (une portée, `tools/arrangement/melody_only.py`) taguée tin-whistle, flute, violon. Sons proposés à l'écoute : piano et tin whistle seulement. Son du tin whistle = flûte à bec soprano VCSL (CC0, public/audio/flute-a-bec/) : le « Whistle » General MIDI est un sifflement humain, jugé « vraiment mauvais ».
- Listes et compteurs : UNE ligne par morceau et par niveau (`ENTRIES`) ; les formations du même niveau (piano, mélodie) sont regroupées (« Piano · Mélodie ») et se choisissent en onglets sur la page. `SCORES` = toutes les pages.
- Avant tout import depuis music-sheet-transcription : `transcription check` + `transcription lint` sans erreur (standards de gravure communs, docs/standards-gravure.md de ce dépôt, volontairement neutre, sans référence à Opus Libre). Une erreur se corrige dans la source (branche + accord de l'utilisateur), pas dans Opus Libre.
- Les airs de Joyce viennent du dépôt privé demiton/music-sheet-transcription (sous-module irish-traditional) : on reprend les MusicXML sans retoucher les notes ; les corrections se font là-bas puis sont rapatriées.

## Mise en page des fiches (utilisateur, 03/12/2026)

- En haut à droite de la partition : les téléchargements (PDF en bouton plein, MusicXML, MIDI). Pas de pastille de licence.
- Pas de colonne latérale, sauf s'il y a des annotations.
- Origine et licence : une seule ligne discrète sous la partition, avec un lien « Partition libre » vers /fr/a-propos/#licence.
- Pied de page sur une ligne (marque, phrase, À propos, Ce que « libre » veut dire) : ne pas y répéter le menu.

## PDF imprimables et logo (utilisateur, 03/12/2026)

- Deux moteurs (04/12/2026) : LilyPond par défaut ; `gravure: musescore` (meta.md) pour les pièces que musicxml2ly abîme (Brahms original). MuseScore tourne sans écran avec MU_QT_QPA_PLATFORM=offscreen (pas QT_QPA_PLATFORM seul) ; local : ~/.local/opt/musescore (+ libs GL dans extra/) ; style tools/engrave/opuslibre.mss.
- Format de référence universel (utilisateur, 04/12/2026) : le MEI standard (tel qu'écrit par Verovio), lisible et modifiable comme du code. Un outil qui le lit ou l'écrit mal se corrige dans l'outil (MuseScore : tools/musescore/mei-fixes.patch, construit par .github/workflows/musescore.yml), pas en adaptant le fichier. Conversion en ligne de commande : toujours `-f`.
- Brahms, réduction Singer (utilisateur, 04/12/2026) : bien plus complexe que Schumann, rigueur absolue sur la notation ; élargir le corpus de règles (music-sheet-transcription/docs/conventions-notation.md) pour chaque signe nouveau. Référence : le scan Singer (brahms-works/…/originals/singer-scan-integrale.pdf, I p. 1-11, II 12-17, III 18-23, IV 24-33). Ordre : III d'abord, puis I, II, IV. Livrer un PDF de l'œuvre complète + un PDF par mouvement.
- Relecture d'un relevé (utilisateur, 04/12/2026) : comparer le MEI au scan ET à la gravure MuseScore du relevé (.mscz → PDF) : la gravure MuseScore est visuellement fidèle au scan, l'export MusicXML/MEI pas forcément. Écart présent dans le MEI mais pas dans la gravure MuseScore = perte d'export → corriger aussi l'outil d'export ; écart présent dans les deux = erreur du relevé → corriger d'après le scan.
- Notes d'édition (utilisateur, 04/12/2026) : chaque PDF d'une édition d'après une source finit par une page « Notes d'édition » : sources (dont la partition d'orchestre qui a servi à trancher), corrections apportées au texte de la source mesure par mesure, passages vérifiés et conservés, conventions de présentation. Outil : tools/engrave/verovio-pdf.mjs (clé `notes` du JSON d'édition).
- Aucune superposition (utilisateur, 04/12/2026) : tout le document est vérifié et un PDF qui contient une collision (texte, nuance, soufflet, liaison, ligature, altération contre une note, une hampe ou un autre signe) est refusé. Contrôle automatique : tools/engrave/verovio-collisions.mjs (boîtes mesurées dans Chromium, liaisons suivies point par point), lancé par verovio-pdf.mjs.
  > « Il fait que tu refasse une passe sur les mouvement s , le 3 est quasiment sans erreur mais il y a encore plein de superposition dans les autres mouvements. Review mesure par mesure » · « Ce sont pour beaucoup des ligatures mal arrondi qui coupent les notez » · « Renforce en conséquence les règles » (04/12/2026)
  - Un contrôle automatique à zéro ne suffit pas : avant d'envoyer un PDF, relecture visuelle mesure par mesure de chaque page (rendu ≥ 220 dpi, découpé en tranches), et chaque type de défaut trouvé à l'œil devient une règle du contrôle automatique.
  - Une liaison ou une liaison de prolongation ne touche ni ne coupe : une tête, une hampe, une altération, un point, une articulation, un silence, une ligature, une autre liaison, un soufflet, un texte. Seules exceptions : la tête et la hampe de ses propres notes de départ et d'arrivée (la ligature de ces notes seulement à moins d'un interligne de l'extrémité ; et, à moins d'un interligne de l'extrémité, la hampe d'une note d'une autre voix dans la même colonne). Les altérations, points et articulations de ses propres notes comptent.
  - Liaison qui part d'une note dont la hampe va dans le sens de la liaison (liaison au-dessus, hampe vers le haut, surtout vers l'autre portée) : elle part du bout de la hampe, au-delà de la ligature, pas de la tête. Elle ne traverse jamais la ligature de sa propre note. Utilisateur, 05/12/2026, Brahms 3/I m. 97 : « Dans un cas comme cela, pour réduire la courbure de la ligature et évitait la collision avec la croche, pour le sol bécarre il est plus judicieux de partir du haut de la note ».
  - Une liaison trop plate ou mal arrondie qui coupe les notes se redessine (extrémités au-dessus des notes, courbe plus creuse, côté opposé si nécessaire) ; si aucune forme propre n'existe, le PDF est refusé.
  - Les traits se testent aussi entre eux (liaison/liaison, liaison/ligature, soufflet/liaison, soufflet/hampe…), et les signes fins (hampe, altération) par segments, pas par points espacés.
  - Une moitié de liaison de prolongation en début ou fin de système ne traverse ni altération, ni clé, ni armure.
  - Mouvement par mouvement : on ne passe au suivant que sur le feu vert de l'utilisateur.
- Contributions amont (MuseScore, Verovio…) (utilisateur, 04/12/2026) : avec le compte demiton (jeton github-demiton) ; toujours présenter le message de commit (et la description de PR) à l'utilisateur avant de pousser.
- Placements manuels des sources (utilisateur, 04/12/2026) : les décalages faits à la main dans MuseScore reproduisent l'original et l'esthétique. Les remplacer par des règles seulement si le résultat est au moins aussi beau, notation respectée ; garder le sens (note ou temps d'accroche, dessus/dessous/entre, côté des liaisons) ; comparer scan / version MuseScore / gravure par règles mesure par mesure et montrer avant de remplacer.
- Lignes équilibrées (utilisateur, 04/12/2026) : toutes les lignes, la dernière comprise, prennent toute la largeur, et les mesures sont réparties pour que chaque ligne soit étirée à peu près autant ; jamais une mesure seule sur la dernière ligne. Verovio : largeur naturelle de chaque mesure (breaks none), nombre de lignes de la coupe automatique, répartition qui minimise l'écart des largeurs, puis `breaks: line` + `minLastJustification: 0` ; un saut qui ouvre une fin 1/2 se place avant l'élément ending.
- N-olets (utilisateur, 04/12/2026) : une seule convention — chiffre + crochet ARRONDI sur chaque n-olet visible (pas tantôt le chiffre seul, tantôt un crochet droit) ; les n-olets cachés par l'original restent cachés. LilyPond : `TupletBracket.tuplet-slur = ##t` ; Verovio : `bracket.visible="true"` puis demi-crochets réécrits en courbes dans le SVG.
- Pas de ligne « Texte original · piano » sur la page de musique d'un original (utilisateur, 04/12/2026) ; la couverture la garde.
- Pied de page des pages de musique (utilisateur, 04/12/2026) : clef + « Opus Libre · Édition <année> » (année = `ajout` de la partition), sans source ni licence (elles restent sur la page d'édition et sur le site).
- Gravure des PDF avec LilyPond (scripts/engrave.mjs + tools/engrave/opuslibre.ily), police Libre Baskerville. CI : LilyPond 2.25.35 téléchargé ; en CI un échec de gravure fait échouer le build (pas de PDF de secours silencieux).
- Page de couverture SEULEMENT pour une version originale dont la musique tient sur plusieurs pages. Sinon « feuillet » minimaliste : bloc titre en haut de la première page, rien d'autre. Les petites pièces (airs irlandais) n'ont jamais de couverture.
- Sur la couverture, l'artiste et son œuvre sont à l'honneur ; l'édition reste discrète, en pied de page : clef + « OPUS LIBRE · ÉDITION », la clef ALIGNÉE (centrée) sur les capitales du texte.
- Style du site (utilisateur, 03/12/2026) : « Papier » (fond crème #f6f1e7, encre #16181d), trait de pinceau (public/pinceau/trait.png) sous l'en-tête et sous les titres de page et de section, lignes du tableau au pinceau, étiquettes en petites capitales espacées. Boutons NETS (encre pleine, cadres droits), sans trait sous le bouton (« inutile et moche ») ni aplat de pinceau (« trop brouillon »).
- Nom du site à côté du logo : EB Garamond italique 500 (@fontsource/eb-garamond), la boucle de la clef à hauteur des lettres, la queue sous la ligne comme un jambage (choix B de l'utilisateur, 03/12/2026). Calage retenu : clef posée sur la ligne de base du nom, hauteur 1.22em, décalée de 0.48em vers le bas (.brand-mark) : centre de la clef = centre du nom, mesuré au pixel.
- Logo : clef de fa au pinceau sumi, SANS les deux points (comme l'ancien logo du site). Fichiers : tools/engrave/clef.png (source), public/logo-clef.png (en-tête). Favicon (choix B, 03/12/2026) : clef crème sur carré encre arrondi, la clef remplit le carré (lisible à 16 px, onglet clair ou sombre) : public/favicon.svg, favicon.ico (16/32/48), apple-touch-icon.png, icon-512.png ; liés dans Base.astro ET dans la page racine (scripts/pages.mjs).
- Proposer des pistes vraiment différentes quand on demande un logo ou un visuel, et envoyer les aperçus en bonne définition (≥ 200 dpi), jamais pixelisés.
- Qualité de gravure (utilisateur, 03/12/2026) : relecture STRICTE selon docs/bonnes-pratiques-gravure.md ; « ne pas éditer tant que la qualité n'est pas atteinte » : une partition refusée bloque le build (exceptions temporaires dans TOLERATED, jamais pour une nouvelle partition) ; pages + liste cochée envoyées à l'utilisateur avant toute publication.
- Relecture des PDF : contrôle automatique au build + relecture page par page en pleine résolution, mesure par mesure (portées, mesures, densité, marges, équilibre des pages) : voir la section 6 de la skill opuslibre-arrangement (règle utilisateur, 03/12/2026).
- Couplets imprimés à part (longs textes) : sortis de la musique et composés en colonnes après elle.

## Gravure LilyPond (27/11/2026)

- Voir `tools/gravure/README.md`. Pièges vus sur le Poco allegretto (Brahms 3, réd. Singer) :
  - une mesure trop longue (le « + » gris de MuseScore) décale toutes les suivantes : la corriger dans MuseScore ;
  - une armure ou une double barre au milieu d'une mesure fait éclater les accords suivants à la conversion ;
  - une liaison qui commence dans une voix et finit dans une autre est déformée : la refaire dans une seule voix.
