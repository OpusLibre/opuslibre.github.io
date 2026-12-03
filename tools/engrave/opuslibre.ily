%% Opus Libre house style for LilyPond (included by scripts/engrave.mjs).
%% The including file defines, before \include:
%%   olTitle olOriginal olWork olComposer olDates olVersion olArranger olRunning olSource olLicence olUrl
%%   olEmblem: path of clef.eps
%%   olCover: ##t when a cover page precedes the music (then the music page starts at 2).

#(set-default-paper-size "a4")

\header {
  title = \markup \fontsize #4.2 \olTitle
  subtitle = \markup \column {
    \vspace #0.3
    \fill-line { \fontsize #-0.6 \italic \olOriginal }
    \fill-line { \with-color "#555555" \fontsize #-2.2 \caps \olWork }
  }
  composer = \markup \right-column {
    \fontsize #-0.5 \olComposer
    \fontsize #-2 \italic \with-color "#555555" \olDates
    \fontsize #-2 \italic \with-color "#555555" \olArranger
  }
  piece = \markup \with-color "#555555" \fontsize #-2.2 \caps \olVersion
  tagline = ##f
  copyright = ##f
}

\paper {
  property-defaults.fonts.serif = "Libre Baskerville"
  top-margin = 15\mm
  bottom-margin = 16\mm
  left-margin = 16\mm
  right-margin = 16\mm
  markup-system-spacing.padding = 3.5
  score-markup-spacing.padding = 2
  system-system-spacing.basic-distance = 15
  system-system-spacing.minimum-distance = 12
  system-system-spacing.padding = 2.5
  last-bottom-spacing.padding = 6
  %% Cross-staff beams and tuplets are not fully counted by the page breaker: keep a safety margin.
  system-system-spacing.stretchability = 30
  ragged-last-bottom = ##t
  indent = 0
  ragged-bottom = ##t
  first-page-number = #(if olCover 2 1)
  print-first-page-number = ##t

  %% Later pages: running title on the left, page number on the right.
  oddHeaderMarkup = \markup \fill-line {
    \unless \on-first-page { \fontsize #-2.5 \italic \with-color "#555555" \olRunning }
    \unless \on-first-page { \fontsize #-2 \fromproperty #'page:page-number-string }
  }
  evenHeaderMarkup = \oddHeaderMarkup

  %% Every page: the edition, discreet, in one line (clef + OPUS LIBRE · ÉDITION, then source and licence).
  oddFooterMarkup = \markup \with-color "#666666" \fill-line {
    \line {
      \raise #-0.55 \image #Y #2.3 \olEmblem
      \hspace #0.6
      \fontsize #-3.4 \caps "Opus Libre · Édition"
    }
    \fontsize #-3.4 \concat { \olSource " · " \olLicence }
    \if \on-first-page \unless \on-last-page { \fontsize #-3 \fromproperty #'page:page-number-string }
  }
  evenFooterMarkup = \oddFooterMarkup
}

\layout {
  #(layout-set-staff-size 19)
  \context { \Score \override BarNumber.font-shape = #'italic \override BarNumber.font-size = #-2 }
  %% Tuplets: the number alone when the notes are beamed (house style of the old editions).
  \context { \Voice \override TupletBracket.bracket-visibility = #'if-no-beam }
  %% Solo pieces: no instrument name in front of the staves.
  \context { \Staff \remove Instrument_name_engraver }
  \context { \PianoStaff \remove Instrument_name_engraver }
}
