<script>
  import { get } from 'svelte/store';
  import {
    queueOpen,
    guideOpen,
    playlist,
    index,
    currentVideo,
    favoritesMode,
    favorites,
  } from '../lib/stores.js';
  import { loadQueue, resetErrors } from '../lib/player.js';
  import Sheet from './Sheet.svelte';

  let items = $state.raw([]); // replaced as a whole, never mutated

  // The queue is usually the whole catalogue; rendering 1000+ rows is slow on
  // tablets. Start with what plays next and offer the rest on demand.
  const UPCOMING = 100;
  let from = $state(0);
  let showAll = $state(false);
  // [track, position in the whole queue]
  let rows = $derived(
    items.map((track, i) => [track, i]).slice(...(showAll ? [0] : [from, from + 1 + UPCOMING])),
  );

  // snapshot the live queue each time the panel opens
  $effect(() => {
    if (!$queueOpen) return;
    items = [...get(playlist)];
    from = get(index);
    showAll = false;
  });

  let nowId = $derived($currentVideo ? $currentVideo.video_id : null);

  function swap(i, j) {
    if (i < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    items = next;
  }
  function remove(i) {
    if (items.length <= 1) return; // keep at least one track
    const removed = items[i];
    items = items.filter((_, idx) => idx !== i);
    // When the Favorites channel is active, removing from the queue also
    // unfavourites the track so the user can prune their personal channel
    // directly from here.
    if (get(favoritesMode) && removed?.video_id) {
      favorites.update((s) => new Set([...s].filter((id) => id !== removed.video_id)));
    }
  }

  function apply() {
    if (!items.length) return;
    const curId = get(currentVideo)?.video_id;
    const newIndex = items.findIndex((t) => t.video_id === curId);
    const keepCurrent = newIndex >= 0;
    playlist.set(items);
    index.set(keepCurrent ? newIndex : 0);
    resetErrors();
    queueOpen.set(false);
    loadQueue(keepCurrent ? newIndex : 0, keepCurrent);
  }
</script>

<Sheet
  open={$queueOpen}
  label="Queue — reorder and remove songs"
  accent="var(--accent-2)"
  backLabel="Back to TV Guide"
  onclose={() => queueOpen.set(false)}
  onback={() => {
    queueOpen.set(false);
    guideOpen.set(true);
  }}
>
  {#snippet title()}
    <span class="sheet-wordmark" aria-hidden="true">
      <span class="sheet-wm-1">VIDEO KILLED</span>
      <span class="sheet-wm-2">THE RADIO STAR</span>
    </span>
    <span class="sheet-subheading">QUEUE <small class="count">{items.length} tracks</small></span>
  {/snippet}

  <ol class="rows">
    {#each rows as [t, i] (t.video_id)}
      <li class={['row', t.video_id === nowId && 'now']}>
        <span class="pos">{t.video_id === nowId ? '▶' : i + 1}</span>
        <span class="meta">
          <span class="artist">{t.artist}</span>
          <span class="title">{t.title} · {t.year}</span>
        </span>
        <span class="ctrls">
          <button
            type="button"
            aria-label="Move up"
            disabled={i === 0}
            onclick={() => swap(i - 1, i)}>▲</button
          >
          <button
            type="button"
            aria-label="Move down"
            disabled={i === items.length - 1}
            onclick={() => swap(i, i + 1)}>▼</button
          >
          <button
            type="button"
            class="rm"
            aria-label="Remove"
            disabled={items.length <= 1}
            onclick={() => remove(i)}>✕</button
          >
        </span>
      </li>
    {/each}
  </ol>
  {#if rows.length < items.length}
    <button class="btn-brutal-ghost show-all" type="button" onclick={() => (showAll = true)}
      >Show all {items.length} tracks</button
    >
  {/if}

  <button class="btn-brutal apply" type="button" onclick={apply}>Apply queue</button>
  <p class="note">Reordering/removing here is a one-off edit of the current queue (not saved).</p>
</Sheet>

<style>
  .show-all {
    display: block;
    margin: 14px auto;
  }
  /* slotted title count (styled in this component's scope) */
  .count {
    font-family: 'VT323', monospace;
    font-size: 18px;
    color: rgba(255, 255, 255, 0.4);
    letter-spacing: 1px;
  }

  .rows {
    list-style: none;
    margin: 0 0 18px;
    padding: 0;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 6px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .row.now {
    background: rgba(255, 46, 99, 0.12);
  }
  .pos {
    flex: 0 0 28px;
    text-align: center;
    font-family: 'VT323', monospace;
    font-size: 20px;
    color: rgba(255, 255, 255, 0.45);
  }
  .row.now .pos {
    color: var(--accent);
  }
  .meta {
    flex: 1 1 auto;
    min-width: 0;
  }
  .meta .artist {
    display: block;
    font-family: 'Archivo', sans-serif;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta .title {
    display: block;
    font-family: 'VT323', monospace;
    font-size: 17px;
    letter-spacing: 1px;
    color: rgba(255, 255, 255, 0.5);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ctrls {
    flex: 0 0 auto;
    display: flex;
    gap: 6px;
  }
  .ctrls button {
    width: 38px;
    height: 38px;
    font-size: 15px;
    background: transparent;
    border: 1px solid rgba(255, 255, 255, 0.25);
    color: rgba(255, 255, 255, 0.8);
    cursor: pointer;
  }
  .ctrls button:disabled {
    opacity: 0.25;
    cursor: default;
  }
  .ctrls button:not(:disabled):hover {
    border-color: var(--accent-2);
    color: var(--accent-2);
  }
  .ctrls .rm:not(:disabled):hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  /* All shared neo-brutalist button styling lives in src/app.css under
     .btn-brutal. */
  .note {
    font-family: 'VT323', monospace;
    font-size: 15px;
    letter-spacing: 1px;
    color: rgba(255, 255, 255, 0.35);
    text-align: center;
    margin: 12px 0 0;
  }
</style>
