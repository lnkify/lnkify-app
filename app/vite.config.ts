import { defineConfig } from "vite";
import path from "path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In dev, proxy GraphQL to the local server so the app is same-origin (mirrors
// production, where Caddy routes app.lnkify.io/graphql -> server).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  server: {
    proxy: {
      "/graphql": { target: "http://localhost:4000", changeOrigin: true },
    },
  },
});
