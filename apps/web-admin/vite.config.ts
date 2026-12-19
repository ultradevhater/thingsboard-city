import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          recharts: ["recharts"],
          leaflet: ["leaflet"],
          "lucide-react": ["lucide-react"],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api/ws": {
        target: "wss://thingsboard.cloud",
        ws: true,
        changeOrigin: true,
        secure: true,
      },
      "/api": {
        target: "https://thingsboard.cloud",
        changeOrigin: true,
        secure: true,
      },
    },
  },
});
