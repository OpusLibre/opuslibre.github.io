// node render-range.mjs file.mei "50-78" out-prefix  → PNG pages of those bars (every bar numbered)
import createVerovioModule from "verovio/wasm"; import { VerovioToolkit } from "verovio/esm"; import fs from "fs"; import sharp from "sharp";
const [inp, range, out] = process.argv.slice(2);
const tk = new VerovioToolkit(await createVerovioModule());
tk.setOptions({ pageWidth: 2100, pageHeight: 2970, scale: 50, breaks: "auto", footer: "none", header: "none", mnumInterval: 1, adjustPageHeight: true });
if (!tk.loadData(fs.readFileSync(inp, "utf8"))) { console.error("MEI invalide"); process.exit(1); }
tk.select({ measureRange: range }); tk.redoLayout();
const log = tk.getLog(); if (log) console.error(log.split("\n").filter(l => /error|warn/i.test(l)).slice(0, 20).join("\n"));
for (let p = 1; p <= tk.getPageCount(); p++)
  await sharp(Buffer.from(tk.renderToSVG(p)), { density: 110 }).flatten({ background: "#fff" }).png().toFile(`${out}-${p}.png`);
console.log("pages", tk.getPageCount());
