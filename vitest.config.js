// @ts-check
import { defineConfig } from 'vitest/config';

const strict = { lines: 90, functions: 90, branches: 90, statements: 90 };

export default defineConfig({
  test: {
    environment: 'node',
    include: ['{packages,apps}/*/test/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['{packages,apps}/*/src/**/*.js'],
      reporter: ['text', 'html', 'lcov'],
      // Spec §12: core ≥ 90%; ingest extract/validate/map/derive ≥ 90%; MCP tools/base ≥ 90%; overall ≥ 80%.
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
        'packages/core/src/**/*.js': strict,
        'apps/ingest/src/{extract,validate,map,derive}/**/*.js': strict,
        'apps/mcp/src/{tools,base}/**/*.js': strict,
      },
    },
  },
});
