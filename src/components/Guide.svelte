<script>
  import {
    videos,
    playlist,
    index,
    guideOpen,
    queueOpen,
    searchOpen,
    settingsOpen,
    controlsOpen,
    favorites,
    favoritesMode,
  } from '../lib/stores.js';
  import {
    genresOf,
    countriesOf,
    yearBounds,
    filterVideos,
    shuffle,
    groupCountriesByContinent,
  } from '../lib/data.js';
  import { loadQueue, resetErrors } from '../lib/player.js';
  import { loadFilters, saveFilters } from '../lib/channel.js';
  import { buildPresets } from '../lib/presets.js';
  import { untrack } from 'svelte';
  import { slide } from 'svelte/transition';
  import Sheet from './Sheet.svelte';

  let { onopengame } = $props();

  // Each filter section starts collapsed and shows a teaser; click expands.
  let openSections = $state({ channels: false, year: false, genres: false, origin: false });
  function toggleSection(key) {
    openSections = { ...openSections, [key]: !openSections[key] };
  }

  let boundsLo = $state(1980),
    boundsHi = $state(2020);
  let yearLo = $state(1980),
    yearHi = $state(2020);
  let genres = $state([]);
  let selected = $state({}); // { [genre]: boolean }
  let countries = $state([]);
  let selCountry = $state({}); // { [country]: boolean }
  let foot = $state('');

  // build a { [key]: value } selection map for the genre/country chip state
  function selectionMap(keys, valueOf) {
    return Object.fromEntries(keys.map((k) => [k, valueOf(k)]));
  }

  // initialise once videos are loaded — restoring the last saved channel if any
  $effect(() => {
    if ($videos.length) untrack(initFilters);
  });
  function initFilters() {
    [boundsLo, boundsHi] = yearBounds($videos);
    genres = genresOf($videos);
    countries = countriesOf($videos);
    const saved = loadFilters();
    if (saved) {
      yearLo = Math.min(Math.max(saved.yearMin ?? boundsLo, boundsLo), boundsHi);
      yearHi = Math.min(Math.max(saved.yearMax ?? boundsHi, boundsLo), boundsHi);
      if (yearLo > yearHi) {
        yearLo = boundsLo;
        yearHi = boundsHi;
      }
      const savedGenres = new Set(saved.genres ?? genres);
      selected = selectionMap(genres, (g) => savedGenres.has(g));
      if (!genres.some((g) => selected[g])) {
        selected = selectionMap(genres, () => true);
      }
      const savedCountries = new Set(saved.countries ?? countries);
      selCountry = selectionMap(countries, (c) => savedCountries.has(c));
      if (!countries.some((c) => selCountry[c])) {
        selCountry = selectionMap(countries, () => true);
      }
    } else {
      yearLo = boundsLo;
      yearHi = boundsHi;
      selected = selectionMap(genres, () => true);
      selCountry = selectionMap(countries, () => true);
    }
  }

  // keep the two thumbs from crossing
  function clampMin() {
    if (yearLo > yearHi) yearLo = yearHi;
  }
  function clampMax() {
    if (yearHi < yearLo) yearHi = yearLo;
  }

  let span = $derived(boundsHi - boundsLo || 1);
  let fillLeft = $derived(((yearLo - boundsLo) / span) * 100);
  let fillRight = $derived(100 - ((yearHi - boundsLo) / span) * 100);

  function toggleGenre(g) {
    selected = { ...selected, [g]: !selected[g] };
  }

  function toggleCountry(c) {
    selCountry = { ...selCountry, [c]: !selCountry[c] };
  }

  function setAllGenres(on) {
    selected = selectionMap(genres, () => on);
  }

  function setAllCountries(on) {
    selCountry = selectionMap(countries, () => on);
  }

  // one-tap channel presets, generated from the data. Favorites preset is
  // prepended whenever the user has tagged at least one track.
  let dataPresets = $derived(buildPresets($videos));
  let presets = $derived([
    ...($favorites.size > 0
      ? [{ label: `★ Favorites (${$favorites.size})`, isFavorites: true }]
      : []),
    ...dataPresets,
  ]);
  let selectedGenreCount = $derived(genres.filter((g) => selected[g]).length);
  let selectedCountryCount = $derived(countries.filter((c) => selCountry[c]).length);
  let continentGroups = $derived(groupCountriesByContinent(countries));

  function applyPreset(p) {
    if (p.isFavorites) {
      const favSet = $favorites;
      const filtered = $videos.filter((v) => favSet.has(v.video_id));
      if (!filtered.length) {
        foot = '// NO FAVORITES YET';
        return;
      }
      foot = '';
      playlist.set(shuffle(filtered));
      index.set(0);
      favoritesMode.set(true);
      resetErrors();
      guideOpen.set(false);
      loadQueue(0);
      return;
    }
    yearLo = Math.min(Math.max(p.yearMin, boundsLo), boundsHi);
    yearHi = Math.min(Math.max(p.yearMax, boundsLo), boundsHi);
    const wantG = p.genres ? new Set(p.genres) : new Set(genres);
    selected = selectionMap(genres, (g) => wantG.has(g));
    const wantC = p.countries ? new Set(p.countries) : new Set(countries);
    selCountry = selectionMap(countries, (c) => wantC.has(c));
    apply(); // reflect in the UI, save, build queue and play immediately
  }

  function apply() {
    const chosenG = new Set(genres.filter((g) => selected[g]));
    const chosenC = countries.filter((c) => selCountry[c]);
    // only constrain by country when a strict subset is picked
    const countryFilter =
      chosenC.length && chosenC.length < countries.length ? new Set(chosenC) : null;
    const filtered = filterVideos($videos, {
      yearMin: yearLo,
      yearMax: yearHi,
      genres: chosenG,
      countries: countryFilter,
    });
    if (!filtered.length) {
      foot = '// NO SIGNAL — adjust your filters';
      return;
    }
    foot = '';
    saveFilters({
      yearMin: yearLo,
      yearMax: yearHi,
      genres: genres.filter((g) => selected[g]),
      countries: chosenC,
    });
    playlist.set(shuffle(filtered));
    index.set(0);
    favoritesMode.set(false);
    resetErrors();
    guideOpen.set(false);
    loadQueue(0);
  }

  function openQueue() {
    guideOpen.set(false);
    queueOpen.set(true);
  }

  function openSearch() {
    guideOpen.set(false);
    searchOpen.set(true);
  }

  function openControls() {
    guideOpen.set(false);
    controlsOpen.set(true);
  }

  function openSettings() {
    guideOpen.set(false);
    settingsOpen.set(true);
  }

  function openGame() {
    guideOpen.set(false);
    onopengame();
  }
</script>

<Sheet
  open={$guideOpen}
  label="TV Guide — filters and presets"
  accent="var(--accent)"
  onclose={() => guideOpen.set(false)}
>
  {#snippet title()}
    <span class="sheet-wordmark" aria-hidden="true">
      <span class="sheet-wm-1">VIDEO KILLED</span>
      <span class="sheet-wm-2">THE RADIO STAR</span>
    </span>
    <span class="sheet-subheading">TV GUIDE</span>
  {/snippet}

  {#snippet actions()}
    <button class="icon-btn" type="button" aria-label="Game mode" onclick={openGame}>
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <!-- gamepad / controller silhouette -->
        <path
          d="M6 8 L4 14 a3 3 0 0 0 5 1.5 l1.5 -2 h3 l1.5 2 a3 3 0 0 0 5 -1.5 L18 8 a3 3 0 0 0 -3 -2 H9 a3 3 0 0 0 -3 2 z"
        />
        <line x1="8" y1="11" x2="10" y2="11" />
        <line x1="9" y1="10" x2="9" y2="12" />
        <circle cx="15" cy="10.5" r="0.8" fill="currentColor" />
        <circle cx="16.5" cy="12" r="0.8" fill="currentColor" />
      </svg>
    </button>
    <button class="icon-btn" type="button" aria-label="Controls reference" onclick={openControls}
      >?</button
    >
    <button class="icon-btn" type="button" aria-label="Display settings" onclick={openSettings}>
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <line x1="4" y1="21" x2="4" y2="14" />
        <line x1="4" y1="10" x2="4" y2="3" />
        <line x1="12" y1="21" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12" y2="3" />
        <line x1="20" y1="21" x2="20" y2="16" />
        <line x1="20" y1="12" x2="20" y2="3" />
        <line x1="1" y1="14" x2="7" y2="14" />
        <line x1="9" y1="8" x2="15" y2="8" />
        <line x1="17" y1="16" x2="23" y2="16" />
      </svg>
    </button>
    <button class="icon-btn" type="button" aria-label="Search tracks" onclick={openSearch}>
      <svg
        viewBox="0 0 16 16"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <circle cx="7" cy="7" r="4.5" />
        <line x1="10.4" y1="10.4" x2="14.5" y2="14.5" />
      </svg>
    </button>
    <button class="icon-btn" type="button" aria-label="View queue" onclick={openQueue}>
      <svg
        viewBox="0 0 16 16"
        width="18"
        height="18"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <line x1="2" y1="4" x2="14" y2="4" />
        <line x1="2" y1="8" x2="14" y2="8" />
        <line x1="2" y1="12" x2="14" y2="12" />
      </svg>
    </button>
  {/snippet}

  <p class="library-stat" aria-live="polite">
    // LIBRARY · <strong>{$videos.length}</strong>
    {$videos.length === 1 ? 'TRACK' : 'TRACKS'}{#if boundsLo && boundsHi}
      · {boundsLo}–{boundsHi}{/if}
  </p>

  <section class="block">
    <button
      type="button"
      class="block-header"
      aria-expanded={openSections.channels}
      onclick={() => toggleSection('channels')}
    >
      <span class="label">CHANNELS</span>
      <span class="block-preview">
        {presets.length} preset{presets.length === 1 ? '' : 's'}
        <span class={['chev', openSections.channels && 'open']}>▾</span>
      </span>
    </button>
    {#if openSections.channels}
      <div class="block-body" transition:slide={{ duration: 220 }}>
        <div class="preset-list">
          {#each presets as p (p.label)}
            <button type="button" class="preset-chip" onclick={() => applyPreset(p)}
              >{p.label}</button
            >
          {/each}
        </div>
      </div>
    {/if}
  </section>

  <section class="block">
    <button
      type="button"
      class="block-header"
      aria-expanded={openSections.year}
      onclick={() => toggleSection('year')}
    >
      <span class="label">YEAR RANGE</span>
      <span class="block-preview">
        <span class="preview-value">{yearLo} — {yearHi}</span>
        <span class={['chev', openSections.year && 'open']}>▾</span>
      </span>
    </button>
    {#if openSections.year}
      <div class="block-body" transition:slide={{ duration: 220 }}>
        <div class="range-wrap">
          <div class="range-track">
            <div class="range-fill" style="left:{fillLeft}%; right:{fillRight}%"></div>
          </div>
          <input
            type="range"
            min={boundsLo}
            max={boundsHi}
            aria-label="From year"
            bind:value={yearLo}
            oninput={clampMin}
          />
          <input
            type="range"
            min={boundsLo}
            max={boundsHi}
            aria-label="To year"
            bind:value={yearHi}
            oninput={clampMax}
          />
        </div>
      </div>
    {/if}
  </section>

  <section class="block">
    <button
      type="button"
      class="block-header"
      aria-expanded={openSections.genres}
      onclick={() => toggleSection('genres')}
    >
      <span class="label">GENRES</span>
      <span class="block-preview">
        {selectedGenreCount} of {genres.length} selected
        <span class={['chev', openSections.genres && 'open']}>▾</span>
      </span>
    </button>
    {#if openSections.genres}
      <div class="block-body" transition:slide={{ duration: 220 }}>
        <div class="bulk-actions">
          <button type="button" class="bulk-btn" onclick={() => setAllGenres(true)}
            >Select all</button
          >
          <button type="button" class="bulk-btn" onclick={() => setAllGenres(false)}
            >Deselect all</button
          >
        </div>
        <div class="genre-list">
          {#each genres as g (g)}
            <button
              type="button"
              class={['chip', selected[g] && 'on']}
              aria-pressed={selected[g]}
              onclick={() => toggleGenre(g)}>{g}</button
            >
          {/each}
        </div>
      </div>
    {/if}
  </section>

  {#if countries.length}
    <section class="block">
      <button
        type="button"
        class="block-header"
        aria-expanded={openSections.origin}
        onclick={() => toggleSection('origin')}
      >
        <span class="label">ORIGIN</span>
        <span class="block-preview">
          {selectedCountryCount} of {countries.length} selected
          <span class={['chev', openSections.origin && 'open']}>▾</span>
        </span>
      </button>
      {#if openSections.origin}
        <div class="block-body" transition:slide={{ duration: 220 }}>
          <div class="bulk-actions">
            <button type="button" class="bulk-btn" onclick={() => setAllCountries(true)}
              >Select all</button
            >
            <button type="button" class="bulk-btn" onclick={() => setAllCountries(false)}
              >Deselect all</button
            >
          </div>
          {#each continentGroups as g (g.continent)}
            <div class="continent-group">
              <span class="continent-label">{g.label}</span>
              <div class="genre-list">
                {#each g.countries as c (c)}
                  <button
                    type="button"
                    class={['chip', selCountry[c] && 'on']}
                    aria-pressed={selCountry[c]}
                    onclick={() => toggleCountry(c)}>{c}</button
                  >
                {/each}
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  <button class="btn-brutal apply" type="button" onclick={apply}>Play channel</button>
  {#if foot}<p class="foot">{foot}</p>{/if}
</Sheet>

<style>
  .library-stat {
    margin: 0 0 8px;
    font-family: 'VT323', monospace;
    font-size: clamp(15px, 1.7vw, 19px);
    letter-spacing: 2px;
    color: rgba(255, 255, 255, 0.45);
    text-transform: uppercase;
  }
  .library-stat strong {
    color: var(--accent-2);
    font-weight: normal;
  }
  .block {
    margin-bottom: 18px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
  .block:first-of-type {
    border-top: none;
  }
  .block-header {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    background: transparent;
    border: none;
    padding: 14px 0 12px;
    color: inherit;
    cursor: pointer;
    text-align: left;
    transition: color 0.12s ease;
  }
  .block-header:hover .label,
  .block-header:hover .block-preview {
    color: #fff;
  }
  .label {
    font-family: 'VT323', monospace;
    font-size: 20px;
    letter-spacing: 3px;
    color: rgba(255, 255, 255, 0.7);
  }
  .block-preview {
    font-family: 'VT323', monospace;
    font-size: 16px;
    letter-spacing: 2px;
    color: rgba(255, 255, 255, 0.45);
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .preview-value {
    color: var(--bug-yellow);
  }
  .chev {
    font-size: 12px;
    transition: transform 0.18s ease;
  }
  .chev.open {
    transform: rotate(180deg);
  }
  .block-body {
    padding-bottom: 18px;
  }

  .preset-list {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .preset-chip {
    font-family: 'Anton', sans-serif;
    font-size: clamp(15px, 2vw, 19px);
    letter-spacing: 1px;
    text-transform: uppercase;
    padding: 10px 18px;
    background: transparent;
    color: #fff;
    border: 2px solid var(--accent-2);
    cursor: pointer;
    transition:
      transform 0.08s,
      box-shadow 0.08s;
  }
  .preset-chip:hover {
    box-shadow: 4px 4px 0 var(--accent-2);
    transform: translate(-1px, -1px);
  }
  .preset-chip:active {
    transform: translate(2px, 2px);
    box-shadow: none;
  }

  .range-wrap {
    position: relative;
    height: 38px;
  }
  .range-track {
    position: absolute;
    top: 16px;
    left: 0;
    right: 0;
    height: 6px;
    background: rgba(255, 255, 255, 0.15);
  }
  .range-fill {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--accent);
  }
  .range-wrap input[type='range'] {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 38px;
    margin: 0;
    background: none;
    pointer-events: none;
    -webkit-appearance: none;
    appearance: none;
  }
  .range-wrap input[type='range']::-webkit-slider-thumb {
    -webkit-appearance: none;
    pointer-events: auto;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--bug-yellow);
    border: 3px solid #000;
    cursor: pointer;
    margin-top: -1px;
    transition:
      transform 0.1s ease,
      box-shadow 0.1s ease;
  }
  .range-wrap input[type='range']::-webkit-slider-thumb:hover {
    transform: scale(1.15);
    box-shadow: 0 0 0 4px rgba(255, 230, 0, 0.25);
  }
  .range-wrap input[type='range']::-moz-range-thumb {
    pointer-events: auto;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--bug-yellow);
    border: 3px solid #000;
    cursor: pointer;
    transition:
      transform 0.1s ease,
      box-shadow 0.1s ease;
  }
  .range-wrap input[type='range']::-moz-range-thumb:hover {
    transform: scale(1.15);
    box-shadow: 0 0 0 4px rgba(255, 230, 0, 0.25);
  }

  .genre-list {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .continent-group {
    margin-bottom: 16px;
  }
  .continent-group:last-child {
    margin-bottom: 0;
  }
  .continent-label {
    display: block;
    font-family: 'VT323', monospace;
    font-size: 14px;
    letter-spacing: 3px;
    color: rgba(255, 255, 255, 0.4);
    margin-bottom: 8px;
  }
  .bulk-actions {
    display: flex;
    gap: 18px;
    margin-bottom: 14px;
  }
  .bulk-btn {
    font-family: 'VT323', monospace;
    font-size: 15px;
    letter-spacing: 2px;
    text-transform: uppercase;
    background: transparent;
    color: rgba(255, 255, 255, 0.5);
    border: 0;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
    transition: color 0.12s ease;
  }
  .bulk-btn:hover {
    color: var(--accent-2);
  }
  .chip {
    font-family: 'Archivo', sans-serif;
    font-weight: 700;
    font-size: clamp(14px, 2vw, 18px);
    letter-spacing: 1px;
    text-transform: uppercase;
    padding: 12px 22px;
    background: transparent;
    color: rgba(255, 255, 255, 0.7);
    border: 2px solid rgba(255, 255, 255, 0.25);
    cursor: pointer;
    transition:
      transform 0.1s ease,
      box-shadow 0.1s ease,
      border-color 0.12s ease,
      color 0.12s ease,
      background 0.12s ease;
  }
  .chip:hover {
    color: #fff;
    border-color: var(--accent-2);
    box-shadow: 4px 4px 0 var(--accent-2);
    transform: translate(-2px, -2px);
  }
  .chip:active {
    transform: translate(2px, 2px);
    box-shadow: none;
  }
  .chip.on {
    background: var(--accent);
    color: #fff;
    border-color: var(--accent);
    box-shadow: 4px 4px 0 var(--accent-2);
  }
  .chip.on:hover {
    box-shadow: 6px 6px 0 var(--accent-2);
    transform: translate(-2px, -2px);
  }

  /* All shared neo-brutalist button styling lives in src/app.css under
     .btn-brutal — only sheet-level spacing stays here. */
  .apply {
    margin-top: 6px;
  }
  .foot {
    font-family: 'VT323', monospace;
    font-size: 17px;
    letter-spacing: 2px;
    color: rgba(255, 255, 255, 0.5);
    text-align: center;
    margin: 14px 0 0;
  }
</style>
