"""Signs a LilyPond score for Opus Libre (user 27/11/2026: « signe tous les documents par Opus Libre -
https://opuslibre.github.io - CC0 1.0 Partition libre »): a footer on every page, the copyright and the tagline."""
import re, sys
SIG = "Opus Libre - https://opuslibre.github.io - CC0 1.0 Partition libre"
p = sys.argv[1]; s = open(p).read()
s = re.sub(r'  copyright = \\markup[^\n]*\n\s*"[^"]*"\n', f'  copyright = "{SIG}"\n', s, count=1)
s = s.replace('"id: copyright" = "CC0 1.0 Universel"', f'"id: copyright" = "{SIG}"')
if 'tagline =' not in s:
    s = s.replace('\\header {\n', f'\\header {{\n  tagline = "{SIG}"\n', 1)
footer = f'''  % Opus Libre signature on every page.
  oddFooterMarkup = \\markup \\fill-line {{ \\fontsize #-2 \\with-url "https://opuslibre.github.io" "{SIG}" }}
  evenFooterMarkup = \\oddFooterMarkup
'''
if 'oddFooterMarkup' not in s:
    s = re.sub(r'(\\paper \{\n)', lambda m: m.group(1) + footer, s, count=1)
open(p, 'w').write(s)
