import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { tracesSheetsApiPlugin } from "./vite-sheets-plugin";

export default defineConfig({
  // Keep this copy pinned to its own Supabase project for every build.
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://lhxrfssvmcjvoequadng.supabase.co"),
    "import.meta.env.VITE_TRACES_API_URL": JSON.stringify("https://lhxrfssvmcjvoequadng.supabase.co/functions/v1/traces-api"),
    "import.meta.env.VITE_ENABLE_BACKEND_SECURITY": JSON.stringify("true"),
  },
  plugins: [react(), tailwindcss(), tracesSheetsApiPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "three-vendor": ["three"],
          "motion-vendor": ["gsap", "lenis"],
          "react-vendor": ["react", "react-dom"],
        },
      },
    },
  },
  server: {
    port: 5173,
    open: false,
    allowedHosts: true,
  },
});
