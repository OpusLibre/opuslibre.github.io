# MuseScore with MEI fixes

`mei-fixes.patch` applies to MuseScore 4.7.7 (GPL-3.0). It makes the MEI round trip lossless for our scores:

- export: control events that do not start on a note of their own voice (a dynamic under a held note,
  a hairpin starting between two notes) are written with `@staff` + `@tstamp` (and `@tstamp2`) instead of being dropped;
- export: hairpins, octaves, pedals and trills end with `@tstamp2` (the point in time where the line stops); MuseScore's end chord is the note *after* the line, so an `@endid` on it made other readers (Verovio) draw the line one note too far;
- import: `@startid` / `@endid` pointing to a note inside a chord (as Verovio writes them) resolve to that chord;
- import: a `staffGrp` with an `instrDef` but no `label` (an unnamed piano) is one part, not one part per staff;
- export/import: an invisible measure rest (empty second voice) is an `mSpace`, not a visible `mRest`;
- export: annotations between two chords (MuseScore TimeTick segments) are exported too;
- import: an incomplete measure numbered 0 (`metcon="false" n="0"`, a pickup) is not counted, so bar numbers stay right;
- export: an invisible tuplet is written with `num.visible` and `bracket.visible` false;
- import: a `dynam` made of words ("dim.", "dolce") without `@label` becomes a text direction.
- export: an automatic hairpin gets the `@place` of where it is laid out (a hairpin moved above the staff by hand stays above), and an automatic slur gets the `@curvedir` the layout gave it, so other readers draw them on the same side.

The workflow `.github/workflows/musescore.yml` builds it and publishes the AppImage as a release asset.
Convert from the command line with `-f` (otherwise MuseScore waits for an invisible "open anyway?" dialog
when an MEI file has warnings).
