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
      "/api": "http://127.0.0.1:3001"
    }
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/client/test-setup.ts"],
    // The suite also runs on shared CI runners that are sometimes two or three times slower than a laptop; a compute-bound
    // test that takes 1.6 s locally took 5.3 s on one and failed at the 5 s default. A hung test still fails, just later.
    testTimeout: 20_000,
    coverage: {
      reporter: ["text", "html"]
    }
  }
});
