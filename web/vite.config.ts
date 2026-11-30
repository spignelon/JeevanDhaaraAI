import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Dev server proxies the same paths nginx proxies in Docker, so the app always talks to /api, /agents and /peerjs.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: process.env.VITE_API_TARGET || "http://127.0.0.1:8000", rewrite: (p) => p.replace(/^\/api/, "") },
      "/agents": { target: process.env.VITE_AGENTS_TARGET || "http://127.0.0.1:5000", rewrite: (p) => p.replace(/^\/agents/, "") },
      "/peerjs": { target: process.env.VITE_PEER_TARGET || "http://127.0.0.1:9000", ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 900 },
});
