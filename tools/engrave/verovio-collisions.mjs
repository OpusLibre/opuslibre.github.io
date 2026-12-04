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
function pass({ SPEC, ends, fix, cross }) {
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
      if (L.kind === "beam" && B.kind === "head" && boxes.some(H => H !== B && H.kind === "head" && H.owners.includes(L.owners[0])
        && Math.abs(H.x0 - B.x0) < 14 && Math.abs(H.y0 - B.y0) < 3)) continue; // a head shared with a note of the beam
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
      if (n > 60) return false;
      const textual = /\b(dir|dynam|tempo|fing|tupletNum)\b/.test(el.getAttribute("class") ?? "");
      if (textual && n > 20) { ty = 0; tx += 0.4 * 180 * (n % 2 ? 1 : -1) * Math.ceil((n - 20) / 2); } // 0.4 sp right, left, 0.8 right…
      else ty += dy;
      if (Math.abs(ty) > 5 * 180 || Math.abs(tx) > 4 * 180) return false;
      el.dataset.dy = ty; el.dataset.dx = tx; el.setAttribute("transform", `translate(${tx} ${ty})`); return true;
    };
    const STEP = 3; // px at the check resolution (≈ ¼ staff space)
    // A text that touches something goes to the nearest free place (vertical moves preferred, then sideways),
    // within 5 staff spaces: every candidate position is tested against every box and every outline of the page.
    // A slur that still touches something after the simple moves: search the nearest clean shape — each end moved away
    // from the notes by 0 to 3 staff spaces, the arc 0 to 6 staff spaces deeper, on its side (either side for a slur
    // between the staves) — testing the whole outline against every box of the page.
    const placeSlur = (L, ownIds) => {
      const el = L.el; if (done.has(el)) return false; done.add(el);
      const nums = el.getAttribute("d").match(/-?\d+(\.\d+)?/g)?.map(Number); if (!nums || nums.length !== 14) return false;
      const [x0, y0, a1, b1, a2, b2, x1, y1, c1, e1, c2, e2] = nums;
      const m = el.getScreenCTM(), svg = el.ownerSVGElement;
      const scr = (x, y) => { const pt = svg.createSVGPoint(); pt.x = x; pt.y = y; const q2 = pt.matrixTransform(m); return [q2.x, q2.y]; };
      const bez = (P0, P1, P2, P3, t) => { const u = 1 - t; return [u*u*u*P0[0] + 3*u*u*t*P1[0] + 3*u*t*t*P2[0] + t*t*t*P3[0], u*u*u*P0[1] + 3*u*u*t*P1[1] + 3*u*t*t*P2[1] + t*t*t*P3[1]]; };
      // samples about every pixel along the curve (a fixed count skipped thin accidentals on long slurs)
      const samples = (...P4) => { const q = P4.map(p2 => scr(...p2)); let len = 0; for (let i = 1; i < 4; i++) len += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); return Math.max(160, Math.ceil(len)); };
      const pts0 = [scr(x0, y0), scr(x1, y1), scr(a1, b1), scr(a2, b2)], pad = 8 * 180 * m.a;
      const bx = [Math.min(...pts0.map(p2 => p2[0])) - pad, Math.min(...pts0.map(p2 => p2[1])) - pad, Math.max(...pts0.map(p2 => p2[0])) + pad, Math.max(...pts0.map(p2 => p2[1])) + pad];
      const obstacles = boxes.filter(B => !B.owners.some(o => ownIds.has(o)) && B.kind !== "stem"
        && B.x1 > bx[0] && B.x0 < bx[2] && B.y1 > bx[1] && B.y0 < bx[3]);
      const clean = (Y0, Y1, D) => {
        const P = [[x0, Y0], [a1, b1 + D], [a2, b2 + D], [x1, Y1]], Q = [[x1, Y1], [c1, e1 + D], [c2, e2 + D], [x0, Y0]];
        for (const [A, B2, C, E] of [P, Q]) { const n = samples(A, B2, C, E); for (let i = 0; i <= n; i++) { const pt = scr(...bez(A, B2, C, E, i / n)); if (obstacles.some(B => inside(pt, B))) return false; } }
        return true;
      };
      const up = (b1 + b2) / 2 < (y0 + y1) / 2 ? -1 : 1, sp = 180, cands = [];
      const sides = cross.includes(L.owners[0]) ? [up, -up] : [up];
      // shapes: where the two control points stand along the slur (the curve can rise early or late)
      const shapes = [[null, null], [0.15, 0.5], [0.15, 0.85], [0.35, 0.9], [0.5, 0.95], [0.05, 0.6]];
      for (const side of sides) for (const [f1, f2] of shapes) for (let e0 = 0; e0 <= 6; e0 += 0.5) for (let e1v = 0; e1v <= 6; e1v += 0.5) for (let dd = 0; dd <= 8; dd += 1)
        cands.push([side, e0, e1v, dd, (side === up ? 0 : 10) + (f1 === null ? 0 : 2) + e0 + e1v + dd * 0.7, f1, f2]);
      cands.sort((a, b) => a[4] - b[4]);
      // last resort: the ends slide inwards along the notes (past an accidental or a dot), up to 1.5 staff spaces
      const slides = [[0, 0], [0.5, 0], [0, 0.5], [1, 0], [0, 1], [1, 1], [1.5, 0], [0, 1.5], [2, 0], [0, 2], [2.5, 0], [0, 2.5]];
      for (const [sx0, sx1] of slides) for (const [side, e0, e1v, dd, , f1, f2] of cands) {
        if ((sx0 || sx1) && (e0 > 3 || e1v > 3 || dd > 4)) continue;
        const X0 = x0 + sx0 * sp, X1 = x1 - sx1 * sp;
        const ax1 = f1 === null ? a1 : x0 + f1 * (x1 - x0), ax2 = f2 === null ? a2 : x0 + f2 * (x1 - x0);
        const cx1 = f2 === null ? c1 : ax2, cx2 = f1 === null ? c2 : ax1;
        let B1 = b1, B2 = b2, E1 = e1, E2 = e2;
        if (side !== up) { // mirror the arc to the other side of the chord line
          const mir = (x, y) => { const ux = x1 - x0, uy = y1 - y0, L2 = ux * ux + uy * uy || 1, t = ((x - x0) * ux + (y - y0) * uy) / L2; return 2 * (y0 + t * uy) - y; };
          B1 = mir(a1, b1); B2 = mir(a2, b2); E1 = mir(c1, e1); E2 = mir(c2, e2);
        }
        const Y0 = y0 + side * e0 * sp, Y1 = y1 + side * e1v * sp, D = side * dd * sp;
        const P = [[X0, Y0], [ax1, B1 + D], [ax2, B2 + D], [X1, Y1]], Q = [[X1, Y1], [cx1, E1 + D], [cx2, E2 + D], [X0, Y0]];
        let ok = true;
        for (const [A, Bb, C, E] of [P, Q]) { const n = samples(A, Bb, C, E); for (let i = 0; i <= n && ok; i++) { const pt = scr(...bez(A, Bb, C, E, i / n)); if (obstacles.some(B => inside(pt, B))) ok = false; } }
        if (!ok) continue;
        const r = Math.round;
        el.setAttribute("d", `M${r(X0)},${r(Y0)} C${r(ax1)},${r(B1 + D)} ${r(ax2)},${r(B2 + D)} ${r(X1)},${r(Y1)} C${r(cx1)},${r(E1 + D)} ${r(cx2)},${r(E2 + D)} ${r(X0)},${r(Y0)}`);
        return true;
      }
      return false;
    };
    const placeText = T => {
      const g = T.el; if (done.has(g)) return false; done.add(g);
      const free = (dx, dy) => {
        const b = { x0: T.x0 + dx, y0: T.y0 + dy, x1: T.x1 + dx, y1: T.y1 + dy };
        for (const B of boxes) if (B !== T && !B.owners.some(o => T.owners.includes(o)) && overlap(b, B)) return false;
        for (const L of lines) if (L.pts.some(p => inside(p, b))) return false;
        return true;
      };
      const k = pxPerUnit(g), lim = 14 * 180 * k, cands = [];
      for (let dy = -lim; dy <= lim; dy += STEP) for (let dx = -lim; dx <= lim; dx += 2 * STEP) cands.push([dx, dy, Math.abs(dy) + 1.6 * Math.abs(dx)]);
      cands.sort((a, b) => a[2] - b[2]);
      const best = cands.find(([dx, dy]) => free(dx, dy));
      if (!best) return false;
      const tx = Number(g.dataset.dx ?? 0) + best[0] / k, ty = Number(g.dataset.dy ?? 0) + best[1] / k;
      g.dataset.dx = tx; g.dataset.dy = ty; g.setAttribute("transform", `translate(${tx} ${ty})`); return true;
    };
    for (const c of found) {
      if (c.type === "box") {
        // two accidentals of different voices drawn on top of each other: the lower one steps to the left (staggered)
        if (c.a.kind === "accid" && c.b.kind === "accid") {
          const low = (c.a.y0 + c.a.y1) / 2 > (c.b.y0 + c.b.y1) / 2 ? c.a : c.b, other = low === c.a ? c.b : c.a;
          const g = low.el; if (done.has(g)) continue; done.add(g);
          const k = pxPerUnit(g), dxPx = -(low.x1 - other.x0 + 1.5);
          const tx = Number(g.dataset.dx ?? 0) + dxPx / k; if (Math.abs(tx) > 3 * 180) continue;
          g.dataset.dx = tx; g.setAttribute("transform", `translate(${tx} 0)`); moved = true; continue;
        }
        // an accidental touching a head of another voice steps to the left
        if ((c.a.kind === "accid" && c.b.kind === "head") || (c.b.kind === "accid" && c.a.kind === "head")) {
          const A = c.a.kind === "accid" ? c.a : c.b, H = A === c.a ? c.b : c.a;
          const g = A.el; if (done.has(g)) continue; done.add(g);
          const k = pxPerUnit(g), tx = Number(g.dataset.dx ?? 0) - (A.x1 - H.x0 + 1.5) / k;
          if (Math.abs(tx) > 3 * 180) continue;
          g.dataset.dx = tx; g.setAttribute("transform", `translate(${tx} 0)`); moved = true; continue;
        }
        // the text (or tuplet number) gives way; if both are texts, the later one
        const T = [c.b, c.a].find(x => x.kind === "text" || x.kind === "tnum");
        if (!T) continue;
        moved = placeText(T) || moved;
      } else {
        const L = c.l, el = L.el;
        if (L.kind === "bracket" && c.b.kind !== "text") { // a tuplet bracket over notes: bracket and number move away
          const tup = el.closest("g.tuplet"); if (!tup || done.has(tup)) continue; done.add(tup);
          const parts = [...tup.querySelectorAll(":scope > g.tupletBracket, :scope > g.tupletNum")];
          const ly = c.hit[1], oc = (c.b.y0 + c.b.y1) / 2, dir = Math.sign(ly - oc) || -1;
          for (const g of parts) moved = shift(g, dir * STEP) || moved;
          continue;
        }
        if (true) {
          if (c.b.kind === "text" || c.b.kind === "tnum") { moved = placeText(c.b) || moved; continue; } // the text gives way
        }
        if (done.has(el)) continue; done.add(el);
        if (L.kind === "slur") { // nearest clean shape (ends lifted, arc deepened, other side for cross-staff slurs)
          done.delete(el);
          const ownIds = new Set([L.owners[0], ...(ends[L.owners[0]] ?? [])]);
          if (placeSlur(L, ownIds)) { moved = true; continue; }
        }
        if (L.kind === "slur") { // no clean shape found in one go: deepen step by step
          const d = el.getAttribute("d"), nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
          if (nums.length !== 14) continue;
          const [x0, y0, a1, b1, a2, b2, x1, y1, c1, e1, c2, e2] = nums;
          const up = (b1 + b2) / 2 < (y0 + y1) / 2 ? -1 : 1, dy = up * 0.3 * 180;
          const r = v => Math.round(v);
          let deep = Number(el.dataset.deep ?? 0) + 1;
          if (deep > 12 && !el.dataset.flipped && cross.includes(L.owners[0])) {
            // a slur between the staves that cannot clear the notes on its side tries the other side: mirror the control
            // points across the line joining its ends
            const mir = (x, y) => { const ux = x1 - x0, uy = y1 - y0, L2 = ux * ux + uy * uy || 1, t = ((x - x0) * ux + (y - y0) * uy) / L2;
              const px = x0 + t * ux, py = y0 + t * uy; return [2 * px - x, 2 * py - y]; };
            const [A1, B1] = mir(a1, b1), [A2, B2] = mir(a2, b2), [C1, E1] = mir(c1, e1), [C2, E2] = mir(c2, e2);
            el.setAttribute("d", `M${x0},${y0} C${r(A1)},${r(B1)} ${r(A2)},${r(B2)} ${x1},${y1} C${r(C1)},${r(E1)} ${r(C2)},${r(E2)} ${x0},${y0}`);
            el.dataset.flipped = "1"; el.dataset.deep = 0; moved = true; continue;
          }
          if (deep > 24) continue; el.dataset.deep = deep;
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
          // the piece of a tie that continues at the start of a system into a note with a reminder accidental, when there is
          // no room left beside the accidental: the parenthesized accidental shows the tie, the piece is not drawn
          const dropSpan = () => { if (/\bspanning\b/.test(el.parentElement.getAttribute("class") ?? "")) { el.remove(); moved = true; } };
          const cut = 0.15 * 180, toU = px => { const q2 = svg.createSVGPoint(); q2.x = px; q2.y = c.hit[1]; return q2.matrixTransform(el.getScreenCTM().inverse()).x; };
          const bx0 = toU(c.b.x0), bx1 = toU(c.b.x1); // the mark's edges: the tie stops short of it
          if (Math.abs(hx - x1) < Math.abs(hx - x0)) { const nx = Math.min(x1, bx0) - cut; if (nx - x0 < 0.1 * 180) { dropSpan(); continue; } const s = (nx - x0) / (x1 - x0);
            [a1, a2, c1, c2] = [a1, a2, c1, c2].map(v => x0 + (v - x0) * s); x1 = nx; }
          else { const nx = Math.max(x0, bx1) + cut; if (x1 - nx < 0.1 * 180) { dropSpan(); continue; } const s = (x1 - nx) / (x1 - x0);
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
    : { measure: c.l.measure ?? c.b.measure, what: `${c.l.kind} ⟂ ${c.b.label} [${c.l.owners[0] ?? ""}]`, at: c.at });
  return { found: out, moved };
}

const SIZE = 'width="1400px" height="1980px"';

/** Finds and resolves collisions; returns the corrected pages and what is left. */
export async function resolveCollisions(pages, mei, { maxPasses = 70 } = {}) {
  const barOf = new Map([...mei.matchAll(/<measure\b[^>]*?xml:id="([^"]+)"[^>]*?>/g)].map(m => [m[1], /\bn="([^"]+)"/.exec(m[0])?.[1] ?? "?"]));
  const ends = {};
  for (const m of mei.matchAll(/<(slur|tie|hairpin|octave)\b([^>]*)>/g)) {
    const id = /xml:id="([^"]+)"/.exec(m[2])?.[1]; if (!id) continue;
    ends[id] = [/startid="#([^"]+)"/.exec(m[2])?.[1], /endid="#([^"]+)"/.exec(m[2])?.[1]].filter(Boolean);
  }
  // slurs from one staff to the other: their side is free (they are redrawn head to head), so they may be flipped
  const cross = [...mei.matchAll(/<slur\b([^>]*)>/g)].map(m => m[1]).filter(a => /\bstaff="\d+ \d+"/.test(a)).map(a => /xml:id="([^"]+)"/.exec(a)?.[1]).filter(Boolean);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 2000 } });
  const fixed = [], remaining = [];
  for (const [i, svg] of pages.entries()) {
    const size = /<svg[^>]*? (width="[^"]*" height="[^"]*")/.exec(svg)?.[1];
    await page.setContent(`<!doctype html><body style="margin:0">${svg.replace(/(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 ${SIZE}`)}</body>`);
    let r;
    for (let n = 0; n < maxPasses; n++) { r = await page.evaluate(pass, { SPEC, ends, fix: true, cross }); if (!r.moved) break; }
    r = await page.evaluate(pass, { SPEC, ends, fix: false, cross });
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
  for (const c of remaining) console.log(`p. ${c.page} m. ${c.bar} : ${c.what} @${c.at.map(Math.round).join(",")}`);
  console.log(`${remaining.length} collision(s) restante(s)`);
  process.exit(remaining.length ? 1 : 0);
}
