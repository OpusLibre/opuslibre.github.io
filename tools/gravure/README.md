# Gravure LilyPond (PDF de qualité édition)

À partir d'un MusicXML exporté de MuseScore. LilyPond 2.25 doit être installé (`lilypond`, `musicxml2ly`).

```sh
python3 measures.py score.xml 1 999            # durées par mesure et par voix (le « + » gris de MuseScore)
python3 key-at-barline.py score.xml a.xml       # armure en milieu de mesure → sur la barre (sinon tout se décale)
python3 clean-slurs.py a.xml b.xml              # liaisons à cheval sur deux voix : retirées (sinon arcs déformés)
musicxml2ly -a --nrp -o score.ly b.xml          # hauteurs absolues, mise en page de MuseScore gardée
python3 sign.py score.ly                        # signature Opus Libre sur chaque page
lilypond score.ly
```

`key-at-barline.py` vise la mesure 53 du Poco allegretto : l'adapter (numéro de mesure) pour une autre pièce.
