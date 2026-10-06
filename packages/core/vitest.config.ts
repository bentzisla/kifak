import { defineConfig } from 'vitest/config';

// Several suites play or transform every lesson of the real course (generated/content/course.json); they are
// compute-bound and take seconds, so the 5 s default fails them on a busy CI runner.
export default defineConfig({
  test: { testTimeout: 60_000 },
});
