import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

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
    include: [
      'src/data/**/*.test.ts',
      'src/features/account/**/*.test.ts',
      'src/features/errors/**/*.test.ts',
      'src/features/complete/**/*.test.ts',
      'src/features/friends/**/*.test.ts',
      'src/features/learn/**/*.test.ts',
      'src/features/lesson/**/*.test.ts',
      'src/features/profile/**/*.test.ts',
      'src/features/reports/**/*.test.ts',
      'src/features/storage/**/*.test.ts',
      'src/features/words/**/*.test.ts',
    ],
  },
});
