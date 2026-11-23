// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const eslintConfigPrettier = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: [
      'dist/*',
      'admin/dist/*',
      'admin/node_modules/*',
      'node_modules/*',
      '.expo/*',
      'supabase/*',
    ],
  },
  {
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],

      // React Hook Form's `watch()` returns a non-memoizable function,
      // which the React Compiler lint rule flags on every form. RHF is
      // a deliberate dependency of this project and the pattern is the
      // library's documented API, so the rule is off rather than
      // suppressed with a comment in a dozen files. The practical
      // consequence is that form components opt out of auto-memoisation
      // — acceptable for forms, which are not render-hot.
      'react-hooks/incompatible-library': 'off',
    },
  },
  {
    files: ['**/__tests__/**/*.{ts,tsx}', '**/*.test.{ts,tsx}'],
    rules: {
      // Service tests declare the mock client, call jest.mock(), and
      // only then import the module under test. babel-plugin-jest-hoist
      // lifts jest.mock above the imports regardless, so the ordering
      // is purely for readability: it puts the mock next to the thing
      // it replaces.
      'import/first': 'off',
    },
  },

  // MUST be last. Switches off every ESLint rule that overlaps with
  // Prettier, so the two never disagree about formatting. Lint checks
  // correctness; Prettier owns layout.
  eslintConfigPrettier,
]);
