import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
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
