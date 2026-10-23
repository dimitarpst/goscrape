import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "/api": "http://localhost:3000",
      "/scrapePage": "http://localhost:3000",
      "/sellerMeta": "http://localhost:3000",
      "/sellerGames": "http://localhost:3000",
      "/admin": "http://localhost:3000",
      "/healthz": "http://localhost:3000",
    },
  },
})
