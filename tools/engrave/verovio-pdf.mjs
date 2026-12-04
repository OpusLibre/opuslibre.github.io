// node verovio-pdf.mjs edition.json out.pdf
// One PDF from one or more MEI files (the movements of a work), in the house layout, with the Opus Libre footer.
// edition.json: { "title": ["Symphonie n° 3 en fa majeur, op. 90"], "composer": "Johannes Brahms",
//   "arranger": "Réduction pour piano : Otto Singer", "year": 2026,
//   "movements": [{ "mei": "path.mei", "title": ["III. Poco allegretto"] }, …],
//   "notes": { "title": "Notes d'édition", "sections": [{ "heading": "Sources", "items": ["…"] }, …] } }
// "notes" becomes the last page: sources and every departure from the source text (Opus Libre rule).
// The work title heads the first movement only; every movement starts on a new page.
import fs from "fs"; import path from "path"; import { chromium } from "playwright";
import { engrave, pageHead } from "./verovio-layout.mjs";

const [cfgPath, out] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
const base = path.dirname(path.resolve(cfgPath));
const pages = [];
for (const [i, mv] of cfg.movements.entries()) {
  const head = pageHead({
    title: [...(i === 0 ? cfg.title ?? [] : []), ...(mv.title ?? [])],
    composer: i === 0 ? cfg.composer : undefined, arranger: i === 0 ? cfg.arranger : undefined,
  });
  const r = engrave(fs.readFileSync(path.resolve(base, mv.mei), "utf8"), { head, options: mv.options ?? {} });
  console.log(mv.title?.join(" ") ?? mv.mei, "—", r.summary, "—", r.pages.length, "pages");
  pages.push(...r.pages);
}
const footer = `Opus Libre · Édition ${cfg.year ?? new Date().getFullYear()}`;
const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const notesPage = cfg.notes ? `<div class="page notes"><h1>${esc(cfg.notes.title ?? "Notes d'édition")}</h1>${(cfg.notes.sections ?? [])
  .map(sec => `<h2>${esc(sec.heading)}</h2>${sec.text ? `<p>${esc(sec.text)}</p>` : ""}${sec.items ? `<ul>${sec.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}`).join("")
  }<div class="foot"><span>${footer}</span><span>${pages.length + 1}</span></div></div>` : "";
// Words and dynamics mixed in one text ("p dolce") draw the letters with the music font: make it available to the page.
const leipzig = fs.readFileSync(new URL("./fonts/Leipzig.ttf", import.meta.url)).toString("base64");
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Leipzig; src: url(data:font/ttf;base64,${leipzig}) format("truetype") }
@page { size: A4; margin: 0 }
body { margin: 0 }
.page { width: 210mm; height: 297mm; position: relative; page-break-after: always; overflow: hidden }
.page:last-child { page-break-after: auto }
.page > svg { width: 210mm; height: 297mm; display: block }
.foot { position: absolute; bottom: 7mm; left: 11mm; right: 11mm; display: flex; justify-content: space-between;
  font: 8pt Georgia, "Times New Roman", serif; letter-spacing: .08em; text-transform: uppercase; color: #333 }
.notes { box-sizing: border-box; padding: 22mm 20mm; font: 10.5pt/1.5 Georgia, "Times New Roman", serif; color: #111 }
.notes h1 { font-size: 16pt; font-weight: normal; margin: 0 0 8mm }
.notes h2 { font-size: 11pt; font-weight: bold; margin: 7mm 0 2mm }
.notes p { margin: 0 0 2mm } .notes ul { margin: 0; padding-left: 5mm } .notes li { margin: 0 0 1.5mm }
</style>${pages.map((svg, i) => `<div class="page">${svg.replace(/<svg([^>]*?) width="[^"]*" height="[^"]*"/, "<svg$1")}<div class="foot"><span>${footer}</span><span>${i + 1}</span></div></div>`).join("")}${notesPage}`;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: out, format: "A4", printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log(out, pages.length + (cfg.notes ? 1 : 0), "pages");
