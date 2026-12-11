import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  base: "/devui",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  optimizeDeps: {
    exclude: ["unkernel", "wland"],
  },
  build: {
    outDir: '../static/devui',
    emptyOutDir: true
  },
  server: {
    host: true,
    port: 8087,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "https://127.0.0.1:8081",
        changeOrigin: false,
        ws: true,
        secure: false,
      },
    },
  },
})