// node verovio-balanced.mjs file.mei out-prefix ['{"verovio":"options"}'] → out-prefix-1.png, -2.png…
// House layout (verovio-layout.mjs): balanced full-width systems, one tuplet convention.
import fs from "fs"; import sharp from "sharp";
import { engrave } from "./verovio-layout.mjs";
const [inp, outPrefix, opts] = process.argv.slice(2);
const { pages, summary } = engrave(fs.readFileSync(inp, "utf8"), { options: opts ? JSON.parse(opts) : {} });
console.log(summary);
for (const [i, svg] of pages.entries())
  await sharp(Buffer.from(svg), { density: 110 }).flatten({ background: "#fff" }).png().toFile(`${outPrefix}-${i + 1}.png`);
console.log("pages", pages.length);
