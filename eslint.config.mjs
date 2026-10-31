// ESLint for the whole workspace (audit OPS-06, decision D16). It looks for bugs, not style: no formatting rules, so it
// never fights the code's own layout. `pnpm lint` runs it; `pnpm check` runs it with everything else.
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-web/**',
      '**/dist-public/**',
      'generated/**',
      'apps/mobile/android/**',
      'apps/mobile/ios/**',
      'apps/mobile/.expo/**',
      'backend/api/.wrangler/**',
      '**/*.generated.ts',
      '.claude/**',
      'tts-samples/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: { ...globals.node, ...globals.es2022 } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // Unused names: `_`-prefixed ones are deliberate.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-unused-vars': 'off',
      // `catch {}` is how the code says "nothing to do" (audit ARC-11 tracks the silent ones separately).
      'no-empty': ['error', { allowEmptyCatch: true }],
      // The scrubbers and the doc parser match control characters on purpose.
      'no-control-regex': 'off',
      // The code uses `any` rarely and on purpose at library seams; typecheck is the gate for types.
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    files: ['apps/mobile/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // React Native modules that only exist on a device are loaded with a lazy require.
    files: ['apps/mobile/src/**/*.{ts,tsx}'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // The e2e scripts run code inside the page (`page.evaluate`).
    files: ['apps/mobile/e2e/**/*.mjs'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['**/*.cjs', '**/*.config.js', 'apps/mobile/plugins/**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
