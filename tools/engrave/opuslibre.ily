%% Opus Libre house style for LilyPond (included by scripts/engrave.mjs).
%% The including file defines, before \include:
%%   olTitle olOriginal olWork olComposer olDates olVersion olArranger olRunning olSource olLicence olUrl olYear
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
  %% Several pages: systems spread over every page, at least 2 per page (no last page with one system).
  ragged-last-bottom = #(not olMultiPage)
  ragged-bottom = #(not olMultiPage)
  min-systems-per-page = #(if olMultiPage 2 1)
  indent = 0
  first-page-number = #(if olCover 2 1)
  print-first-page-number = ##t

  %% Later pages: running title on the left, page number on the right.
  oddHeaderMarkup = \markup \fill-line {
    \unless \on-first-page { \fontsize #-2.5 \italic \with-color "#555555" \olRunning }
    \unless \on-first-page { \fontsize #-2 \fromproperty #'page:page-number-string }
  }
  evenHeaderMarkup = \oddHeaderMarkup

  %% Every page: the edition and its year, discreet (clef + OPUS LIBRE · ÉDITION 2026); source and licence are on the edition page.
  oddFooterMarkup = \markup \with-color "#666666" \fill-line {
    \line {
      \raise #-0.55 \image #Y #2.3 \olEmblem
      \hspace #0.6
      \fontsize #-3.4 \caps \concat { "Opus Libre · Édition " \olYear }
    }
    \null
    \if \on-first-page \unless \on-last-page { \fontsize #-3 \fromproperty #'page:page-number-string }
  }
  evenFooterMarkup = \oddFooterMarkup
}

%% Density report for the automatic review (scripts/engrave.mjs): for each system, the smallest
%% horizontal gap and the mean gap, in staff spaces, between successive note columns (all voices).
#(define (ol-report-density grob)
   (let* ((elts (ly:grob-array->list (ly:grob-object grob 'all-elements)))
          (cols (filter (lambda (g) (memq 'note-column-interface (ly:grob-interfaces g))) elts))
          (xs (sort (delete-duplicates
                     (map (lambda (c) (/ (round (* 100 (interval-start (ly:grob-extent c grob X)))) 100)) cols)) <))
          (gaps (if (< (length xs) 2) '() (filter (lambda (g) (> g 0.05)) (map - (cdr xs) (reverse (cdr (reverse xs))))))))
     (ly:message "OL-SYSTEM columns=~a min-gap=~a mean-gap=~a" (length xs) (if (null? gaps) 99 (apply min gaps))
       (if (< (length xs) 2) 99 (/ (- (last xs) (car xs)) (- (length xs) 1))))))

\layout {
  #(layout-set-staff-size 19)
  \context { \Score \override System.after-line-breaking = #ol-report-density }
  %% Airier spacing: dense measures get more room, so fewer measures per line.
  \context { \Score \override SpacingSpanner.common-shortest-duration = #(ly:make-moment 1/16) }
  \context { \Score \override BarNumber.font-shape = #'italic \override BarNumber.font-size = #-2 }
  %% Tuplets: one convention everywhere — the number with a rounded bracket (user, 04/12/2026; as in the old editions).
  \context { \Voice \override TupletBracket.bracket-visibility = ##t \override TupletBracket.tuplet-slur = ##t }
  %% Solo pieces: no instrument name in front of the staves.
  \context { \Staff \remove Instrument_name_engraver }
  \context { \PianoStaff \remove Instrument_name_engraver }
}
