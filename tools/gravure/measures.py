import sys, xml.etree.ElementTree as ET
t = ET.parse(sys.argv[1]).getroot()
lo, hi = int(sys.argv[2]), int(sys.argv[3])
for part in t.findall('part'):
    div = None
    for m in part.findall('measure'):
        a = m.find('attributes')
        if a is not None and a.find('divisions') is not None: div = int(a.find('divisions').text)
        num = m.get('number')
        try: n = int(''.join(c for c in num if c.isdigit()) or 0)
        except: n = 0
        if not (lo <= n <= hi): continue
        # time per voice
        pos = 0; per = {}; desc = []
        for e in m:
            if e.tag == 'backup': pos -= int(e.find('duration').text)
            elif e.tag == 'forward': pos += int(e.find('duration').text)
            elif e.tag == 'note':
                d = int(e.find('duration').text) if e.find('duration') is not None else 0
                chord = e.find('chord') is not None
                v = e.findtext('voice'); st = e.findtext('staff')
                p = e.find('pitch'); r = e.find('rest') is not None
                name = 'r' if r else (p.findtext('step') + (p.findtext('alter') or '') + p.findtext('octave') if p is not None else '?')
                if not chord: pos += d
                per[(st, v)] = per.get((st, v), 0) + (0 if chord else d)
                desc.append(f"{'+' if chord else ''}{name}/{d}s{st}v{v}{'~' if e.find('tie') is not None else ''}")
            elif e.tag == 'attributes':
                tm = e.find('time'); k = e.find('key')
                if tm is not None: desc.append(f"[time {tm.findtext('beats')}/{tm.findtext('beat-type')}]")
                if k is not None: desc.append(f"[key {k.findtext('fifths')}]")
        print(part.get('id'), 'm', num, 'implicit' if m.get('implicit') else '', 'div', div, {f'{k[0]}/{k[1]}': v for k, v in per.items()})
        print('   ', ' '.join(desc)[:700])
