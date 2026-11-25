import { defineConfig } from 'vitest/config';

// Slow suite: league calibration, slider balance, exploit search and the lab tests.
export default defineConfig({
  test: {
    include: ['tests/calibration/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
    testTimeout: 1_800_000,
    hookTimeout: 1_800_000,
    pool: 'forks',
    fileParallelism: true,
  },
});
