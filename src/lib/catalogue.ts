/**
 * The catalogue as the site sees it: one entry per published score, built from
 * src/generated/scores.json (written by scripts/build-scores.mjs) and the composer list.
 * Levels are audiences, not steps: each one is a separate reference in the catalogue.
 */
import scores from "../generated/scores.json";
import composerList from "../../contenus/compositeurs.json";

export type Level = "debutant" | "intermediaire" | "avance" | "original";
export const LEVELS: { id: Level; label: string; short: string }[] = [
  { id: "debutant", label: "Débutant", short: "Débutant" },
  { id: "intermediaire", label: "Intermédiaire", short: "Interm." },
  { id: "avance", label: "Avancé", short: "Avancé" },
  { id: "original", label: "Original", short: "Original" },
];
export const INSTRUMENTS: Record<string, string> = {
  piano: "Piano", accordeon: "Accordéon", concertina: "Concertina",
  violon: "Violon", guitare: "Guitare", harpe: "Harpe",
  flute: "Flûte", "tin-whistle": "Tin whistle", "uilleann-pipes": "Uilleann pipes",
  voix: "Voix", melodie: "Mélodie",
};
/** Instrument families of the Instruments page (`melodie` is a formation, not an instrument). */
export const FAMILIES: { label: string; members: string[] }[] = [
  { label: "Claviers et anches libres", members: ["piano", "accordeon", "concertina"] },
  { label: "Cordes", members: ["violon", "guitare", "harpe"] },
  { label: "Vents", members: ["flute", "tin-whistle", "uilleann-pipes"] },
  { label: "Voix", members: ["voix"] },
];

export type Composer = { id: string; name: string; short: string; dates?: string };
export const COMPOSERS: Record<string, Composer> = Object.fromEntries(
  Object.entries(composerList as Record<string, Omit<Composer, "id">>).map(([id, c]) => [id, { id, ...c }]),
);

export type Entry = {
  slug: string;
  title: string;
  work: string;
  composer: Composer;
  reference?: string;
  collection?: string;
  /** Formation the score is written for (meta `formation`). */
  instrument: string;
  /** Instruments that can play it (meta `instruments`, comma-separated; else the formation). */
  instruments: string[];
  /** Formations of the rows merged into this one in the lists (see ENTRIES). */
  formations: string[];
  genre?: string;
  level: Level;
  added: string;
  licence: string;
  source: string;
  transcriber: string;
  base: string;
  staves: number;
  annotations: number;
  /** Name of this version in the version tabs (meta `version`, else the level). */
  versionLabel: string;
  credit: Credit;
};

/** Origin and licence block, built by scripts/credit.mjs. */
export type Credit = { title: string; details: string; source: string; licence: string; licenceText: string; licenceUrl: string; url: string; version: string; short: string; signature: string };

type Generated = Record<string, { base: string; staves: number; annotations: number; meta: Record<string, string>; credit: Credit }>;

/** Every published score (one page each). */
export const SCORES: Entry[] = Object.entries(scores as Generated)
  .map(([slug, s]) => ({
    slug,
    title: s.meta.titre!,
    work: s.meta.oeuvre!,
    composer: COMPOSERS[s.meta.artiste!]!,
    reference: s.meta.reference,
    collection: s.meta.recueil,
    instrument: s.meta.formation!,
    instruments: (s.meta.instruments ?? s.meta.formation!).split(",").map((i) => i.trim()).filter(Boolean),
    genre: s.meta.genre || undefined,
    formations: [s.meta.formation!],
    level: s.meta.niveau as Level,
    added: s.meta.ajout ?? "",
    licence: s.meta.licence!,
    source: s.meta.source!,
    transcriber: s.meta.transcripteur!,
    base: s.base,
    staves: s.staves,
    annotations: s.annotations,
    versionLabel: s.meta.version || (LEVELS.find((l) => l.id === s.meta.niveau)?.label ?? s.meta.niveau!),
    credit: s.credit,
  }))
  .sort((a, b) => b.added.localeCompare(a.added) || a.title.localeCompare(b.title, "fr"));

/**
 * The catalogue as listed and counted: one row per work and level. Versions of the same
 * level for different formations (an air for piano and its melody alone) share one row,
 * which links to the piano version when there is one and carries every instrument.
 */
export const ENTRIES: Entry[] = (() => {
  const rows = new Map<string, Entry>();
  for (const e of SCORES) {
    const key = `${e.work}|${e.level}`;
    const row = rows.get(key);
    if (!row) { rows.set(key, { ...e }); continue; }
    const primary = e.instrument === "piano" ? e : row;
    rows.set(key, {
      ...primary,
      instruments: [...new Set([...row.instruments, ...e.instruments])],
      formations: [...new Set([primary.instrument, ...row.formations, ...e.formations])],
    });
  }
  return [...rows.values()];
})();

export const levelLabel = (id: string) => LEVELS.find((l) => l.id === id)?.label ?? id;
export const instrumentLabel = (id: string) => INSTRUMENTS[id] ?? id;

/** Other versions of the same work (same `oeuvre`), in level order. */
export function versionsOf(entry: Entry): Entry[] {
  const rank = (l: Level) => LEVELS.findIndex((x) => x.id === l);
  return SCORES.filter((e) => e.work === entry.work).sort((a, b) => rank(b.level) - rank(a.level) || Number(b.instrument === "piano") - Number(a.instrument === "piano"));
}

export const countBy = <K extends string>(key: (e: Entry) => K) =>
  ENTRIES.reduce<Record<string, number>>((acc, e) => ({ ...acc, [key(e)]: (acc[key(e)] ?? 0) + 1 }), {});

/** Number of scores per instrument tag. */
export const countByInstrument = () =>
  ENTRIES.reduce<Record<string, number>>((acc, e) => {
    for (const i of e.instruments) acc[i] = (acc[i] ?? 0) + 1;
    return acc;
  }, {});

export const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** Lower-case, accent-free text used by the catalogue search. */
export const searchText = (e: Entry) =>
  [e.title, e.composer.name, e.reference, e.collection, e.genre, instrumentLabel(e.instrument), ...e.instruments.map(instrumentLabel), levelLabel(e.level)]
    .filter(Boolean).join(" ").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export const catalogueUrl = (filters: Record<string, string> = {}) => {
  const q = new URLSearchParams(filters).toString();
  return `/fr/partitions/${q ? `?${q}` : ""}`;
};
