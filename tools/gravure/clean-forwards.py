"""Drops <forward> elements that would push a voice past the end of its bar (MuseScore export glitch)."""
import sys, xml.etree.ElementTree as ET
src, out = sys.argv[1], sys.argv[2]
tree = ET.parse(src); root = tree.getroot()
div = None; length = None; dropped = []
for part in root.findall('part'):
    for m in part.findall('measure'):
        a = m.find('attributes')
        if a is not None:
            if a.find('divisions') is not None: div = int(a.findtext('divisions'))
            tm = a.find('time')
            if tm is not None: length = div * 4 * int(tm.findtext('beats')) // int(tm.findtext('beat-type'))
        pos = 0
        for e in list(m):
            if e.tag == 'backup': pos -= int(e.findtext('duration'))
            elif e.tag == 'forward':
                d = int(e.findtext('duration'))
                if pos + d > length and m.get('implicit') != 'yes':
                    m.remove(e); dropped.append(m.get('number'))
                else: pos += d
            elif e.tag == 'note' and e.find('chord') is None and e.find('grace') is None:
                pos += int(e.findtext('duration') or 0)
tree.write(out, encoding='UTF-8', xml_declaration=True)
print('dropped forwards in bars:', dropped)
