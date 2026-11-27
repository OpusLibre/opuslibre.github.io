"""Bar 53: the key change and its double bar move to the bar line 52|53 (musicxml2ly mishandles a mid-bar key change)."""
import sys, xml.etree.ElementTree as ET
src, out = sys.argv[1], sys.argv[2]
tree = ET.parse(src); part = tree.getroot().find('part')
ms = {m.get('number'): m for m in part.findall('measure')}
m52, m53 = ms['52'], ms['53']
for b in [b for b in m53.findall('barline') if b.get('location') == 'middle']: m53.remove(b)
att = [e for e in m53 if e.tag == 'attributes' and e.find('key') is not None]
for a in att: m53.remove(a)
pr = [i for i, e in enumerate(m53) if e.tag == 'print']
for a in att: m53.insert(pr[0] + 1 if pr else 0, a)
for b in [b for b in m52.findall('barline') if b.get('location', 'right') == 'right']: m52.remove(b)
bl = ET.SubElement(m52, 'barline', {'location': 'right'}); ET.SubElement(bl, 'bar-style').text = 'light-light'
tree.write(out, encoding='UTF-8', xml_declaration=True)
print('moved', len(att), 'key change(s)')
