import { defineConfig } from 'vitest/config';

// Several suites play or transform every lesson of the real course (generated/content/course.json); they are
// compute-bound and take seconds, so the 5 s default fails them on a busy CI runner. They grow with the course: the
// whole-lexicon distractor check of practice/generate.test.ts passed 60 s on a 4-core runner once u47 was written.
export default defineConfig({
  test: {
    testTimeout: 180_000,
    // tools/phone-build sets VITEST_MAX_WORKERS (Ben's PC ran out of memory with a worker per core, 2026-11-04).
    // There the whole-course suites take minutes (generate.test.ts 350 s), so the per-test limit goes up too.
    ...(process.env.VITEST_MAX_WORKERS ? { maxWorkers: Number(process.env.VITEST_MAX_WORKERS), testTimeout: 600_000 } : {}),
  },
});
