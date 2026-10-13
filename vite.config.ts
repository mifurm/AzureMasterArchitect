import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  root: ".",
  build: {
    outDir: "dist/client",
    emptyOutDir: true
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3001"
    }
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/client/test-setup.ts"],
    coverage: {
      reporter: ["text", "html"]
    }
  }
});
