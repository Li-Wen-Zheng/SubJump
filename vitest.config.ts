import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'extension/src'),
    },
  },
  test: {
    include: ['packages/**/test/**/*.test.ts', 'extension/test/**/*.test.ts'],
    environment: 'node',
    reporters: ['default'],
    coverage: {
      include: ['packages/*/src/**/*.ts'],
      reporter: ['text', 'html'],
    },
  },
});
