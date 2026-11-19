import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  // vmThreads: on Node 26 the default worker pools fail to start any test file
  // ("Cannot read properties of undefined (reading 'config')"); vmThreads runs them.
  test: { environment: "node", pool: "vmThreads", testTimeout: 30_000, hookTimeout: 60_000 },
});
