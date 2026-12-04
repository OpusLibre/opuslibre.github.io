// Engrave MEI with Verovio, Opus Libre house layout:
// - balanced systems: every system, the last one included, takes the full width, and the bars are shared so that
//   all systems are stretched by about the same amount (no lone bar, no cramped line next to an airy one);
// - one tuplet convention: every visible tuplet number has its bracket, drawn rounded;
// - the page head (titles) is the engraver's, not the reference file's: `head` replaces any <pgHead>.
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";

const tk = new VerovioToolkit(await createVerovioModule());

// Page: A4 at 1.4 × (2940 × 4158 layout units, drawn at 37 %): a staff of about 6.5 mm, Singer's density.
export const HOUSE = {
  pageWidth: 2940, pageHeight: 4158, pageMarginLeft: 154, pageMarginRight: 154, pageMarginTop: 140, pageMarginBottom: 280,
  scale: 37, spacingLinear: 0.4, spacingNonLinear: 0.62, spacingStaff: 18, spacingSystem: 14, justifyVertically: true,
  breaks: "auto", footer: "none", header: "auto",
  // rounder slurs with movable ends and more room around them, tie halves long enough to read, accidentals given air
  // (trials on Brahms 3/I, 04/12/2026: fewer collisions before the resolver runs)
  slurCurveFactor: 1.5, slurEndpointFlexibility: 1, slurMargin: 2, tieMinLength: 4, leftMarginAccid: 1.5, rightMarginAccid: 0.8,
};

const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** <pgHead> for the first page: centred title lines, composer on the right, arranger on the left. */
export function pageHead({ title = [], composer, arranger } = {}) {
  const lines = title.map((t, i) => `<rend fontsize="${i === 0 ? "x-large" : "large"}">${esc(t)}</rend>`).join("<lb/>");
  return `<pgHead func="first">` +
    (lines ? `<rend halign="center" valign="top">${lines}</rend>` : "") +
    (arranger ? `<rend halign="left" valign="bottom"><rend fontstyle="italic">${esc(arranger)}</rend></rend>` : "") +
    (composer ? `<rend halign="right" valign="bottom">${esc(composer)}</rend>` : "") + `</pgHead>`;
}

function houseTuplets(mei) {
  return mei.replace(/<tuplet\b([^>]*)>/g, (t, a) => /num\.visible="false"/.test(a) ? t
    : `<tuplet${a.replace(/\s*bracket\.visible="[^"]*"/, "")} bracket.visible="true">`);
}

/** Rounded tuplet brackets: each half-bracket (hook, corner, inner end) becomes a curve through the corner. */
export const roundTupletBrackets = svg => svg.replace(/(<g [^>]*class="tupletBracket"[^>]*>)([\s\S]*?)(<\/g>)/g, (all, open, body, close) =>
  open + body.replace(/<polyline ([^>]*?)points="(-?\d+),(-?\d+) (-?\d+),(-?\d+) (-?\d+),(-?\d+) ?"\s*\/>/g,
    (p, attrs, x1, y1, x2, y2, x3, y3) => `<path ${attrs.replace(/stroke-linecap="[^"]*"/, 'stroke-linecap="round"')}d="M${x1} ${y1} Q${x2} ${y2} ${x3} ${y3}" />`) + close);

/**
 * Slurs from one staff to the other (@staff="1 2"): Verovio puts both ends above the upper staff (or below the lower
 * one), so a slur that goes down from the right hand to the left hand is drawn as a second arc parallel to the phrase
 * slur. Redraw it from the head it starts on to the head it ends on, as engravers do (Singer, MuseScore).
 */
const SP = 180; // one staff space in Verovio SVG units
function heads(svg, id) {
  const i = svg.indexOf(`<g id="${id}" class="`);
  if (i < 0) return null;
  // the element's own markup: up to its closing tag at the same depth
  let depth = 0, j = i;
  for (const m of svg.slice(i).matchAll(/<g\b[^>]*?(\/?)>|<\/g>/g)) {
    if (m[0].startsWith("</")) depth--; else if (!m[1]) depth++;
    if (depth === 0) { j = i + m.index + m[0].length; break; }
  }
  const pts = [...svg.slice(i, j).matchAll(/class="notehead">\s*<use [^>]*translate\((-?\d+), (-?\d+)\)/g)].map(m => [Number(m[1]) + 0.55 * SP, Number(m[2])]);
  return pts.length ? pts : null;
}
/** « f passionato », « p mezza voce » : the words after a dynamic glyph start one staff space further right — the space
 *  character alone is swallowed by the italic overhang of the Leipzig glyph (the words printed glued: « fpassionato »). */
export function spaceDynamicWords(svg) {
  return svg.replace(/(<tspan font-family="Leipzig"[^>]*>[^<]*<\/tspan>\s*<tspan font-size="\d+px")>([ \u00a0]\S)/g, '$1 dx="140">$2');
}

export function redrawCrossStaffSlurs(svg, slurs) {
  for (const { id, start, end, dir } of slurs) {
    const a = heads(svg, start), b = heads(svg, end);
    // only when both ends are on the same system (a slur broken by a system break keeps Verovio's two pieces)
    const sysOf = id => { const i = svg.indexOf(`<g id="${id}" class="`); return i < 0 ? -1 : svg.lastIndexOf('class="system"', i); };
    if (sysOf(start) !== sysOf(end)) continue;
    if (!a || !b || !new RegExp(`<g id="${id}" class="slur">\\s*<path d="[^"]*"`).test(svg)) continue;
    const below = dir === "below";
    const pick = pts => pts.reduce((p, q) => (below ? q[1] > p[1] : q[1] < p[1]) ? q : p);
    const s0 = pick(a), s1 = pick(b), sign = below ? 1 : -1;
    const x0 = s0[0], y0 = s0[1] + sign * 0.9 * SP, x1 = s1[0], y1 = s1[1] + sign * 0.9 * SP;
    const dx = x1 - x0, h = Math.max(1.2 * SP, Math.min(0.12 * dx, 3 * SP));
    const top = below ? Math.max(y0, y1) : Math.min(y0, y1);
    const c1 = [x0 + 0.3 * dx, top + sign * h], c2 = [x0 + 0.75 * dx, top + sign * h * 0.9 + (y1 - top) * 0.35];
    const t = 0.28 * SP; // thickness at the middle
    const r = v => Math.round(v);
    const d = `M${r(x0)},${r(y0)} C${r(c1[0])},${r(c1[1])} ${r(c2[0])},${r(c2[1])} ${r(x1)},${r(y1)} ` +
      `C${r(c2[0])},${r(c2[1] - sign * t)} ${r(c1[0])},${r(c1[1] - sign * t)} ${r(x0)},${r(y0)}`;
    svg = svg.replace(new RegExp(`(<g id="${id}" class="slur">\\s*<path d=")[^"]*(")`), `$1${d}$2`);
  }
  return svg;
}

/** Line breaks that balance the systems; returns the MEI with <sb/> inserted and a summary. */
function balance(mei, opts) {
  // 1. Natural width of each bar: everything on one line, nothing justified.
  tk.setOptions({ ...opts, breaks: "none" }); tk.loadData(mei);
  const width = new Map();
  for (const m of tk.renderToSVG(1).matchAll(/<g id="([^"]+)" class="measure[^"]*">(?:(?!class="measure)[\s\S])*?<g [^>]*class="staff">\s*<path d="M(-?\d+) \d+ L(-?\d+) \d+/g))
    width.set(m[1], Number(m[3]) - Number(m[2]));
  // 2. Verovio's own line breaking tells how many bars fit on a line.
  tk.setOptions(opts); tk.loadData(mei);
  const systems = [];
  for (let p = 1; p <= tk.getPageCount(); p++)
    for (const sys of tk.renderToSVG(p).split(/<g [^>]*class="system"/).slice(1))
      systems.push([...sys.matchAll(/<g id="([^"]+)" class="measure/g)].map(m => m[1]));
  const ids = systems.flat();
  const w = ids.map(id => width.get(id) ?? 0);
  const capacity = Math.max(...systems.map(s => s.reduce((a, id) => a + (width.get(id) ?? 0), 0)));
  // 3. Share the bars between k lines (fewest lines that fit), minimising the spread of line widths.
  const split = k => {
    const n = w.length, pre = [0]; for (const x of w) pre.push(pre.at(-1) + x);
    const target = pre[n] / k, INF = 1e30;
    const cost = Array.from({ length: k + 1 }, () => Array(n + 1).fill(INF)), from = cost.map(r => r.map(() => -1));
    cost[0][0] = 0;
    for (let j = 1; j <= k; j++) for (let i = 1; i <= n; i++) for (let s = j - 1; s < i; s++) {
      const line = pre[i] - pre[s]; if (line > capacity || cost[j - 1][s] === INF) continue;
      const c = cost[j - 1][s] + (line - target) ** 2;
      if (c < cost[j][i]) { cost[j][i] = c; from[j][i] = s; }
    }
    if (cost[k][n] === INF) return null;
    const starts = []; for (let j = k, i = n; j > 0; i = from[j][i], j--) starts.unshift(from[j][i]);
    return starts;
  };
  let starts = null;
  for (let k = systems.length; !starts && k <= ids.length; k++) starts = split(k);
  for (const i of starts.slice(1)) {
    const id = ids[i];
    // a line that starts an ending: the break goes before the ending, not inside it
    const inEnding = new RegExp(`(<ending\\b[^>]*>\\s*)(<measure[^>]*xml:id="${id}")`);
    mei = inEnding.test(mei) ? mei.replace(inEnding, `<sb/>$1$2`) : mei.replace(new RegExp(`(<measure[^>]*xml:id="${id}")`), `<sb/>$1`);
  }
  const counts = starts.map((s, j) => (starts[j + 1] ?? ids.length) - s);
  return { mei, summary: `systèmes : ${systems.map(s => s.length).join(",")} → ${counts.join(",")}` };
}

/** SVG pages of an MEI document in the house layout. */
export function engrave(mei, { options = {}, head } = {}) {
  const opts = { ...HOUSE, ...(process.env.VRV_EXTRA ? JSON.parse(process.env.VRV_EXTRA) : {}), ...options }; // VRV_EXTRA: trials of engraving options
  mei = houseTuplets(mei);
  if (head) mei = mei.replace(/<pgHead\b[\s\S]*?<\/pgHead>/, "").replace(/(<scoreDef\b[^>]*>)/, `$1${head}`);
  const b = balance(mei, opts);
  // Final layout: our line breaks, automatic page breaks, every line justified (the last one too).
  tk.setOptions({ ...opts, breaks: "line", minLastJustification: 0 }); tk.loadData(b.mei);
  const pages = [];
  const cross = [...b.mei.matchAll(/<slur\b([^>]*)\/?>/g)].map(m => m[1]).filter(a => /\bstaff="\d+ \d+"/.test(a))
    .map(a => ({ id: /xml:id="([^"]+)"/.exec(a)?.[1], start: /startid="#([^"]+)"/.exec(a)?.[1], end: /endid="#([^"]+)"/.exec(a)?.[1], dir: /curvedir="([^"]+)"/.exec(a)?.[1] }))
    .filter(x => x.id && x.start && x.end);
  for (let p = 1; p <= tk.getPageCount(); p++) pages.push(spaceDynamicWords(redrawCrossStaffSlurs(roundTupletBrackets(tk.renderToSVG(p)), cross)));
  return { pages, summary: b.summary, width: opts.pageWidth, height: opts.pageHeight };
}
