import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@tanstack/react-router": path.resolve(__dirname, "src/routerShim.ts"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4100,
    strictPort: true,
    allowedHosts: true,
  },
});
