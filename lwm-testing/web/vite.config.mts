import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

// `pnpm dev` serves the app on 7401 with hot reload and sends /api to the server (7400).
// `pnpm web:build` writes web/dist, which the server serves itself.
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@shared": fileURLToPath(new URL("../shared", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 7401,
    strictPort: true,
    fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] },
    proxy: {
      "/api": { target: process.env.LWM_TESTING_API_PROXY ?? "http://127.0.0.1:7400" },
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
