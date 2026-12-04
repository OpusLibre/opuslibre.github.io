// Collision check of engraved pages (user rule, 04/12/2026: no overlap is accepted anywhere in a score).
//
//   node verovio-collisions.mjs file.mei            → list of collisions, exit 1 if any
//   import { collisions } from "./verovio-collisions.mjs"; await collisions(svgPages, mei)
//
// Each page is laid out in Chromium, which gives the true box of every glyph and the true outline of every curve.
// Boxes: note heads, stems, accidentals, dots, rests, articulations, texts (directions, dynamics, tempo,
// fingerings, tuplet numbers). Curves and lines are followed point by point: slurs, ties, hairpins, beams,
// tuplet brackets, octave lines. A collision is a point of a curve inside a box, or two boxes that overlap
// (other than a note's own parts). Each one is reported with its bar number.
import fs from "fs";
import { chromium } from "playwright";

const BOX_KINDS = {
  head: "g.notehead use", stem: "g.stem > path", accid: "g.accid", dots: "g.dots", rest: "g.rest",
  artic: "g.artic", text: "g.dir, g.dynam, g.tempo, g.fing, g.tupletNum, g.harm", flag: "g.flag",
};
const LINE_KINDS = {
  slur: "g.slur > path", tie: "g.tie > path", hairpin: "g.hairpin > polyline", beam: "g.beam > polygon",
  bracket: "g.tupletBracket > polyline, g.tupletBracket > path", octave: "g.octave > polyline, g.octave > path",
};

// Runs in the page: every box and every sampled outline, with what it belongs to.
function measurePage({ BOX_KINDS, LINE_KINDS }) {
  const measureOf = el => el.closest("g.measure")?.id ?? null;
  // ids of the notes, chords, rests and beams an element belongs to (a head and its accidental share their note)
  const owners = el => { const ids = []; for (let e = el; e && e.tagName !== "svg"; e = e.parentElement)
    if (e.id && /\b(note|chord|rest|mRest|beam|slur|tie|hairpin|octave|tupletBracket|tuplet)\b/.test(e.getAttribute("class") ?? "")) ids.push(e.id); return ids; };
  const boxes = [];
  for (const [kind, sel] of Object.entries(BOX_KINDS))
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width < 0.5 && r.height < 0.5) continue;
      // a text's box is its line box (ascent + descent): keep the ink band of lower-case letters and capitals
      const shrink = kind === "text" ? r.height * 0.22 : 0;
      boxes.push({ kind, x0: r.left, y0: r.top + shrink, x1: r.right, y1: r.bottom - shrink * 0.8, owners: owners(el), measure: measureOf(el),
        label: kind === "text" ? el.textContent.trim().replace(/\s+/g, " ").slice(0, 30) : "" });
    }
  const lines = [];
  for (const [kind, sel] of Object.entries(LINE_KINDS))
    for (const el of document.querySelectorAll(sel)) {
      const m = el.getScreenCTM(), svg = el.ownerSVGElement, pts = [];
      const add = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; const q = p.matrixTransform(m); pts.push([q.x, q.y]); };
      if (el.tagName === "path") {
        const L = el.getTotalLength();
        for (let s = 0; s <= L; s += Math.max(L / 400, 4)) { const p = el.getPointAtLength(s); add(p.x, p.y); }
      } else {
        const ps = [...el.points].map(p => [p.x, p.y]);
        if (el.tagName === "polygon") ps.push(ps[0]);
        for (let i = 0; i + 1 < ps.length; i++) {
          const [a, b] = [ps[i], ps[i + 1]], n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8));
          for (let k = 0; k <= n; k++) add(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n);
        }
      }
      lines.push({ kind, owners: owners(el), measure: measureOf(el), pts });
    }
  return { boxes, lines };
}

const PAD = 0.6; // px at the check resolution: touching is not overlapping
const inside = (p, b) => p[0] > b.x0 + PAD && p[0] < b.x1 - PAD && p[1] > b.y0 + PAD && p[1] < b.y1 - PAD;
const overlap = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > PAD && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > PAD;

/**
 * @param {string[]} pages SVG pages (Verovio)
 * @param {string} mei the MEI they were engraved from (bar numbers, slur ends)
 */
export async function collisions(pages, mei) {
  const barOf = new Map([...mei.matchAll(/<measure\b[^>]*?xml:id="([^"]+)"[^>]*?>/g)].map(m => [m[1], /\bn="([^"]+)"/.exec(m[0])?.[1] ?? "?"]));
  // a slur or tie may touch the notes it starts and ends on (and their chords)
  const ends = new Map();
  for (const m of mei.matchAll(/<(slur|tie|hairpin|octave)\b([^>]*)>/g)) {
    const id = /xml:id="([^"]+)"/.exec(m[2])?.[1]; if (!id) continue;
    ends.set(id, [/startid="#([^"]+)"/.exec(m[2])?.[1], /endid="#([^"]+)"/.exec(m[2])?.[1]].filter(Boolean));
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 2000 } });
  const found = [];
  for (const [i, svg] of pages.entries()) {
    await page.setContent(`<!doctype html><body style="margin:0">${svg.replace(/<svg([^>]*?) width="[^"]*" height="[^"]*"/, '<svg$1 width="1400px" height="1980px"')}</body>`);
    const { boxes, lines } = await page.evaluate(measurePage, { BOX_KINDS, LINE_KINDS });
    const bar = id => barOf.get(id) ?? "?";
    const report = (what, a, b, at) => found.push({ page: i + 1, bar: bar(a.measure ?? b.measure), what, at });
    // 1. boxes against boxes: texts against everything; accidentals, articulations, dots against foreign marks
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
      const A = boxes[a], B = boxes[b], kinds = [A.kind, B.kind];
      if (!kinds.includes("text") && !kinds.some(k => k === "artic" || k === "dots" || k === "accid")) continue;
      if (A.owners.some(o => B.owners.includes(o))) continue; // parts of the same note, chord or beam group
      if (overlap(A, B)) report(`${A.label || A.kind} ⟂ ${B.label || B.kind}`, A, B,
        [Math.max(A.x0, B.x0), Math.max(A.y0, B.y0), Math.min(A.x1, B.x1), Math.min(A.y1, B.y1)]);
    }
    // 2. curves and lines against boxes
    for (const L of lines) {
      const own = new Set([...(ends.get(L.owners[0]) ?? [])]);
      for (const B of boxes) {
        if (L.kind === "beam" && (B.kind === "stem" || B.kind === "flag")) continue;
        if (L.kind === "beam" && B.owners.includes(L.owners[0])) continue; // its own notes
        if ((L.kind === "slur" || L.kind === "tie") && B.owners.some(o => own.has(o))) continue;
        if ((L.kind === "slur" || L.kind === "tie") && B.kind === "stem") continue; // ends sit on stems by design
        if (L.kind === "bracket" && B.owners.some(o => L.owners.includes(o))) continue;
        const hit = L.pts.find(p => inside(p, B));
        if (hit) report(`${L.kind} ⟂ ${B.label || B.kind}`, L, B, [B.x0, B.y0, B.x1, B.y1]);
      }
    }
  }
  await browser.close();
  // one line per (page, bar, what)
  const seen = new Set();
  return found.filter(f => { const k = `${f.page}|${f.bar}|${f.what}`; if (seen.has(k)) return false; seen.add(k); return true; });
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const { engrave } = await import("./verovio-layout.mjs");
  const mei = fs.readFileSync(process.argv[2], "utf8");
  const { pages } = engrave(mei);
  const list = await collisions(pages, mei);
  if (process.argv[3]) { // debug: pages with every collision circled in red, at the check resolution (1400 px wide)
    const sharp = (await import("sharp")).default;
    for (const [i, svg] of pages.entries()) {
      const marks = list.filter(c => c.page === i + 1).map(c => `<rect x="${c.at[0] - 6}" y="${c.at[1] - 6}" width="${c.at[2] - c.at[0] + 12}" height="${c.at[3] - c.at[1] + 12}" fill="none" stroke="red" stroke-width="3"/>`).join("");
      const base = await sharp(Buffer.from(svg.replace(/<svg([^>]*?) width="[^"]*" height="[^"]*"/, '<svg$1 width="1400px" height="1980px"'))).flatten({ background: "#fff" }).png().toBuffer();
      await sharp(base).composite([{ input: Buffer.from(`<svg width="1400" height="1980">${marks}</svg>`) }]).png().toFile(`${process.argv[3]}-${i + 1}.png`);
    }
  }
  for (const c of list) console.log(`p. ${c.page} m. ${c.bar} : ${c.what}`);
  console.log(`${list.length} collision(s)`);
  process.exit(list.length ? 1 : 0);
}
