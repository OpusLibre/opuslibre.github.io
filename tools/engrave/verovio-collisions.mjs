// Collisions of engraved pages: found, then resolved (user rule, 04/12/2026: no overlap anywhere in a score).
//
//   node verovio-collisions.mjs file.mei [debug-prefix]   → remaining collisions after resolution, exit 1 if any
//   import { resolveCollisions } from "./verovio-collisions.mjs"; const { pages, remaining } = await resolveCollisions(svgPages, mei)
//
// Each page is laid out in Chromium, which gives the true box of every glyph and the true outline of every curve.
// Boxes: note heads, stems, flags, accidentals, dots, rests, articulations, texts (directions, dynamics, tempo,
// fingerings, tuplet numbers). Outlines followed point by point: slurs, ties, hairpins, beams, tuplet brackets,
// octave lines. A collision is a point of an outline inside a box, or two boxes that overlap (other than the parts
// of one note or chord). Resolution, repeated until nothing moves:
//   - a text (direction, dynamic, fingering, tuplet number) moves away from what it touches, vertically;
//   - a slur deepens (its control points move away from the notes), a tie is shortened at the end that touches;
//   - a hairpin moves away vertically.
// What cannot be resolved that way (a beam through a head, two accidentals) is reported with its bar number.
import fs from "fs";
import { chromium } from "playwright";

const SPEC = {
  boxes: {
    head: "g.notehead use", stem: "g.stem > path", accid: "g.accid", dots: "g.dots", rest: "g.rest",
    artic: "g.artic", flag: "g.flag", text: "g.dir, g.dynam, g.tempo, g.fing, g.harm", tnum: "g.tupletNum",
  },
  lines: {
    slur: "g.slur > path", tie: "g.tie > path", hairpin: "g.hairpin > polyline", beam: "g.beam > polygon",
    bracket: "g.tupletBracket > polyline, g.tupletBracket > path", octave: "g.octave > polyline, g.octave > path",
  },
};

// Runs in the page. Finds the collisions; with `fix`, moves things once and says whether anything moved.
function pass({ SPEC, ends, fix }) {
  const PAD = 0.6;
  const inside = (p, b) => p[0] > b.x0 + PAD && p[0] < b.x1 - PAD && p[1] > b.y0 + PAD && p[1] < b.y1 - PAD;
  const overlap = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > PAD && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > PAD;
  const measureOf = el => el.closest("g.measure")?.id ?? null;
  const owners = el => { const ids = []; for (let e = el; e && e.tagName !== "svg"; e = e.parentElement)
    if (e.id && /\b(note|chord|rest|mRest|beam|slur|tie|hairpin|octave|tupletBracket|tupletNum|tuplet|dir|dynam|tempo|fing)\b/.test(e.getAttribute("class") ?? "")) ids.push(e.id); return ids; };
  const staffMid = el => { // vertical middle of the staff the element belongs to (or the nearest one)
    const st = el.closest("g.staff");
    const lines = st ? [...st.querySelectorAll(":scope > path")].map(p => p.getBoundingClientRect()) : [];
    if (lines.length) return (lines[0].top + lines.at(-1).bottom) / 2;
    const r = el.getBoundingClientRect(), y = (r.top + r.bottom) / 2;
    const m = el.closest("g.measure"); if (!m) return y;
    let best = null;
    for (const s of m.querySelectorAll("g.staff")) { const ls = [...s.querySelectorAll(":scope > path")].map(p => p.getBoundingClientRect());
      if (!ls.length) continue; const mid = (ls[0].top + ls.at(-1).bottom) / 2; if (best === null || Math.abs(mid - y) < Math.abs(best - y)) best = mid; }
    return best ?? y;
  };
  const boxes = [];
  for (const [kind, sel] of Object.entries(SPEC.boxes))
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width < 0.5 && r.height < 0.5) continue;
      // a text's box is its line box: keep the ink band
      const textual = kind === "text" || kind === "tnum";
      const top = textual ? r.height * 0.3 : 0, bottom = textual ? r.height * 0.22 : 0;
      boxes.push({ kind, el: textual ? el : el, x0: r.left, y0: r.top + top, x1: r.right, y1: r.bottom - bottom, owners: owners(el), measure: measureOf(el),
        label: textual ? el.textContent.trim().replace(/\s+/g, " ").slice(0, 30) : kind });
    }
  const lines = [];
  for (const [kind, sel] of Object.entries(SPEC.lines))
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
      lines.push({ kind, el, owners: owners(el), measure: measureOf(el), pts });
    }

  const found = [];
  // 1. boxes against boxes: texts against everything; accidentals, articulations, dots against foreign marks
  for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
    const A = boxes[a], B = boxes[b], kinds = [A.kind, B.kind];
    const textual = kinds.includes("text") || kinds.includes("tnum");
    if (!textual && !kinds.some(k => k === "artic" || k === "dots" || k === "accid")) continue;
    if (A.owners.some(o => B.owners.includes(o))) continue; // parts of one note, chord, beam group or text
    // the same sign drawn twice at the same place (a head shared by two voices, each with its accidental) is one sign
    if (A.kind === B.kind) { const ix = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), iy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
      if (ix > 0 && iy > 0 && ix * iy > 0.8 * Math.max((A.x1 - A.x0) * (A.y1 - A.y0), (B.x1 - B.x0) * (B.y1 - B.y0))) continue; }
    if (kinds.includes("tnum") && kinds.some(k => k === "head" || k === "stem" || k === "flag") && !kinds.includes("text")) {
      // a tuplet number against the notes of its own group is the engraver's choice; against others, a collision
    }
    if (overlap(A, B)) found.push({ type: "box", a: A, b: B, at: [Math.max(A.x0, B.x0), Math.max(A.y0, B.y0), Math.min(A.x1, B.x1), Math.min(A.y1, B.y1)] });
  }
  // 2. outlines against boxes
  for (const L of lines) {
    const own = new Set(ends[L.owners[0]] ?? []);
    for (const B of boxes) {
      if (L.kind === "beam" && (B.kind === "stem" || B.kind === "flag")) continue;
      if (L.kind === "beam" && B.owners.includes(L.owners[0])) continue; // its own notes
      if (L.kind === "beam" && B.kind === "tnum" && B.owners.some(o => L.owners.includes(o))) continue;
      if ((L.kind === "slur" || L.kind === "tie") && B.owners.some(o => own.has(o))) continue;
      if ((L.kind === "slur" || L.kind === "tie") && B.kind === "stem") continue; // slur ends sit at stems by design
      if (L.kind === "bracket" && B.owners.some(o => L.owners.includes(o))) continue;
      const hit = L.pts.find(p => inside(p, B));
      if (hit) found.push({ type: "line", l: L, b: B, hit, at: [B.x0, B.y0, B.x1, B.y1] });
    }
  }

  let moved = false;
  if (fix) {
    const done = new Set();
    const pxPerUnit = el => el.getScreenCTM().a;
    const shift = (el, dyPx) => { // move a whole group vertically; a text boxed in between two marks slides sideways
      const k = pxPerUnit(el), dy = dyPx / k;
      let ty = Number(el.dataset.dy ?? 0), tx = Number(el.dataset.dx ?? 0), n = Number(el.dataset.n ?? 0) + 1;
      el.dataset.n = n;
      if (n > 40) return false;
      const textual = /\b(dir|dynam|tempo|fing|tupletNum)\b/.test(el.getAttribute("class") ?? "");
      if (textual && n > 8) { ty = 0; tx += 0.4 * 180 * (n % 2 ? 1 : -1) * Math.ceil((n - 8) / 2); } // 0.4 sp right, left, 0.8 right…
      else ty += dy;
      if (Math.abs(ty) > 5 * 180 || Math.abs(tx) > 4 * 180) return false;
      el.dataset.dy = ty; el.dataset.dx = tx; el.setAttribute("transform", `translate(${tx} ${ty})`); return true;
    };
    const STEP = 3; // px at the check resolution (≈ ¼ staff space)
    for (const c of found) {
      if (c.type === "box") {
        // the text (or tuplet number) gives way; if both are texts, the later one
        const T = [c.b, c.a].find(x => x.kind === "text" || x.kind === "tnum");
        if (!T) continue;
        const other = T === c.a ? c.b : c.a;
        const g = T.el; if (done.has(g)) continue; done.add(g);
        const tc = (T.y0 + T.y1) / 2, oc = (other.y0 + other.y1) / 2;
        // away from the other mark; a tie goes away from the staff
        const dir = Math.abs(tc - oc) > 1 ? Math.sign(tc - oc) : Math.sign(tc - staffMid(g)) || 1;
        moved = shift(g, dir * STEP) || moved;
      } else {
        const L = c.l, el = L.el;
        if (L.kind === "slur" || L.kind === "tie" || L.kind === "hairpin") {
          if (c.b.kind === "text" || c.b.kind === "tnum") { // the text gives way
            const g = c.b.el; if (done.has(g)) continue; done.add(g);
            const ly = c.hit[1], tc = (c.b.y0 + c.b.y1) / 2;
            moved = shift(g, (Math.sign(tc - ly) || 1) * STEP) || moved; continue;
          }
        }
        if (done.has(el)) continue; done.add(el);
        if (L.kind === "slur") { // deepen: control points away from the chord of the ends
          const d = el.getAttribute("d"), nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
          if (nums.length !== 14) continue;
          const [x0, y0, a1, b1, a2, b2, x1, y1, c1, e1, c2, e2] = nums;
          const up = (b1 + b2) / 2 < (y0 + y1) / 2 ? -1 : 1, dy = up * 0.3 * 180;
          const deep = Number(el.dataset.deep ?? 0) + 1; if (deep > 14) continue; el.dataset.deep = deep;
          const r = v => Math.round(v);
          // where along the slur is the hit? near an end: move that end away from the notes; else deepen the arc
          const svg = el.ownerSVGElement, p = svg.createSVGPoint(); p.x = c.hit[0]; p.y = c.hit[1];
          const hx = p.matrixTransform(el.getScreenCTM().inverse()).x, t = (hx - x0) / ((x1 - x0) || 1);
          let [X0, Y0, A1, B1, A2, B2, X1, Y1, C1, E1, C2, E2] = [x0, y0, a1, b1, a2, b2, x1, y1, c1, e1, c2, e2];
          if (t < 0.2) { Y0 += dy; B1 += dy * 0.6; E2 += dy * 0.6; }
          else if (t > 0.8) { Y1 += dy; B2 += dy * 0.6; E1 += dy * 0.6; }
          else { B1 += dy; B2 += dy; E1 += dy; E2 += dy; }
          el.setAttribute("d", `M${r(X0)},${r(Y0)} C${r(A1)},${r(B1)} ${r(A2)},${r(B2)} ${r(X1)},${r(Y1)} C${r(C1)},${r(E1)} ${r(C2)},${r(E2)} ${r(X0)},${r(Y0)}`);
          moved = true;
        } else if (L.kind === "tie") { // shorten at the end that touches
          const d = el.getAttribute("d"), nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
          if (nums.length !== 14) continue;
          let [x0, y0, a1, b1, a2, b2, x1, y1, c1, e1, c2, e2] = nums;
          const k = pxPerUnit(el), svg = el.ownerSVGElement, inv = el.getScreenCTM().inverse();
          const p = svg.createSVGPoint(); p.x = c.hit[0]; p.y = c.hit[1]; const hx = p.matrixTransform(inv).x;
          const cut = 0.2 * 180;
          if (Math.abs(hx - x1) < Math.abs(hx - x0)) { const nx = Math.min(x1, hx) - cut; if (nx - x0 < 0.8 * 180) continue; const s = (nx - x0) / (x1 - x0);
            [a1, a2, c1, c2] = [a1, a2, c1, c2].map(v => x0 + (v - x0) * s); x1 = nx; }
          else { const nx = Math.max(x0, hx) + cut; if (x1 - nx < 0.8 * 180) continue; const s = (x1 - nx) / (x1 - x0);
            [a1, a2, c1, c2] = [a1, a2, c1, c2].map(v => x1 - (x1 - v) * s); x0 = nx; }
          const r = Math.round;
          el.setAttribute("d", `M${r(x0)},${y0} C${r(a1)},${b1} ${r(a2)},${b2} ${r(x1)},${y1} C${r(c1)},${e1} ${r(c2)},${e2} ${r(x0)},${y0}`);
          moved = true;
        } else if (L.kind === "hairpin") {
          const g = el.parentElement, oc = (c.b.y0 + c.b.y1) / 2;
          moved = shift(g, (Math.sign(c.hit[1] - oc) || 1) * STEP) || moved;
        }
      }
    }
  }
  const out = found.map(c => c.type === "box"
    ? { measure: c.a.measure ?? c.b.measure, what: `${c.a.label} ⟂ ${c.b.label}`, at: c.at }
    : { measure: c.l.measure ?? c.b.measure, what: `${c.l.kind} ⟂ ${c.b.label}`, at: c.at });
  return { found: out, moved };
}

const SIZE = 'width="1400px" height="1980px"';

/** Finds and resolves collisions; returns the corrected pages and what is left. */
export async function resolveCollisions(pages, mei, { maxPasses = 40 } = {}) {
  const barOf = new Map([...mei.matchAll(/<measure\b[^>]*?xml:id="([^"]+)"[^>]*?>/g)].map(m => [m[1], /\bn="([^"]+)"/.exec(m[0])?.[1] ?? "?"]));
  const ends = {};
  for (const m of mei.matchAll(/<(slur|tie|hairpin|octave)\b([^>]*)>/g)) {
    const id = /xml:id="([^"]+)"/.exec(m[2])?.[1]; if (!id) continue;
    ends[id] = [/startid="#([^"]+)"/.exec(m[2])?.[1], /endid="#([^"]+)"/.exec(m[2])?.[1]].filter(Boolean);
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 2000 } });
  const fixed = [], remaining = [];
  for (const [i, svg] of pages.entries()) {
    const size = /<svg[^>]*? (width="[^"]*" height="[^"]*")/.exec(svg)?.[1];
    await page.setContent(`<!doctype html><body style="margin:0">${svg.replace(/(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 ${SIZE}`)}</body>`);
    let r;
    for (let n = 0; n < maxPasses; n++) { r = await page.evaluate(pass, { SPEC, ends, fix: true }); if (!r.moved) break; }
    r = await page.evaluate(pass, { SPEC, ends, fix: false });
    const seen = new Set();
    for (const c of r.found) { const k = `${c.measure}|${c.what}`; if (seen.has(k)) continue; seen.add(k);
      remaining.push({ page: i + 1, bar: barOf.get(c.measure) ?? "?", what: c.what, at: c.at }); }
    let out = await page.evaluate(() => new XMLSerializer().serializeToString(document.querySelector("body > svg")));
    if (size) out = out.replace(SIZE, size);
    fixed.push(out);
  }
  await browser.close();
  return { pages: fixed, remaining };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { engrave } = await import("./verovio-layout.mjs");
  const mei = fs.readFileSync(process.argv[2], "utf8");
  const { pages: raw } = engrave(mei);
  const { pages, remaining } = await resolveCollisions(raw, mei);
  if (process.argv[3]) { // debug: pages with every remaining collision framed in red (check resolution, 1400 px wide)
    const sharp = (await import("sharp")).default;
    for (const [i, svg] of pages.entries()) {
      const marks = remaining.filter(c => c.page === i + 1).map(c => `<rect x="${c.at[0] - 6}" y="${c.at[1] - 6}" width="${c.at[2] - c.at[0] + 12}" height="${c.at[3] - c.at[1] + 12}" fill="none" stroke="red" stroke-width="3"/>`).join("");
      const base = await sharp(Buffer.from(svg.replace(/(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 ${SIZE}`))).flatten({ background: "#fff" }).png().toBuffer();
      await sharp(base).composite([{ input: Buffer.from(`<svg width="1400" height="1980">${marks}</svg>`) }]).png().toFile(`${process.argv[3]}-${i + 1}.png`);
    }
  }
  for (const c of remaining) console.log(`p. ${c.page} m. ${c.bar} : ${c.what}`);
  console.log(`${remaining.length} collision(s) restante(s)`);
  process.exit(remaining.length ? 1 : 0);
}
