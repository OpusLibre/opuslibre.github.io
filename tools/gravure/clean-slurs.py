"""Slurs that start in one voice and end in another (musicxml2ly mis-pairs them into distorted arcs): the end is moved
to the last note of the starting voice at that moment, so the phrase stays and is drawn in one voice. Dropped only when
the starting voice has no later note."""
import sys, xml.etree.ElementTree as ET
src, out = sys.argv[1], sys.argv[2]
MOVE = len(sys.argv) > 3 and sys.argv[3] == 'move'
tree = ET.parse(src)
stats = {'same': 0, 'moved': 0, 'dropped': 0}
for part in tree.getroot().findall('part'):
    # absolute time of every note
    notes = []  # (time, voice, note element, is_chord, is_rest)
    t0 = 0
    for m in part.findall('measure'):
        pos = 0; length = 0; last_start = 0
        for e in m:
            if e.tag == 'backup': pos -= int(e.findtext('duration'))
            elif e.tag == 'forward': pos += int(e.findtext('duration'))
            elif e.tag == 'note':
                d = int(e.findtext('duration') or 0)
                ch = e.find('chord') is not None; gr = e.find('grace') is not None
                start = last_start if ch else pos
                notes.append((t0 + start, e.findtext('voice'), e, ch, e.find('rest') is not None))
                if not ch and not gr: last_start = pos; pos += d
            length = max(length, pos)
        t0 += length
    open_ = {}
    for i, (t, v, n, ch, rest) in enumerate(notes):
        for nt in n.findall('notations'):
            for sl in list(nt.findall('slur')):
                num, typ = sl.get('number', '1'), sl.get('type')
                if typ == 'start':
                    if num in open_:
                        _, _, pnt, psl = open_.pop(num); pnt.remove(psl); stats['dropped'] += 1
                    open_[num] = (t, v, nt, sl)
                elif typ == 'stop':
                    st = open_.pop(num, None)
                    if not st:
                        nt.remove(sl); stats['dropped'] += 1; continue
                    ts, vs, snt, ssl = st
                    if vs == v: stats['same'] += 1; continue
                    # last note of the starting voice after the start and not after this end
                    cand = [x for x in notes if x[1] == vs and not x[3] and not x[4] and ts < x[0] <= t]
                    nt.remove(sl)
                    if cand and MOVE:
                        target = cand[-1][2]
                        tn = target.find('notations')
                        if tn is None: tn = ET.SubElement(target, 'notations')
                        ET.SubElement(tn, 'slur', {'type': 'stop', 'number': num})
                        stats['moved'] += 1
                    else:
                        snt.remove(ssl); stats['dropped'] += 1
    for _, _, pnt, psl in open_.values(): pnt.remove(psl); stats['dropped'] += 1
for n in tree.getroot().iter('note'):
    for nt in list(n.findall('notations')):
        if len(nt) == 0: n.remove(nt)
tree.write(out, encoding='UTF-8', xml_declaration=True)
print(stats)
