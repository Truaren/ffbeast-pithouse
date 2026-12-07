import react from "@vitejs/plugin-react-swc";
import path from "path";
import { defineConfig, type Plugin } from "vite";

const resolvePath = (p: string) => path.resolve(__dirname, p);

/** The icon fonts ship in formats that WebView2 never loads. */
const dropLegacyFonts = (): Plugin => ({
  name: "drop-legacy-fonts",
  generateBundle(_, bundle) {
    for (const file of Object.keys(bundle)) {
      if (/.(eot|woff)$/.test(file)) delete bundle[file];
    }
  },
});

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      "@": resolvePath("./src"),
      "@assets": resolvePath("./src/assets"),
      "@styles": resolvePath("./src/styles"),
      "@components": resolvePath("./src/components"),
      "@pages": resolvePath("./src/pages"),
      "@types": resolvePath("./src/types"),
    },
  },
  plugins: [react(), dropLegacyFonts()],
  base: "./",
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? "0.0.0"),
  },
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: `@use "@/styles/_mixins.scss" as *;`,
      },
    },
  },
});
