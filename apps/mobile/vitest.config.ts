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
    include: ['src/**/*.test.ts'],
  },
});
