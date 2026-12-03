#!/usr/bin/env python3
"""Extract the melody of a piano score into a one-staff score.

Keeps staff 1, voice 1 (the tune), its lyrics and the directions written on staff 1
(tempo, dynamics, words). Everything on staff 2 and the other voices of staff 1 is dropped.
The kept voice must fill each measure, as `transcription check` guarantees.

    python tools/arrangement/melody_only.py piano.musicxml melody.musicxml [--name "Mélodie"]
"""
import argparse
import xml.etree.ElementTree as ET


def duration(el: ET.Element) -> int:
    d = el.find("duration")
    return int(d.text) if d is not None and d.text else 0


def on_staff(el: ET.Element, staff: str) -> bool:
    s = el.find("staff")
    return s is None or s.text == staff


STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def pitch(note: ET.Element) -> float:
    p = note.find("pitch")
    if p is None:
        return -1
    alter = p.findtext("alter")
    return int(p.findtext("octave")) * 12 + STEPS[p.findtext("step")] + (float(alter) if alter else 0)


def top_notes(notes: list[ET.Element]) -> list[ET.Element]:
    """Keep the highest note of each chord (the tune is on top in the right hand)."""
    groups: list[list[ET.Element]] = []
    for n in notes:
        if n.find("chord") is not None and groups:
            groups[-1].append(n)
        else:
            groups.append([n])
    out = []
    for g in groups:
        top = max(g, key=pitch)
        for c in top.findall("chord"):
            top.remove(c)
        if top is not g[0]:  # the first note carries what belongs to the whole chord
            for tag in ("lyric", "notations", "beam"):
                if top.find(tag) is None:
                    for el in g[0].findall(tag):
                        top.append(el)
        out.append(top)
    return out


def melody_measure(measure: ET.Element, voice: str) -> None:
    cursor = 0  # position of the reading head in the original measure
    melody_at = 0  # position reached by the kept voice
    kept: list[ET.Element] = []
    for el in list(measure):
        tag = el.tag
        if tag == "backup":
            cursor -= duration(el)
        elif tag == "forward":
            cursor += duration(el)
        elif tag == "note":
            is_chord = el.find("chord") is not None
            v = el.find("voice")
            if on_staff(el, "1") and (v is None or v.text == voice):
                kept.append(el)
                if not is_chord:
                    melody_at = cursor + duration(el)
            if not is_chord:
                cursor += duration(el)
        elif tag == "attributes":
            for staves in el.findall("staves"):
                el.remove(staves)
            for child in list(el):
                if child.tag in ("clef", "staff-details", "transpose") and child.get("number") not in (None, "1"):
                    el.remove(child)
            for child in el:
                child.attrib.pop("number", None)
            kept.append(el)
        elif tag == "direction":
            if not on_staff(el, "1"):
                continue
            gap = cursor - melody_at
            if gap:
                offset = el.find("offset")
                base = int(offset.text) if offset is not None and offset.text else 0
                if offset is None:
                    offset = ET.SubElement(el, "offset")
                offset.text = str(base + gap)
            kept.append(el)
        else:  # barline, print, sound, harmony…
            kept.append(el)
    for el in list(measure):
        measure.remove(el)
    notes = [el for el in kept if el.tag == "note"]
    tops = set(map(id, top_notes(notes)))
    kept = [el for el in kept if el.tag != "note" or id(el) in tops]
    for el in kept:
        for staff in el.findall("staff"):
            el.remove(staff)
        v = el.find("voice") if el.tag == "note" else None
        if v is not None:
            v.text = "1"
        measure.append(el)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source")
    ap.add_argument("target")
    ap.add_argument("--voice", default="1", help="voice of staff 1 that carries the tune (default 1)")
    ap.add_argument("--name", default="Mélodie", help="part name")
    args = ap.parse_args()

    tree = ET.parse(args.source)
    root = tree.getroot()
    parts = root.findall("part")
    if len(parts) != 1:
        raise SystemExit(f"expected one piano part, found {len(parts)}")
    for measure in parts[0].findall("measure"):
        melody_measure(measure, args.voice)
    for name in root.iter("part-name"):
        name.text = args.name
    for abbr in root.iter("part-abbreviation"):
        abbr.text = ""
    # Systems and pages were laid out for two staves: let the engraver redo them.
    for measure in parts[0].findall("measure"):
        for p in measure.findall("print"):
            measure.remove(p)
    ET.indent(tree)
    tree.write(args.target, encoding="UTF-8", xml_declaration=True)


if __name__ == "__main__":
    main()
