/// <reference types="node" />
import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

// Tests run inside workerd (via Miniflare) against the real wrangler.jsonc: a local D1 and the local
// static assets, no network. The migrations are read here (Node) and applied in test/setup.ts (workerd).
export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL("./migrations", import.meta.url)));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          // The workerd bundled with the pool lags `wrangler deploy`'s and rejects a newer date than it knows
          // (here 2026-08-22). Raise or drop this once the pool ships a workerd that accepts wrangler.jsonc's date.
          compatibilityDate: "2026-08-15",
          bindings: { TEST_MIGRATIONS: migrations, JWT_SECRET: "test-only-secret-not-for-production" },
        },
      }),
    ],
    test: {
      setupFiles: ["./test/setup.ts"],
      // tools/phone-build sets VITEST_MAX_WORKERS on Ben's PC, where a workerd per core ran out of memory and tests
      // timed out (2026-11-04): fewer workers there, and a longer per-test limit for the slow start.
      ...(process.env.VITEST_MAX_WORKERS ? { maxWorkers: Number(process.env.VITEST_MAX_WORKERS), testTimeout: 600_000 } : {}),
    },
  };
});
