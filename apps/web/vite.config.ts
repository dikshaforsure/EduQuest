import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The /api proxy keeps the app same-origin in dev, so the httpOnly session cookie just works.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // API_PROXY lets the end-to-end tests point a second dev server at their own API.
    proxy: { "/api": process.env.API_PROXY ?? "http://localhost:4000" },
  },
});
