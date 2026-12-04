// node verovio-pdf.mjs edition.json out.pdf
// One PDF from one or more MEI files (the movements of a work), in the house layout, with the Opus Libre footer.
// edition.json: { "title": ["Symphonie n° 3 en fa majeur, op. 90"], "composer": "Johannes Brahms",
//   "arranger": "Réduction pour piano : Otto Singer", "year": 2026,
//   "movements": [{ "mei": "path.mei", "title": ["III. Poco allegretto"] }, …],
//   "notes": { "title": "Notes d'édition", "sections": [{ "heading": "Sources", "items": ["…"] }, …] } }
//   "cover": { "composer": {"name","dates"}, "title": "Symphonie n° 3 en fa majeur", "work": "op. 90", "version": "…" },
//   "credit": { "source": "…", "licence": "CC0-1.0" } — house cover first, house edition page last (as the site's PDFs);
// "notes" becomes the page before the edition page: sources and every departure from the source text (Opus Libre rule).
// The work title heads the first movement only; every movement starts on a new page.
import fs from "fs"; import os from "os"; import path from "path"; import { execFile } from "child_process"; import { promisify } from "util";
import { chromium } from "playwright";
import { cover, editionPage, tools } from "../../scripts/engrave.mjs";
import { credit } from "../../scripts/credit.mjs";
import { engrave, pageHead } from "./verovio-layout.mjs";
import { resolveCollisions } from "./verovio-collisions.mjs";

const args = process.argv.slice(2), draft = args.includes("--draft");
const [cfgPath, out] = args.filter(a => !a.startsWith("--"));
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
const base = path.dirname(path.resolve(cfgPath));
const pages = [];
let collisions = 0;
for (const [i, mv] of cfg.movements.entries()) {
  const head = pageHead({
    title: [...(i === 0 ? cfg.title ?? [] : []), ...(mv.title ?? [])],
    composer: i === 0 ? cfg.composer : undefined, arranger: i === 0 ? cfg.arranger : undefined,
  });
  const mei = fs.readFileSync(path.resolve(base, mv.mei), "utf8");
  const r = engrave(mei, { head, options: mv.options ?? {} });
  // No overlap is accepted (user rule): resolve, and refuse the PDF if anything is left (unless --draft).
  const { pages: clean, remaining } = await resolveCollisions(r.pages, mei);
  console.log(mv.title?.join(" ") ?? mv.mei, "—", r.pages.length, "pages —", remaining.length, "collision(s)");
  for (const c of remaining) console.log(`   p. ${c.page} m. ${c.bar} : ${c.what}`);
  collisions += remaining.length;
  pages.push(...clean);
}
if (collisions && !draft) { console.error(`PDF refusé : ${collisions} collision(s) (--draft pour un brouillon)`); process.exit(1); }
const footer = `Opus Libre · Édition ${cfg.year ?? new Date().getFullYear()}`;
const b64 = f => fs.readFileSync(new URL(f, import.meta.url)).toString("base64");
const leipzig = b64("./fonts/Leipzig.ttf"), baskerville = b64("./fonts/LibreBaskerville.ttf"), clef = b64("./clef.png");
const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const notesPage = cfg.notes ? `<div class="page notes"><h1>${esc(cfg.notes.title ?? "Notes d'édition")}</h1>${(cfg.notes.sections ?? [])
  .map(sec => `<h2>${esc(sec.heading)}</h2>${sec.text ? `<p>${esc(sec.text)}</p>` : ""}${sec.items ? `<ul>${sec.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}`).join("")
  }<div class="foot"><span><img src="data:image/png;base64,${clef}">${footer}</span><span>${pages.length + 1}</span></div></div>` : "";
// Words and dynamics mixed in one text ("p dolce") draw the letters with the music font: make it available to the page.
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Leipzig; src: url(data:font/ttf;base64,${leipzig}) format("truetype") }
@font-face { font-family: "Libre Baskerville"; src: url(data:font/ttf;base64,${baskerville}) format("truetype") }
@page { size: A4; margin: 0 }
body { margin: 0 }
.page { width: 210mm; height: 297mm; position: relative; page-break-after: always; overflow: hidden }
.page:last-child { page-break-after: auto }
.page > svg { width: 210mm; height: 297mm; display: block }
.foot { position: absolute; bottom: 7mm; left: 11mm; right: 11mm; display: flex; justify-content: space-between;
  align-items: center; font: 6.5pt "Libre Baskerville", serif; letter-spacing: .3em; text-transform: uppercase; color: #6b6b6b }
.foot img { height: 4.5mm; vertical-align: middle; margin-right: 2mm }
.notes { box-sizing: border-box; padding: 22mm 20mm; font: 9.5pt/1.6 "Libre Baskerville", serif; color: #16181d }
.notes h1 { font-size: 16pt; font-weight: normal; margin: 0 0 8mm }
.notes h2 { font-size: 11pt; font-weight: bold; margin: 7mm 0 2mm }
.notes p { margin: 0 0 2mm } .notes ul { margin: 0; padding-left: 5mm } .notes li { margin: 0 0 1.5mm }
</style>${pages.map((svg, i) => `<div class="page">${svg.replace(/<svg([^>]*?) width="[^"]*" height="[^"]*"/, "<svg$1")}<div class="foot"><span><img src="data:image/png;base64,${clef}">${footer}</span><span>${i + 1}</span></div></div>`).join("")}${notesPage}`;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ol-pdf-"));
const music = path.join(tmp, "music.pdf");
await page.pdf({ path: music, format: "A4", printBackground: true, preferCSSPageSize: true });
await browser.close();
// Cover and edition page: the same as every multi-page original on the site (scripts/engrave.mjs).
const parts = [];
if (cfg.cover) {
  await cover(path.join(tmp, "cover.pdf"), { meta: { titre: cfg.cover.title }, composer: cfg.cover.composer, work: cfg.cover.work ?? "", version: cfg.cover.version ?? "" });
  parts.push(path.join(tmp, "cover.pdf"));
}
parts.push(music);
if (cfg.credit) {
  const c = credit({ titre: cfg.cover?.title ?? "", source: cfg.credit.source, licence: cfg.credit.licence, transcripteur: cfg.credit.transcripteur }, cfg.cover?.composer ?? { name: "", short: "" }, "");
  await editionPage(path.join(tmp, "edition.pdf"), { credit: c });
  parts.push(path.join(tmp, "edition.pdf"));
}
await promisify(execFile)(tools().gs, ["-q", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pdfwrite", "-dAutoRotatePages=/None", `-sOutputFile=${out}`, ...parts]);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(out, parts.length - 1 + pages.length + (cfg.notes ? 1 : 0), "pages");
