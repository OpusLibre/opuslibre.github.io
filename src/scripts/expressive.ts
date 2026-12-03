/**
 * Expressive playback: turns the flat Verovio MIDI (every note at velocity 90,
 * no pedal) into a performance.
 *
 * - Dynamics: `<dynam val>` of the MEI (MIDI velocity written by the MusicXML
 *   import) and `<hairpin>` ramps, placed in time with the Verovio timemap.
 * - Voicing: the top note of a right-hand chord is brought out, inner and
 *   left-hand notes are softer; a little velocity jitter.
 * - Pedal: an automatic "harmonic" pedal, changed at each new bass note of the
 *   left hand: notes ring until the next change (the scores carry no pedal marks).
 *
 * Samples: Salamander Grand Piano V3 (Alexander Holm, CC BY 3.0), one sample
 * every minor third, served by the site. Two sets: Opus stereo 48 kHz with 4
 * velocity layers (public/audio/salamander-hq/), and a WAV mono 24 kHz set
 * with 3 layers (public/audio/salamander/) for browsers that cannot decode
 * Opus in WebM. Only the samples a score needs are loaded.
 */
import type { Midi } from "@tonejs/midi";

export interface SampleSet {
  base: string;
  ext: string;
  /** Salamander velocity layers, softest first. */
  layers: number[];
  /** Upper MIDI velocity of each layer but the last. */
  limits: number[];
  /** Sampled notes, when they differ from the piano set (one every minor third, A0–C8). */
  notes?: string[];
}
export const HQ: SampleSet = { base: "/audio/salamander-hq/", ext: "webm", layers: [4, 8, 12, 15], limits: [42, 62, 88] };
export const LIGHT: SampleSet = { base: "/audio/salamander/", ext: "wav", layers: [5, 10, 15], limits: [52, 82] };
const PIANO_NOTES = ["A0", "C1", "D#1", "F#1", "A1", "C2", "D#2", "F#2", "A2", "C3", "D#3", "F#3", "A3", "C4", "D#4", "F#4", "A4", "C5", "D#5", "F#5", "A5", "C6", "D#6", "F#6", "A6", "C7", "D#7", "F#7", "A7", "C8"];
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const midiOf = (name: string): number => {
  const m = /^([A-G]#?)(-?\d)$/.exec(name)!;
  return NAMES.indexOf(m[1]!) + 12 * (Number(m[2]) + 1);
};
/**
 * Tin whistle sound: Baroque soprano recorder of the Versilian Community Sample Library
 * (VCSL, CC0), the closest free recording of a fipple flute: sustained notes C5–C7, retuned,
 * trimmed to 2.5 s, mono 24 kHz WAV (public/audio/flute-a-bec/).
 */
export const WHISTLE: SampleSet = {
  base: "/audio/flute-a-bec/", ext: "wav", layers: [1], limits: [],
  notes: ["C5", "D5", "E5", "F#5", "G#5", "A#5", "C6", "D6", "E6", "F#6", "G6", "A#6", "C7"],
};

export interface PerformedNote {
  name: string;
  midi: number;
  time: number;
  duration: number;
  /** 0–127 */
  velocity: number;
  track: number;
}

type TimemapEntry = { tstamp: number; qstamp: number; measureOn?: string };
type Toolkit = { renderToTimemap(options?: object): TimemapEntry[] };

/** Velocity layer (index in set.layers) for a MIDI velocity. */
export function layerOf(velocity: number, set: SampleSet): number {
  const i = set.limits.findIndex((limit) => velocity < limit);
  return i === -1 ? set.layers.length - 1 : i;
}

/** Sample note (key of the sampler) closest to a MIDI pitch. */
export function nearestSample(midi: number, set?: SampleSet): string {
  const notes = set?.notes ?? PIANO_NOTES;
  let best = 0;
  for (let i = 1; i < notes.length; i += 1) if (Math.abs(midiOf(notes[i]!) - midi) < Math.abs(midiOf(notes[best]!) - midi)) best = i;
  return notes[best]!;
}

/**
 * Melody played on a tin whistle: the notes as written, an octave up (the whistle sounds
 * an octave above its written range), no pedal, a little breath between repeated notes.
 */
export function performWhistle(midi: Midi): PerformedNote[] {
  return midi.tracks.flatMap((track, i) => track.notes.map((n) => ({
    name: n.name, midi: n.midi + 12, time: n.time, duration: Math.max(0.05, n.duration * 0.92), velocity: 100, track: i,
  }))).map((n) => ({ ...n, name: NAMES[n.midi % 12]! + String(Math.floor(n.midi / 12) - 1) }));
}

/** Sample urls (per layer) restricted to the samples these notes need. */
export function samplerUrls(notes: PerformedNote[], set: SampleSet): Record<string, string>[] {
  const needed = set.layers.map(() => new Set<string>());
  for (const n of notes) needed[layerOf(n.velocity, set)]!.add(nearestSample(n.midi, set));
  return set.layers.map((v, i) => Object.fromEntries([...needed[i]!].map((s) => [s, `${set.base}${s.replace("#", "s")}v${v}.${set.ext}`])));
}

type Mark = { ms: number; vel: number };
type Ramp = { from: number; to: number; dir: 1 | -1 };

/** Dynamic marks and hairpins per staff, in milliseconds. */
function dynamics(mei: string, tk: Toolkit): { marks: Map<number, Mark[]>; ramps: Map<number, Ramp[]> } {
  const marks = new Map<number, Mark[]>();
  const ramps = new Map<number, Ramp[]>();
  const map = tk.renderToTimemap({ includeMeasures: true });
  const measureQ = new Map<string, number>();
  for (const e of map) if (e.measureOn) measureQ.set(e.measureOn, e.qstamp);
  const points = map.map((e) => [e.qstamp, e.tstamp] as const).sort((a, b) => a[0] - b[0]);
  const msAt = (q: number): number => {
    if (points.length === 0) return 0;
    if (q <= points[0]![0]) return points[0]![1];
    for (let i = 1; i < points.length; i += 1) {
      const [q1, t1] = points[i]!;
      const [q0, t0] = points[i - 1]!;
      if (q <= q1) return q1 === q0 ? t1 : t0 + ((q - q0) / (q1 - q0)) * (t1 - t0);
    }
    const [qa, ta] = points[points.length - 2] ?? points[0]!;
    const [qb, tb] = points[points.length - 1]!;
    return qb === qa ? tb : tb + ((q - qb) / (qb - qa)) * (tb - ta);
  };
  const doc = new DOMParser().parseFromString(mei, "application/xml");
  const measures = Array.from(doc.getElementsByTagName("measure"));
  const unitBefore = (el: Element): number => {
    // Last meter unit declared before this element (scoreDef/staffDef/meterSig), 4 by default.
    let unit = 4;
    const walker = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_ELEMENT);
    for (let n = walker.currentNode as Element | null; n && n !== el; n = walker.nextNode() as Element | null) {
      const u = n.getAttribute("meter.unit") ?? (n.localName === "meterSig" ? n.getAttribute("unit") : null);
      if (u) unit = Number(u) || unit;
    }
    return unit;
  };
  const units = new Map<Element, number>();
  let unit = 4;
  let lastScanned: Element | undefined;
  for (const m of measures) {
    // Meter changes are rare: rescan only when a scoreDef sits between measures.
    const prev = m.previousElementSibling;
    if (lastScanned === undefined || (prev && prev.localName === "scoreDef")) unit = unitBefore(m);
    units.set(m, unit);
    lastScanned = m;
  }
  const qOf = (m: Element, tstamp: string | null): number | undefined => {
    const id = m.getAttribute("xml:id");
    const start = id ? measureQ.get(id) : undefined;
    if (start === undefined) return undefined;
    const beat = Number(tstamp ?? "1");
    return start + (Number.isFinite(beat) ? beat - 1 : 0) * (4 / (units.get(m) ?? 4));
  };
  measures.forEach((m, index) => {
    for (const d of Array.from(m.getElementsByTagName("dynam"))) {
      const val = Number(d.getAttribute("val"));
      const q = qOf(m, d.getAttribute("tstamp"));
      if (!Number.isFinite(val) || val <= 0 || q === undefined) continue;
      for (const s of (d.getAttribute("staff") ?? "1").split(/\s+/)) {
        const staff = Number(s);
        marks.set(staff, [...(marks.get(staff) ?? []), { ms: msAt(q), vel: val }]);
      }
    }
    for (const h of Array.from(m.getElementsByTagName("hairpin"))) {
      const q0 = qOf(m, h.getAttribute("tstamp"));
      const end = /^(\d+)m\+([\d.]+)$/.exec(h.getAttribute("tstamp2") ?? "");
      if (q0 === undefined || !end) continue;
      const target = measures[index + Number(end[1])];
      const q1 = target ? qOf(target, end[2]!) : undefined;
      if (q1 === undefined || q1 <= q0) continue;
      const dir = h.getAttribute("form") === "dim" ? -1 : 1;
      for (const s of (h.getAttribute("staff") ?? "1").split(/\s+/)) {
        const staff = Number(s);
        ramps.set(staff, [...(ramps.get(staff) ?? []), { from: msAt(q0), to: msAt(q1), dir }]);
      }
    }
  });
  for (const list of marks.values()) list.sort((a, b) => a.ms - b.ms);
  return { marks, ramps };
}

/** Builds the performance of a Verovio MIDI from its MEI. */
export function perform(midi: Midi, mei: string, tk: Toolkit): PerformedNote[] {
  const { marks, ramps } = dynamics(mei, tk);
  const all = [...marks.values()].flat().sort((a, b) => a.ms - b.ms);
  const levelAt = (staff: number, ms: number): number => {
    const list = marks.get(staff)?.length ? marks.get(staff)! : all;
    let vel = 64;
    let next: Mark | undefined;
    for (const m of list) {
      if (m.ms <= ms + 1) vel = m.vel;
      else { next = m; break; }
    }
    for (const r of ramps.get(staff) ?? ramps.get(1) ?? []) {
      if (ms > r.from && ms < r.to) {
        const goal = next && next.ms >= r.to - 50 && Math.sign(next.vel - vel) === r.dir ? next.vel : vel + 18 * r.dir;
        return vel + ((ms - r.from) / (r.to - r.from)) * (goal - vel);
      }
    }
    return vel;
  };

  const notes: PerformedNote[] = [];
  midi.tracks.forEach((track, i) => {
    const byOnset = new Map<number, typeof track.notes>();
    for (const n of track.notes) {
      const key = Math.round(n.time * 100);
      byOnset.set(key, [...(byOnset.get(key) ?? []), n]);
    }
    for (const chord of byOnset.values()) {
      const top = Math.max(...chord.map((n) => n.midi));
      const bottom = Math.min(...chord.map((n) => n.midi));
      for (const n of chord) {
        let v = levelAt(i + 1, n.time * 1000);
        if (i === 0) v += n.midi === top ? 8 : -6;
        else v += n.midi === bottom ? -2 : -10;
        v += (Math.random() - 0.5) * 6;
        notes.push({ name: n.name, midi: n.midi, time: n.time, duration: n.duration, velocity: Math.max(12, Math.min(124, Math.round(v))), track: i });
      }
    }
  });

  // Automatic pedal: a new pedal at each change of the lowest left-hand note.
  const left = midi.tracks[1]?.notes ?? [];
  const onsets = new Map<number, number>();
  for (const n of left) {
    const key = Math.round(n.time * 100);
    onsets.set(key, Math.min(onsets.get(key) ?? 999, n.midi));
  }
  const changes: number[] = [];
  let bass = -1;
  let last = -10;
  for (const [key, low] of [...onsets.entries()].sort((a, b) => a[0] - b[0])) {
    const t = key / 100;
    if (low !== bass || t - last > 2) changes.push(t);
    bass = low;
    last = t;
  }
  changes.push(midi.duration + 1);
  for (const n of notes) {
    const next = changes.find((t) => t > n.time + 0.02);
    if (next === undefined) continue;
    const pedalled = next - n.time - 0.04;
    if (pedalled > n.duration) n.duration = Math.min(pedalled, n.duration + 3);
  }
  return notes;
}
