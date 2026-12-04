import { defineConfig } from "astro/config";

// Static output only (GitHub Pages): the generated score files are copied into dist/p/ by scripts/pages.mjs.
export default defineConfig({
  site: "https://www.opuslibre.fr", // own domain since 04/12/2026 (canonical and alternate links are absolute)
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
  vite: { build: { assetsInlineLimit: 0 } },
});
