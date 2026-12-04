// Engrave MEI with Verovio, Opus Libre house layout:
// - balanced systems: every system, the last one included, takes the full width, and the bars are shared so that
//   all systems are stretched by about the same amount (no lone bar, no cramped line next to an airy one);
// - one tuplet convention: every visible tuplet number has its bracket, drawn rounded;
// - the page head (titles) is the engraver's, not the reference file's: `head` replaces any <pgHead>.
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";

const tk = new VerovioToolkit(await createVerovioModule());

export const HOUSE = {
  pageWidth: 2100, pageHeight: 2970, pageMarginLeft: 110, pageMarginRight: 110, pageMarginTop: 100, pageMarginBottom: 100,
  scale: 52, spacingLinear: 0.4, spacingNonLinear: 0.62, spacingStaff: 10, spacingSystem: 14, justifyVertically: true,
  breaks: "auto", footer: "none", header: "auto",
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
  const opts = { ...HOUSE, ...options };
  mei = houseTuplets(mei);
  if (head) mei = mei.replace(/<pgHead\b[\s\S]*?<\/pgHead>/, "").replace(/(<scoreDef\b[^>]*>)/, `$1${head}`);
  const b = balance(mei, opts);
  // Final layout: our line breaks, automatic page breaks, every line justified (the last one too).
  tk.setOptions({ ...opts, breaks: "line", minLastJustification: 0 }); tk.loadData(b.mei);
  const pages = [];
  for (let p = 1; p <= tk.getPageCount(); p++) pages.push(roundTupletBrackets(tk.renderToSVG(p)));
  return { pages, summary: b.summary, width: opts.pageWidth, height: opts.pageHeight };
}
