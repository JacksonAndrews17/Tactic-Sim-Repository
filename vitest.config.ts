import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/engine/**/*.test.ts', 'tests/ui/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
    testTimeout: 120_000,
  },
});
