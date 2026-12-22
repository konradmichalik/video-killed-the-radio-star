import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
  preprocess: vitePreprocess(),
  // No component may fall back to Svelte's legacy syntax.
  compilerOptions: { runes: true },
};
