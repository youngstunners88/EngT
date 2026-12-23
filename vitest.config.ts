import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Unit tests for the pure layers (lib/engine, lib/mastery, lib/learner-store) and the API routes' input checks.
// Co-located as *.test.ts.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["lib/**/*.test.ts", "app/**/*.test.ts"], environment: "node" },
})
