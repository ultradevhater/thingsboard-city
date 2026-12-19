import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
