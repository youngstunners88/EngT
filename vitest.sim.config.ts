import { defineConfig } from "vitest/config"
import { fileURLToPath } from "node:url"

/** `npm run sim`: simulated learners (lib/sim/sim.spec.ts). Kept out of `npm test` because it is slower. */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: { include: ["lib/sim/**/*.spec.ts"], environment: "node", testTimeout: 120_000 },
})
