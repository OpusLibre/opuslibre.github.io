/**
 * Printed score (PDF) in the Opus Libre house style, engraved with LilyPond.
 *
 *   score.musicxml ──musicxml2ly──▶ .ly ──house style (tools/engrave/opuslibre.ily)──▶ lilypond ──▶ music.pdf
 *
 * Layout (user, 03/12/2026):
 * - « feuillet » by default: no cover; title block on the first page, the edition in one discreet
 *   footer line (pen clef + OPUS LIBRE · ÉDITION, source, licence);
 * - « édition » only for an ORIGINAL version whose music takes several pages: a cover (composer and
 *   work at the centre, the edition small at the foot) before the music, and an edition page after it.
 *
 * Tools: LILYPOND (default `lilypond` on PATH) and its musicxml2ly next to it; Ghostscript to join the
 * pages (`gs`, or the one bundled in the LilyPond release). Returns null when LilyPond is missing or
 * fails, so the caller can fall back to the screen engraving.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const STYLE = path.join(root, "tools/engrave");
const FONTS = path.join(STYLE, "fonts");

/** LILYPOND, else a release unpacked in ~/.local/opt/lilypond-<version>/ (local machines), else `lilypond` on PATH. */
function findLilypond() {
  if (process.env.LILYPOND) return process.env.LILYPOND;
  const opt = path.join(homedir(), ".local/opt");
  const local = existsSync(opt) ? readdirSync(opt).filter((d) => /^lilypond-\d/.test(d)).sort().reverse() : [];
  return local.length ? path.join(opt, local[0], "bin/lilypond") : "lilypond";
}

function tools() {
  const lilypond = findLilypond();
  const bin = path.dirname(lilypond);
  const sibling = (name) => (bin !== "." && existsSync(path.join(bin, name)) ? path.join(bin, name) : name);
  const bundledGs = bin !== "." ? path.join(bin, "../libexec/gs") : "";
  return { lilypond, musicxml2ly: sibling("musicxml2ly"), gs: process.env.GS || (bundledGs && existsSync(bundledGs) ? bundledGs : "gs") };
}

const lyString = (s) => `"${String(s ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Mean pitch of each MusicXML voice, to put the higher voice of a staff stems-up. */
function voicePitches(musicxml) {
  const sums = new Map();
  for (const note of musicxml.match(/<note\b[\s\S]*?<\/note>/g) ?? []) {
    const voice = /<voice>(\d+)<\/voice>/.exec(note)?.[1];
    const step = /<step>([A-G])<\/step>/.exec(note)?.[1];
    const octave = /<octave>(-?\d+)<\/octave>/.exec(note)?.[1];
    if (!voice || !step || !octave) continue;
    const alter = Number(/<alter>(-?[\d.]+)<\/alter>/.exec(note)?.[1] ?? 0);
    const s = sums.get(voice) ?? [0, 0];
    sums.set(voice, [s[0] + 12 * (Number(octave) + 1) + STEPS[step] + alter, s[1] + 1]);
  }
  return new Map([...sums].map(([v, [t, n]]) => [v, t / n]));
}

/** musicxml2ly output → body for the house style: no header, voices of each staff ordered by pitch. */
function houseBody(ly, pitches) {
  const arranger = /\n\s*arranger\s*=\s*"([^"]*)"/.exec(ly)?.[1] ?? "";
  let body = ly.replace(/\\version\s+"[^"]*"\s*/, "").replace(/\\header\s*\{[\s\S]*?\n\}\s*/, "").replace(/\\pointAndClickOff\s*/, "")
    // musicxml2ly's staff size and \\paper would reset the house fonts and margins.
    .replace(/#\(set-global-staff-size [^)]*\)\s*/, "").replace(/\\paper\s*\{[^}]*\}\s*/, "")
    // Line and page breaks of the source's layout (MuseScore): LilyPond lays out the page itself.
    .replace(/\\(pageBreak|break)\b/g, "");
  // In each staff, \voiceOne goes to the voice with the higher mean pitch.
  body = body.replace(/\\context Staff\s*=\s*"[^"]*"\s*<<[\s\S]*?>>/g, (staff) => {
    const voices = [...staff.matchAll(/\\voice(One|Two|Three|Four)\s+\\(Part\w+Voice(\w+))/g)];
    if (voices.length !== 2) return staff;
    const num = (w) => ({ One: 1, Two: 2, Three: 3, Four: 4, Five: 5, Six: 6, Seven: 7, Eight: 8 })[w] ?? w;
    const [a, b] = voices.map((m) => ({ name: m[2], pitch: pitches.get(String(num(m[3]))) ?? 0 }));
    const [high, low] = a.pitch >= b.pitch ? [a, b] : [b, a];
    return staff.replace(new RegExp(`\\\\voice\\w+\\s+\\\\${high.name}\\b`), `\\voiceOne \\${high.name}`)
      .replace(new RegExp(`\\\\voice\\w+\\s+\\\\${low.name}\\b`), `\\voiceTwo \\${low.name}`);
  });
  return { body, arranger };
}

/**
 * Long text directions (song verses printed after the music, a translation) would stretch a single
 * measure across the page: they leave the music and are set as text blocks after it, side by side.
 */
function extractVerses(musicxml) {
  const blocks = [];
  const clean = musicxml.replace(/<direction\b[\s\S]*?<\/direction>/g, (d) => {
    const words = [...d.matchAll(/<words[^>]*>([\s\S]*?)<\/words>/g)].map((m) => m[1]).join("");
    if (words.length <= 60) return d;
    blocks.push(words.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&apos;/g, "'").replace(/&quot;/g, '"'));
    return "";
  });
  return { musicxml: clean, blocks };
}

function versesMarkup(blocks) {
  if (blocks.length === 0) return "";
  const column = (text) => `\\column { ${text.trim().split(/\n\s*\n/).map((stanza) =>
    stanza.split("\n").map((l) => `\\line { ${lyString(l.trim())} }`).join(" ")).join(" \\vspace #0.7 ")} }`;
  return `\\markup \\fontsize #-1 \\fill-line { \\null ${blocks.map(column).join(" \\null ")} \\null }`;
}

/** Composer, title, work and version lines shared by the music header and the cover. */
function texts(meta, composer, versionLabel) {
  const work = [meta.recueil, meta.reference].filter(Boolean).join(" · ");
  const formation = { piano: "piano", melodie: "mélodie seule" }[meta.formation] ?? meta.formation;
  const version = versionLabel === "Original" ? `Texte original · ${formation}` : `${versionLabel}${meta.version ? "" : ` · ${formation}`}`;
  return { work, version };
}

async function cover(file, { meta, composer, work, version }) {
  const doc = new PDFDocument({ size: "A4", margin: 0, info: { Title: `${meta.titre} — ${composer.name} — Opus Libre` } });
  const done = new Promise((resolve) => doc.on("end", resolve));
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));
  doc.registerFont("R", path.join(FONTS, "LibreBaskerville.ttf"));
  doc.registerFont("I", path.join(FONTS, "LibreBaskerville-Italic.ttf"));
  const INK = "#16181d", MUTED = "#6b6b6b", RULE = "#9a9a9a";
  const W = doc.page.width, H = doc.page.height, cx = W / 2, maxW = W - 150;
  const center = (text, y, font, size, color = INK, spacing = 0) => {
    doc.font(font).fontSize(size);
    let s = size;
    while (s > 6 && doc.fontSize(s).widthOfString(text, { characterSpacing: spacing * s / size }) > maxW) s -= 0.5;
    const sp = spacing * s / size;
    const w = doc.widthOfString(text, { characterSpacing: sp });
    doc.fillColor(color).text(text, cx - w / 2, y + (size - s) / 2, { characterSpacing: sp, lineBreak: false });
  };
  const rule = (y, half) => doc.moveTo(cx - half, y).lineTo(cx + half, y).lineWidth(0.5).strokeColor(RULE).stroke();

  doc.rect(0, 0, W, H).fill("#f6f1e7");
  doc.rect(28, 28, W - 56, H - 56).lineWidth(0.8).strokeColor(INK).stroke();
  doc.rect(33, 33, W - 66, H - 66).lineWidth(0.3).strokeColor(INK).stroke();

  // A person: first names small above the surname; a tradition (« Traditionnel irlandais »): one line.
  const words = composer.name.split(" ");
  if (composer.dates && words.length > 1) {
    center(words.slice(0, -1).join(" ").toUpperCase(), 250, "R", 13, INK, 5);
    center(words.at(-1).toUpperCase(), 272, "R", 56, INK, 14);
    center(composer.dates.replace("–", " – "), 346, "I", 9, MUTED);
  } else {
    center(composer.name.toUpperCase(), 290, "R", 30, INK, 8);
  }
  rule(388, 22);
  center(meta.titre, 420, "I", 28);
  const sub = [meta.titre_original, work].filter(Boolean).join("  ·  ").toUpperCase();
  if (sub) center(sub, 466, "R", 7.5, MUTED, 2.5);
  center(version, 520, "I", 10.5, MUTED);

  // The edition stays discreet: pen clef beside OPUS LIBRE · ÉDITION, centred on the capitals.
  const label = "OPUS LIBRE  ·  ÉDITION", ls = 7.5, sp = ls * 0.35;
  doc.font("R").fontSize(ls);
  const f = doc._font, capMid = ((f.ascender - f.capHeight / 2) / 1000) * ls;
  const lw = doc.widthOfString(label, { characterSpacing: sp });
  const mh = ls * 2.6, mw = mh * 0.8, gap = ls * 0.9, yCap = H - 92;
  const x0 = cx - (mw + gap + lw) / 2;
  doc.image(path.join(STYLE, "clef.png"), x0, yCap - mh / 2, { fit: [mw, mh], align: "right", valign: "center" });
  doc.fillColor(MUTED).text(label, x0 + mw + gap, yCap - capMid, { characterSpacing: sp, lineBreak: false });
  center("opuslibre.github.io", yCap + 18, "R", 6.5, "#8a8a8a", 1.2);
  doc.end();
  await done;
  await writeFile(file, Buffer.concat(chunks));
}

async function editionPage(file, { credit }) {
  const doc = new PDFDocument({ size: "A4", margin: 0 });
  const done = new Promise((resolve) => doc.on("end", resolve));
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));
  doc.registerFont("R", path.join(FONTS, "LibreBaskerville.ttf"));
  const W = doc.page.width;
  let y = 300;
  const block = (title, text) => {
    doc.font("R").fontSize(7.5).fillColor("#16181d");
    const tw = doc.widthOfString(title.toUpperCase(), { characterSpacing: 3 });
    doc.text(title.toUpperCase(), (W - tw) / 2, y, { characterSpacing: 3, lineBreak: false });
    y += 22;
    doc.fontSize(9.5).fillColor("#6b6b6b").text(text, 110, y, { width: W - 220, align: "center", lineGap: 3 });
    y = doc.y + 30;
  };
  block("Source", credit.source);
  block("Partition libre", `${credit.licence} : ${credit.licenceText.replace(/^Partition libre : /, "")}`);
  block("Opus Libre", "La musique du domaine public, libre pour tous.\nopuslibre.github.io");
  doc.end();
  await done;
  await writeFile(file, Buffer.concat(chunks));
}

/**
 * @returns {Promise<Buffer|null>} the PDF, or null if LilyPond is unavailable or failed.
 */
export async function engravePdf({ musicxml, meta, composer, credit, versionLabel, slug, log = console }) {
  const t = tools();
  const dir = await mkdtemp(path.join(tmpdir(), "opuslibre-engrave-"));
  try {
    const verses = extractVerses(musicxml);
    await writeFile(path.join(dir, "score.musicxml"), verses.musicxml);
    // Keep the source's beams when it has some (cross-staff passages); otherwise LilyPond beams by itself.
    const beaming = /<beam\b/.test(verses.musicxml) ? [] : ["--no-beaming"];
    await run(t.musicxml2ly, [...beaming, "-o", path.join(dir, "raw.ly"), path.join(dir, "score.musicxml")], { cwd: dir });
    const { body, arranger } = houseBody(await readFile(path.join(dir, "raw.ly"), "utf8"), voicePitches(musicxml));
    const { work, version } = texts(meta, composer, versionLabel);
    const sourceShort = meta.recueil ? `Source : ${meta.recueil}` : `Source : ${meta.source.split(/[,(]/)[0].trim()}`;
    const vars = (coverPage, withVerses = true) => [
      `\\version "2.25.0"`,
      `#(ly:font-config-add-directory ${lyString(FONTS)})`,
      `olTitle = ${lyString(meta.titre)}`,
      `olOriginal = ${lyString(meta.titre_original ?? "")}`,
      `olWork = ${lyString(work)}`,
      `olComposer = ${lyString(composer.name)}`,
      `olDates = ${lyString(composer.dates ? composer.dates.replace("–", " – ") : "")}`,
      `olArranger = ${lyString(arranger ? `Accompagnement : ${arranger}` : "")}`,
      `olVersion = ${lyString(version)}`,
      `olRunning = ${lyString(`${meta.titre} — ${composer.short}`)}`,
      `olSource = ${lyString(sourceShort)}`,
      `olLicence = ${lyString(`partition libre (${credit.licence})`)}`,
      `olUrl = ${lyString(`opuslibre.github.io/fr/partitions/${slug}/`)}`,
      `olEmblem = ${lyString(path.join(STYLE, "clef.png"))}`,
      `olCover = ${coverPage ? "##t" : "##f"}`,
      `\\include ${lyString(path.join(STYLE, "opuslibre.ily"))}`,
      body,
      withVerses ? versesMarkup(verses.blocks) : "",
    ].join("\n");
    const engrave = async (coverPage, withVerses = true) => {
      await writeFile(path.join(dir, "music.ly"), vars(coverPage, withVerses));
      await run(t.lilypond, ["-dno-point-and-click", "-o", path.join(dir, "music"), path.join(dir, "music.ly")], { cwd: dir, maxBuffer: 1 << 24 });
      return readFile(path.join(dir, "music.pdf"));
    };
    // Cover only for an original whose MUSIC takes several pages (verses printed after it do not count).
    let music = await engrave(false, false);
    const counted = await run(t.gs, ["-q", "-dNODISPLAY", "-dNOSAFER", "-c", `(${path.join(dir, "music.pdf")}) (r) file runpdfbegin pdfpagecount = quit`]);
    const pages = Number(counted.stdout.trim()) || 1;
    if (!(meta.niveau === "original" && pages > 1)) return verses.blocks.length ? await engrave(false) : music;

    music = await engrave(true);
    await cover(path.join(dir, "cover.pdf"), { meta, composer, work, version });
    await editionPage(path.join(dir, "edition.pdf"), { credit });
    await run(t.gs, ["-q", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pdfwrite", "-dAutoRotatePages=/None",
      `-sOutputFile=${path.join(dir, "score.pdf")}`, path.join(dir, "cover.pdf"), path.join(dir, "music.pdf"), path.join(dir, "edition.pdf")]);
    return await readFile(path.join(dir, "score.pdf"));
  } catch (error) {
    log.warn?.(`⚠ ${slug} : gravure LilyPond impossible (${String(error.stderr || error.message).split("\n").filter(Boolean).slice(-3).join(" / ")}) — PDF de secours.`);
    return null;
  } finally {
    if (!process.env.OL_KEEP) await rm(dir, { recursive: true, force: true });
    else log.log?.(`(dossier gardé : ${dir})`);
  }
}
