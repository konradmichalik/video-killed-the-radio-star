import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default [
  js.configs.recommended,
  ...svelte.configs['flat/recommended'],
  prettier,
  ...svelte.configs['flat/prettier'],
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        YT: 'readonly', // YouTube IFrame API global
      },
    },
  },
  {
    // svelte-check reports the same compiler warnings and respects the filter in
    // svelte.config.js; this rule doesn't.
    rules: { 'svelte/valid-compile': 'off' },
  },
  {
    files: ['tests/**', 'e2e/**', 'scripts/**', '*.config.js'],
    languageOptions: { globals: { ...globals.node, fetch: 'readonly' } },
  },
  {
    ignores: ['dist/', 'node_modules/', 'public/'],
  },
];
