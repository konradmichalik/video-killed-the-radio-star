<script>
  import { settingsOpen, guideOpen, crtOn, hintsOn, logoOn, progressOn } from '../lib/stores.js';
  import Sheet from './Sheet.svelte';
  import Toggle from './Toggle.svelte';
</script>

<Sheet
  open={$settingsOpen}
  label="Display settings"
  accent="var(--accent-2)"
  backLabel="Back to TV Guide"
  onclose={() => settingsOpen.set(false)}
  onback={() => {
    settingsOpen.set(false);
    guideOpen.set(true);
  }}
>
  {#snippet title()}
    <span class="sheet-wordmark" aria-hidden="true">
      <span class="sheet-wm-1">VIDEO KILLED</span>
      <span class="sheet-wm-2">THE RADIO STAR</span>
    </span>
    <span class="sheet-subheading">SETTINGS</span>
  {/snippet}

  <p class="intro">Display options for the channel. Changes apply instantly.</p>

  <Toggle label="CRT TUBE FILTER" checked={$crtOn} ontoggle={() => crtOn.update((v) => !v)} />
  <Toggle
    label="SONG INFO"
    hint="(off = guess mode)"
    checked={$hintsOn}
    ontoggle={() => hintsOn.update((v) => !v)}
  />
  <Toggle label="STATION LOGO" checked={$logoOn} ontoggle={() => logoOn.update((v) => !v)} />
  <Toggle
    label="PROGRESS BAR"
    hint="(bottom edge)"
    checked={$progressOn}
    ontoggle={() => progressOn.update((v) => !v)}
  />

  <button class="btn-brutal done" type="button" onclick={() => settingsOpen.set(false)}>Done</button
  >
</Sheet>

<style>
  .intro {
    font-family: 'VT323', monospace;
    font-size: 17px;
    letter-spacing: 1px;
    color: rgba(255, 255, 255, 0.55);
    margin: -6px 0 22px;
  }
  /* Inherits .btn-brutal shape from src/app.css; only the cyan body +
     spacing are sheet-local. */
  .done {
    --btn-bg: var(--accent-2);
    margin-top: 18px;
  }
</style>
