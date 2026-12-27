import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";
export default defineConfig({
  plugins: [vue(), {
    // Semi 各组件直接声明普通字体栈，保留独立的等宽字体。
    name: "semi-text-font",
    enforce: "pre",
    transform(css, id) {
      if (!id.endsWith("/@douyinfe/semi-ui/dist/css/semi.min.css")) return;
      return css.replace(/font-family:"Inter",[^;}]+/g, "font-family:var(--text-font)");
    },
  }, {
    name: "fredoka-license",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "assets/fredoka-LICENSE.txt",
        source: readFileSync(new URL("./node_modules/@fontsource/fredoka/LICENSE", import.meta.url)),
      });
    },
  }],
  build: { outDir: "../views/dist", emptyOutDir: true },
});
