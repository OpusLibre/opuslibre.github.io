# Opus Libre — règles pour Claude

> Chaque remarque de l'utilisateur devient une règle ici, dans le même commit que la correction.

## Signature de tous les documents (utilisateur, 27/11/2026)

> « il faut que tu signes tous les documents par Opus Libre - https://opuslibre.github.io - CC0 1.0 Partition libre »

- Tout document produit pour Opus Libre porte : **Opus Libre - https://opuslibre.github.io - CC0 1.0 Partition libre**.
  - PDF LilyPond : pied de page sur chaque page, `copyright` et `tagline` (`tools/gravure/sign.py`).
  - MusicXML livré : `<identification><rights>`.
  - Site (`scripts/credit.mjs` `signature()`, utilisé par `scripts/build-scores.mjs`) : PDF (cartouche de la page 1 et pied des
    pages suivantes), MusicXML téléchargé (`<rights>`), MIDI (copyright). La licence suit celle du `meta.md` (CC0 1.0, CC BY 4.0).

## Gravure LilyPond (27/11/2026)

- Voir `tools/gravure/README.md`. Pièges vus sur le Poco allegretto (Brahms 3, réd. Singer) :
  - une mesure trop longue (le « + » gris de MuseScore) décale toutes les suivantes : la corriger dans MuseScore ;
  - une armure ou une double barre au milieu d'une mesure fait éclater les accords suivants à la conversion ;
  - une liaison qui commence dans une voix et finit dans une autre est déformée : la refaire dans une seule voix.
