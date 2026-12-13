// @ts-check
import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default [
  {
    ignores: [
      '**/dist/',
      'coverage/',
      '**/node_modules/',
      'playwright-report/',
      'test-results/',
      '.claude/',
      'data/',
      'packages/sources/fixtures/',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['apps/web/src/**/*.js', 'apps/web/test/**/*.js', 'e2e/**/*.js'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['apps/*/bin/**/*.js', 'scripts/**/*.js', 'packages/*/scripts/**/*.js'],
    rules: { 'no-console': 'off' },
  },
  // Spec §2.3: packages/core is pure: no DOM, network, filesystem, DB or Date.now().
  {
    files: ['packages/core/src/**/*.js'],
    languageOptions: { globals: { ...globals.es2021 } },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', 'fs', 'path', 'http', 'https', 'net', 'child_process', 'better-sqlite3'],
              message: 'packages/core must stay pure (spec §2.3).',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Inject a clock instead of Date.now() (spec §2.3).' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'Inject a clock instead of new Date() (spec §2.3).',
        },
      ],
    },
  },
  prettier,
];
