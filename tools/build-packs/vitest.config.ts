import { defineConfig } from 'vitest/config';

// The writePacks suites write every pack of the real course to disk (twice for the determinism test). On Ben's PC
// (Windows, Defender scanning each new file) they took over 5 s and failed the phone-build gate on 1.10.64 twice
// (2026-11-22), while passing in about a second on Linux. Same limits as packages/core.
export default defineConfig({
  test: {
    testTimeout: 60_000,
    // tools/phone-build sets VITEST_MAX_WORKERS; there everything is slower, so the per-test limit goes up too.
    ...(process.env.VITEST_MAX_WORKERS ? { maxWorkers: Number(process.env.VITEST_MAX_WORKERS), testTimeout: 600_000 } : {}),
  },
});
