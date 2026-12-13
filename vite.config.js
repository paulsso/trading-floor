// @ts-check
import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // GitHub Pages serves from /<repo>/; CI sets VITE_BASE for the deploy build.
  base: process.env.VITE_BASE ?? '/',
  plugins: [tailwindcss()],
  server: {
    proxy: { '/api': 'http://localhost:8787' },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js', 'server/**/*.js'],
      exclude: ['src/main.js', 'server/index.js', 'src/data/types.js'],
      reporter: ['text', 'html', 'lcov'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
        'src/domain/**/*.js': { lines: 90, functions: 90, branches: 90, statements: 90 },
      },
    },
  },
});
