<script>
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import { currentVideo, revealHint, revealNowPlaying, recordGuess } from '../lib/stores.js';

  let { onopen } = $props();

  // per-track phase: guessing -> revealed -> rated
  let phase = $state('guessing');
  let lastId = null;
  let lastReveal = 0;

  // A new track starts over. A reveal (button or the "I" key) moves guessing ->
  // revealed, but only one that came after the track change.
  let id = $derived($currentVideo?.video_id ?? null);
  $effect(() => {
    const trackChanged = id !== lastId;
    const revealed = $revealHint !== lastReveal;
    lastId = id;
    lastReveal = $revealHint;
    if (trackChanged) phase = 'guessing';
    else if (revealed && untrack(() => phase) === 'guessing') phase = 'revealed';
  });

  function rate(correct) {
    recordGuess(correct);
    phase = 'rated';
  }
</script>

<div
  class="game-bar"
  role="group"
  aria-label="Solo guess controls"
  transition:fade={{ duration: 150 }}
>
  {#if phase === 'guessing'}
    <button class="game-bar__cta gold" type="button" onclick={revealNowPlaying}>? Reveal</button>
  {:else if phase === 'revealed'}
    <button class="game-bar__cta" type="button" onclick={() => rate(true)}>✓ I knew it</button>
    <button class="game-bar__cta warn" type="button" onclick={() => rate(false)}>✗ Missed</button>
  {:else}
    <span class="status">▶ Next track</span>
  {/if}

  <button class="game-bar__ghost" type="button" aria-label="Open game sheet" onclick={onopen}>
    Open
  </button>
</div>

<style>
  /* Phase-specific colour variants — base structure comes from .game-bar__cta in app.css. */
  .game-bar__cta.gold {
    background: var(--bug-yellow);
  }
  .game-bar__cta.warn {
    background: var(--accent);
    color: #fff;
  }
  .status {
    font-family: 'Anton', sans-serif;
    font-size: 14px;
    letter-spacing: 2px;
    color: var(--accent-2);
    text-transform: uppercase;
  }
</style>
