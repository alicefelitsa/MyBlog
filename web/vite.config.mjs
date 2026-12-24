import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";
export default defineConfig({
  plugins: [vue(), {
    name: "font-licenses",
    generateBundle() {
      for (const pkg of ["@fontsource/fredoka", "@fontsource-variable/noto-sans-sc"]) {
        this.emitFile({
          type: "asset",
          fileName: `assets/${pkg.split("/")[1]}-LICENSE.txt`,
          source: readFileSync(new URL(`./node_modules/${pkg}/LICENSE`, import.meta.url)),
        });
      }
    },
  }],
  build: { outDir: "../views/dist", emptyOutDir: true },
});
