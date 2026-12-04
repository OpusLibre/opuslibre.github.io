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
import sharp from "sharp";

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

export function tools() {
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
  // musicxml2ly switches to \oneVoice whenever the other voice rests: auto-beams then join notes with
  // opposite stem directions (long diagonal beams). Each voice keeps one direction for the whole piece.
  body = body.replace(/\\(voiceOne|voiceTwo|voiceThree|voiceFour|oneVoice)\b(?!\s+\\Part)\s*/g, "");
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

/**
 * Rests the source hides (print-object="no": the empty part of a second voice) would be printed by
 * musicxml2ly; as <forward> they become invisible spacers.
 */
function hiddenRestsAsSpace(musicxml) {
  return musicxml.replace(/<note\b[^>]*print-object="no"[^>]*>[\s\S]*?<\/note>/g, (note) => {
    // Only rests, outside tuplets: a hidden note or a rest inside a tuplet carries the tuplet's
    // start/stop, removing it would unbalance the tuplets of the voice.
    if (!/<rest\b/.test(note) || /<time-modification>/.test(note)) return note;
    const duration = /<duration>(\d+)<\/duration>/.exec(note)?.[1];
    if (!duration) return note;
    const voice = /<voice>([^<]+)<\/voice>/.exec(note)?.[1];
    const staff = /<staff>([^<]+)<\/staff>/.exec(note)?.[1];
    return `<forward><duration>${duration}</duration>${voice ? `<voice>${voice}</voice>` : ""}${staff ? `<staff>${staff}</staff>` : ""}</forward>`;
  });
}

/**
 * One tuplet convention everywhere (user, 04/12/2026): every visible tuplet has its number and a bracket
 * (drawn rounded by opuslibre.ily); a tuplet the source hides (<notations print-object="no">) shows neither.
 */
function tupletConvention(musicxml) {
  return musicxml.replace(/<notations\b([^>]*)>([\s\S]*?)<\/notations>/g, (all, attrs, body) => {
    if (!/<tuplet\b[^>]*type="start"/.test(body)) return all;
    const hidden = /print-object="no"/.test(attrs);
    const tuplet = body.replace(/<tuplet\b([^>]*?)(\/?)>/g, (t, a, close) => {
      if (!/type="start"/.test(a)) return t;
      const clean = a.replace(/\s*(bracket|show-number)="[^"]*"/g, "");
      return `<tuplet${clean} bracket="${hidden ? "no" : "yes"}"${hidden ? ' show-number="none"' : ""}${close}>`;
    });
    return `<notations${attrs}>${tuplet}</notations>`;
  });
}

function versesMarkup(blocks) {
  if (blocks.length === 0) return "";
  const column = (text) => `\\column { ${text.trim().split(/\n\s*\n/).map((stanza) =>
    stanza.split("\n").map((l) => `\\line { ${lyString(l.trim())} }`).join(" ")).join(" \\vspace #0.7 ")} }`;
  // Verses on their own page: the music is never split between pages to make room for them.
  return `\\pageBreak\n\\markup \\fontsize #-1 \\fill-line { \\null ${blocks.map(column).join(" \\null ")} \\null }`;
}

/** Year of this edition (the score's publication date in the catalogue), shown in the page footer. */
const editionYear = (meta) => String(meta.ajout instanceof Date ? meta.ajout.getFullYear() : /\d{4}/.exec(String(meta.ajout ?? ""))?.[0] ?? new Date().getFullYear());

/** Composer, title, work and version lines shared by the music header and the cover. */
function texts(meta, composer, versionLabel) {
  const work = [meta.recueil, meta.reference].filter(Boolean).join(" · ");
  const formation = { piano: "piano", melodie: "mélodie seule" }[meta.formation] ?? meta.formation;
  // A named version that is just the formation (« Piano ») says nothing more than the score itself.
  const named = meta.version && meta.version.toLowerCase() !== formation.toLowerCase() ? meta.version : "";
  const version = versionLabel === "Original" ? `Texte original · ${formation}` : meta.version ? named : `${versionLabel} · ${formation}`;
  // On the music page an original needs no « Texte original · piano » line (user, 04/12/2026); the cover keeps it.
  const pageVersion = versionLabel === "Original" ? "" : version;
  return { work, version, pageVersion };
}

export async function cover(file, { meta, composer, work, version }) {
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

export async function editionPage(file, { credit }) {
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
 * Automatic review, part 1: what LilyPond itself says. Measures that drift (« Bar number is 102;
 * expected 90 »: voices of different lengths after conversion), over-full pages and internal errors
 * mean the engraving is wrong even if a PDF came out.
 */
const MIN_GAP = Number(process.env.OL_MIN_GAP || 1.9);

function reviewLog(stderr) {
  const rules = [
    [/Bar number is \d+; expected \d+/, "mesures décalées (voix de longueurs différentes)"],
    [/barcheck failed/i, "barre de mesure au mauvais endroit"],
    [/over-full|overfull/i, "page ou ligne trop pleine"],
    [/programming error/i, "erreur interne de LilyPond"],
    [/this Voice needs a \\voiceXx/, "voix superposées sans direction"],
    [/unterminated (tie|slur|beam)/i, "liaison ou ligature non terminée"],
  ];
  const found = new Set();
  for (const line of stderr.split("\n")) for (const [re, label] of rules) if (re.test(line)) found.add(label);
  // Density: two successive note columns closer than MIN_GAP staff spaces are too tight to read.
  // The mean gap is used: the smallest one is often two voices a hair apart (dotted rhythm against a triplet).
  const gaps = [...stderr.matchAll(/OL-SYSTEM columns=(\d+) min-gap=[\d.]+ mean-gap=([\d.]+)/g)].map((m) => Number(m[2]));
  const tight = gaps.map((g, i) => [i + 1, g]).filter(([, g]) => g < MIN_GAP);
  if (tight.length) found.add(`système(s) trop dense(s) : ${tight.map(([n, g]) => `n° ${n} (${g.toFixed(1)})`).join(", ")}`);
  if (process.env.OL_DENSITY) console.log(`densité : ${gaps.map((g) => g.toFixed(2)).join(" ")}`);
  return [...found];
}

/**
 * Automatic review, part 2: what the pages look like. Each page is rendered (Ghostscript, 40 dpi,
 * grey) and nothing may be printed in the outer 6 mm on the left and right (a system running off the
 * page), nor in the band between the music and the footer line.
 */
async function reviewPages(gs, pdf, dir) {
  const problems = [];
  const dpi = 40;
  await run(gs, ["-q", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pnggray", `-r${dpi}`, `-sOutputFile=${path.join(dir, "review-%03d.png")}`, pdf]);
  const pages = readdirSync(dir).filter((f) => /^review-\d+\.png$/.test(f)).sort();
  const mm = (v) => Math.round((v / 25.4) * dpi);
  for (const [i, f] of pages.entries()) {
    const { data, info } = await sharp(path.join(dir, f)).greyscale().raw().toBuffer({ resolveWithObject: true });
    const [w, h] = [info.width, info.height];
    const ink = (x0, x1, y0, y1) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (data[y * w + x] < 140) return true;
      return false;
    };
    if (ink(0, mm(6), 0, h) || ink(w - mm(6), w, 0, h)) problems.push(`page ${i + 1} : la musique sort des marges`);
    // The footer is the lowest line of ink; at least 4 mm of blank paper must separate it from the music.
    const rowInk = (y) => ink(mm(8), w - mm(8), y, y + 1);
    let y = h - 1;
    while (y > 0 && !rowInk(y)) y--; // bottom of the footer
    while (y > 0 && rowInk(y)) y--; // top of the footer
    let gap = 0;
    while (y > 0 && !rowInk(y)) { y--; gap++; }
    if (y > 0 && gap < mm(4)) problems.push(`page ${i + 1} : la musique touche le pied de page`);
  }
  for (const f of pages) await rm(path.join(dir, f));
  return problems;
}

/** MuseScore: MU_QT_QPA_PLATFORM=offscreen lets it run without a display. */
function findMuseScore() {
  if (process.env.MUSESCORE) return process.env.MUSESCORE;
  const local = path.join(homedir(), ".local/opt/musescore/squashfs-root/AppRun");
  return existsSync(local) ? local : "mscore";
}

const xmlText = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** House title block for MuseScore: positioned credits (title, subtitle, composer, version), no rights line. */
function museScoreXml(musicxml, { title, subtitle, composer, version, source }) {
  const W = Number(/<page-width>([\d.]+)<\/page-width>/.exec(musicxml)?.[1] ?? 1200);
  const H = Number(/<page-height>([\d.]+)<\/page-height>/.exec(musicxml)?.[1] ?? 1697);
  const margin = 90;
  const credit = (type, x, y, justify, valign, size, text, style = "") =>
    text ? `<credit page="1"><credit-type>${type}</credit-type><credit-words default-x="${x}" default-y="${y}" justify="${justify}" valign="${valign}" font-size="${size}"${style}>${xmlText(text)}</credit-words></credit>` : "";
  const credits = [
    credit("title", W / 2, H - 60, "center", "top", 24, title),
    credit("subtitle", W / 2, H - 130, "center", "top", 11, subtitle, ' font-style="italic"'),
    credit("composer", W - margin, H - 190, "right", "bottom", 11, composer),
    credit("lyricist", margin, H - 190, "left", "bottom", 8.5, version.toUpperCase(), ' letter-spacing="2"'),
  ].join("");
  let x = musicxml.replace(/<credit\b[\s\S]*?<\/credit>\s*/g, "").replace(/<movement-title>[\s\S]*?<\/movement-title>\s*/, "");
  x = /<work>/.test(x) ? x.replace(/<work>[\s\S]*?<\/work>/, `<work><work-title>${xmlText(title)}</work-title></work>`) : x;
  x = x.replace(/<source>[\s\S]*?<\/source>/, "").replace("</identification>", `<source>${xmlText(source)}</source></identification>`);
  return x.replace("<part-list>", `${credits}<part-list>`);
}

/**
 * Engraving by MuseScore itself, for scores that musicxml2ly cannot convert faithfully (dense
 * reductions, voices crossing staves, ties between voices): same house style (tools/engrave/
 * opuslibre.mss), same cover and edition page, same page review (margins, footer).
 */
export async function engraveMuseScorePdf({ musicxml, meta, composer, credit, versionLabel, slug, tolerated = [], log = console }) {
  const lily = tools();
  const dir = await mkdtemp(path.join(tmpdir(), "opuslibre-mscore-"));
  try {
    const { work, version, pageVersion } = texts(meta, composer, versionLabel);
    const sourceShort = meta.recueil ? `Source : ${meta.recueil}` : `Source : ${meta.source.split(/[,(]/)[0].trim()}`;
    const subtitle = [meta.titre_original, work].filter(Boolean).join(" · ");
    await writeFile(path.join(dir, "in.xml"), museScoreXml(musicxml, {
      title: meta.titre, subtitle, version: pageVersion,
      composer: composer.dates ? `${composer.name} (${composer.dates.replace("–", " – ")})` : composer.name,
      source: editionYear(meta),
    }));
    const env = { ...process.env, MU_QT_QPA_PLATFORM: "offscreen", QT_QPA_PLATFORM: "offscreen" };
    const extra = path.join(homedir(), ".local/opt/musescore/extra/root/usr/lib/x86_64-linux-gnu");
    if (existsSync(extra)) env.LD_LIBRARY_PATH = [extra, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");
    await run(findMuseScore(), ["-S", path.join(STYLE, "opuslibre.mss"), "-o", path.join(dir, "music.pdf"), path.join(dir, "in.xml")], { cwd: dir, env, maxBuffer: 1 << 24 });
    const problems = (await reviewPages(lily.gs, path.join(dir, "music.pdf"), dir)).filter((p) => !tolerated.some((t) => p.startsWith(t)));
    if (problems.length) {
      log.warn?.(`⚠ ${slug} : PDF MuseScore refusé à la relecture automatique — ${problems.join(" ; ")}`);
      return { rejected: problems };
    }
    const pages = Number((await run(lily.gs, ["-q", "-dNODISPLAY", "-dNOSAFER", "-c", `(${path.join(dir, "music.pdf")}) (r) file runpdfbegin pdfpagecount = quit`])).stdout.trim()) || 1;
    if (!(meta.niveau === "original" && pages > 1 && composer.dates)) return await readFile(path.join(dir, "music.pdf"));
    await cover(path.join(dir, "cover.pdf"), { meta, composer, work, version });
    await editionPage(path.join(dir, "edition.pdf"), { credit });
    await run(lily.gs, ["-q", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pdfwrite", "-dAutoRotatePages=/None",
      `-sOutputFile=${path.join(dir, "score.pdf")}`, path.join(dir, "cover.pdf"), path.join(dir, "music.pdf"), path.join(dir, "edition.pdf")]);
    return await readFile(path.join(dir, "score.pdf"));
  } catch (error) {
    log.warn?.(`⚠ ${slug} : gravure MuseScore impossible (${String(error.stderr || error.message).split("\n").filter(Boolean).slice(-2).join(" / ")}).`);
    return null;
  } finally {
    if (!process.env.OL_KEEP) await rm(dir, { recursive: true, force: true });
  }
}

/**
 * @returns {Promise<Buffer|null>} the PDF, or null if LilyPond is unavailable or failed.
 */
export async function engravePdf({ musicxml, meta, composer, credit, versionLabel, slug, tolerated = [], log = console }) {
  const t = tools();
  const dir = await mkdtemp(path.join(tmpdir(), "opuslibre-engrave-"));
  try {
    const verses = extractVerses(tupletConvention(hiddenRestsAsSpace(musicxml)));
    await writeFile(path.join(dir, "score.musicxml"), verses.musicxml);
    // Keep the source's beams when it has some (cross-staff passages); otherwise LilyPond beams by itself.
    const beaming = /<beam\b/.test(verses.musicxml) ? [] : ["--no-beaming"];
    await run(t.musicxml2ly, [...beaming, "-o", path.join(dir, "raw.ly"), path.join(dir, "score.musicxml")], { cwd: dir });
    const { body, arranger } = houseBody(await readFile(path.join(dir, "raw.ly"), "utf8"), voicePitches(musicxml));
    const { work, version, pageVersion } = texts(meta, composer, versionLabel);
    const sourceShort = meta.recueil ? `Source : ${meta.recueil}` : `Source : ${meta.source.split(/[,(]/)[0].trim()}`;
    const vars = (coverPage, withVerses = true, multiPage = false) => [
      `\\version "2.25.0"`,
      `#(ly:font-config-add-directory ${lyString(FONTS)})`,
      `olTitle = ${lyString(meta.titre)}`,
      `olOriginal = ${lyString(meta.titre_original ?? "")}`,
      `olWork = ${lyString(work)}`,
      `olComposer = ${lyString(composer.name)}`,
      `olDates = ${lyString(composer.dates ? composer.dates.replace("–", " – ") : "")}`,
      `olArranger = ${lyString(arranger ? `Accompagnement : ${arranger}` : "")}`,
      `olVersion = ${lyString(pageVersion)}`,
      `olRunning = ${lyString(`${meta.titre} — ${composer.short}`)}`,
      `olSource = ${lyString(sourceShort)}`,
      `olLicence = ${lyString(`partition libre (${credit.licence})`)}`,
      `olYear = ${lyString(editionYear(meta))}`,
      `olUrl = ${lyString(`opuslibre.github.io/fr/partitions/${slug}/`)}`,
      `olEmblem = ${lyString(path.join(STYLE, "clef.png"))}`,
      `olCover = ${coverPage ? "##t" : "##f"}`,
      `olMultiPage = ${multiPage ? "##t" : "##f"}`,
      `\\include ${lyString(path.join(STYLE, "opuslibre.ily"))}`,
      body,
      withVerses ? versesMarkup(verses.blocks) : "",
    ].join("\n");
    const engrave = async (coverPage, withVerses = true, multiPage = false) => {
      await writeFile(path.join(dir, "music.ly"), vars(coverPage, withVerses, multiPage));
      const { stderr } = await run(t.lilypond, ["-dno-point-and-click", "-o", path.join(dir, "music"), path.join(dir, "music.ly")], { cwd: dir, maxBuffer: 1 << 24 });
      const problems = reviewLog(stderr);
      problems.push(...await reviewPages(t.gs, path.join(dir, "music.pdf"), dir));
      const blocking = problems.filter((p) => !tolerated.some((t) => p.startsWith(t)));
      if (blocking.length) throw Object.assign(new Error("relecture"), { review: blocking });
      if (problems.length) log.warn?.(`⚠ ${slug} : défaut toléré (temporaire, voir TOLERATED dans build-scores.mjs) — ${problems.join(" ; ")}`);
      return readFile(path.join(dir, "music.pdf"));
    };
    const pageCount = async () => Number((await run(t.gs, ["-q", "-dNODISPLAY", "-dNOSAFER", "-c", `(${path.join(dir, "music.pdf")}) (r) file runpdfbegin pdfpagecount = quit`])).stdout.trim()) || 1;
    // Cover only for an original whose MUSIC takes several pages (verses printed after it do not count).
    let music = await engrave(false, false);
    const pages = await pageCount();
    // Traditional airs never get a cover (user, 03/12/2026): only a named composer's original.
    if (!(meta.niveau === "original" && pages > 1 && composer.dates)) {
      if (!verses.blocks.length && pages === 1) return music;
      // Music on several pages: systems balanced across the pages (verses alone on a page do not count).
      return await engrave(false, true, pages > 1);
    }

    music = await engrave(true, true, true);
    if ((await pageCount()) < 2) return await engrave(false, true, false);
    await cover(path.join(dir, "cover.pdf"), { meta, composer, work, version });
    await editionPage(path.join(dir, "edition.pdf"), { credit });
    await run(t.gs, ["-q", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pdfwrite", "-dAutoRotatePages=/None",
      `-sOutputFile=${path.join(dir, "score.pdf")}`, path.join(dir, "cover.pdf"), path.join(dir, "music.pdf"), path.join(dir, "edition.pdf")]);
    return await readFile(path.join(dir, "score.pdf"));
  } catch (error) {
    if (error.review) {
      log.warn?.(`⚠ ${slug} : PDF LilyPond refusé à la relecture automatique — ${error.review.slice(0, 4).join(" ; ")} — PDF de secours.`);
      return { rejected: error.review };
    }
    log.warn?.(`⚠ ${slug} : gravure LilyPond impossible (${String(error.stderr || error.message).split("\n").filter(Boolean).slice(-3).join(" / ")}) — PDF de secours.`);
    return null;
  } finally {
    if (!process.env.OL_KEEP) await rm(dir, { recursive: true, force: true });
    else log.log?.(`(dossier gardé : ${dir})`);
  }
}
