import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url).href);

/** Unit tests for the PURE modules only (data layer, account logic): no React Native, no expo. */
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/assets\//, replacement: src('./assets/') },
      { find: /^@\//, replacement: src('./src/') },
    ],
  },
  test: {
    environment: 'node',
    // Every test under src/, so a test added in a new folder cannot silently never run.
    // plugins/: the Expo config plugins (plain Node, run by `expo prebuild`).
    include: ['src/**/*.test.ts', 'plugins/**/*.test.ts'],
    // tools/phone-build sets VITEST_MAX_WORKERS: on Ben's PC one worker per core ran out of memory and the slow tests
    // timed out (2026-11-04). Unset, vitest picks its default.
    ...(process.env.VITEST_MAX_WORKERS ? { maxWorkers: Number(process.env.VITEST_MAX_WORKERS), testTimeout: 600_000 } : {}),
  },
});
