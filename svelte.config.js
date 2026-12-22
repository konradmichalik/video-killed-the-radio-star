import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// The components still use Svelte's legacy syntax (export let, on:click, slots).
// It works as before, but every use now logs a deprecation notice. Hide only
// those codes, so real warnings (a11y, unused CSS, …) stay visible. Remove this
// once the components are migrated to runes.
const LEGACY_SYNTAX = /_deprecated$/;

export default {
  preprocess: vitePreprocess(),
  compilerOptions: {
    warningFilter: (warning) => !LEGACY_SYNTAX.test(warning.code),
  },
};
