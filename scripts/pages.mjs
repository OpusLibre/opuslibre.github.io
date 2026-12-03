#!/usr/bin/env node
/**
 * GitHub Pages output: everything is static, so the generated score files go next to the
 * site (dist/p/<slug>/<key>/) and the root page sends visitors to their language.
 */
import { cp, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
await cp(path.join(root, "build/files/p"), path.join(dist, "p"), { recursive: true });
const SITE = "https://opuslibre.github.io";
const AVAILABLE = ["fr"];
await writeFile(
  path.join(dist, "index.html"),
  `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Opus Libre</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="/fr/">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="google-site-verification" content="tJu637IfPUCQkLPWyK7x0UopwS8lBAml0nxz_b8gbxw">
<script>
  const wanted = (navigator.languages || [navigator.language || ""]).map((l) => l.slice(0, 2).toLowerCase()).find((l) => ${JSON.stringify(AVAILABLE)}.includes(l));
  location.replace("/" + (wanted || "fr") + "/");
</script>
<meta http-equiv="refresh" content="0; url=/fr/">
</head><body><p><a href="/fr/">Opus Libre — partitions libres</a></p></body></html>
`,
);
await writeFile(path.join(dist, ".nojekyll"), "");

// Sitemap + robots.txt so search engines find every page (all pages are directories with an index.html).
const pages = (await readdir(dist, { recursive: true }))
  .filter((f) => f.endsWith("index.html") && f !== "index.html" && !f.startsWith("404") && !f.startsWith("p/"))
  .map((f) => `/${path.dirname(f).split(path.sep).join("/")}/`)
  .sort();
await writeFile(
  path.join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join("\n")}
</urlset>
`,
);
await writeFile(path.join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`✓ sitemap.xml (${pages.length} pages) et robots.txt`);
console.log("✓ dist/ prêt pour GitHub Pages (fichiers des partitions sous /p/)");
