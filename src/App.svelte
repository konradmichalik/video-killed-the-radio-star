<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import { get } from 'svelte/store';
  import {
    videos,
    playlist,
    index,
    started,
    guideOpen,
    queueOpen,
    searchOpen,
    settingsOpen,
    controlsOpen,
    switching,
    crtOn,
    loadError,
    revealNowPlaying,
    currentVideo,
    hintsOn,
    devMode,
    videoReviews,
    skipReviewedOk,
    skipReviewed,
    toggleFavorite,
    gameMode,
    room,
    finalPlayers,
    autoStartRound,
    autoAdvanceReveal,
  } from './lib/stores.js';
  import { loadVideos, shuffle, filterVideos } from './lib/data.js';
  import {
    loadYouTubeAPI,
    createPlayer,
    next,
    prev,
    toggle,
    toggleMute,
    armInitWatchdog,
    debugPlayerState,
  } from './lib/player.js';
  import { enableWakeLock } from './lib/wakelock.js';
  import { requestAppFullscreen } from './lib/fullscreen.js';
  import { loadFilters } from './lib/channel.js';
  import { isValidRoomId } from './lib/multiplayer/room.js';
  import { startPhone, stopPhone, retryWhenAwake } from './lib/multiplayer/client.js';
  import { rebindRound, armAutoStart, armAutoContinue, leaveGame } from './lib/multiplayer/host.js';

  import StartScreen from './components/StartScreen.svelte';
  import CrtOverlay from './components/CrtOverlay.svelte';
  import ChannelStatic from './components/ChannelStatic.svelte';
  import LowerThird from './components/LowerThird.svelte';
  import GuessGame from './components/GuessGame.svelte';
  import AdIndicator from './components/AdIndicator.svelte';
  import StationLogo from './components/StationLogo.svelte';
  import ProgressBar from './components/ProgressBar.svelte';
  import UpNext from './components/UpNext.svelte';
  import CenterFeedback from './components/CenterFeedback.svelte';
  import TitleMask from './components/TitleMask.svelte';
  import DevReview from './components/DevReview.svelte';
  import FirstRunHint from './components/FirstRunHint.svelte';
  import RotateHint from './components/RotateHint.svelte';
  import InstallHint from './components/InstallHint.svelte';
  import TouchOverlay from './components/TouchOverlay.svelte';
  import Guide from './components/Guide.svelte';
  import Queue from './components/Queue.svelte';
  import Search from './components/Search.svelte';
  import Settings from './components/Settings.svelte';
  import Controls from './components/Controls.svelte';
  import UnmuteHint from './components/UnmuteHint.svelte';
  import ErrorScreen from './components/ErrorScreen.svelte';
  import LazyGameSheet from './components/game/LazyGameSheet.svelte';
  import PhoneShell from './components/game/PhoneShell.svelte';
  import RevealOverlay from './components/game/RevealOverlay.svelte';

  const params = new URLSearchParams(globalThis.location?.search || '');
  const joinParam = params.get('join');
  const isPhoneMode = !!joinParam && isValidRoomId(joinParam);

  if (isPhoneMode) {
    // Not in onMount: the phone UI reads the stored player name on first render.
    startPhone(joinParam);
    onDestroy(stopPhone);
  }

  // Resolves to whether there is something to play. powerOn() waits for it: the
  // TV can be switched on before a slow connection has delivered the catalogue.
  let catalogueReady;
  async function loadCatalogue() {
    try {
      const all = await loadVideos();
      if (!Array.isArray(all) || all.length === 0) throw new Error('empty');
      videos.set(all);
      // restore the last channel (saved filters) if it still yields videos
      const saved = loadFilters();
      let queue = all;
      if (saved && Array.isArray(saved.genres)) {
        const f = filterVideos(all, {
          yearMin: saved.yearMin ?? -Infinity,
          yearMax: saved.yearMax ?? Infinity,
          genres: new Set(saved.genres),
          countries:
            Array.isArray(saved.countries) && saved.countries.length
              ? new Set(saved.countries)
              : null,
        });
        if (f.length) queue = f;
      }
      playlist.set(shuffle(queue));
      index.set(0);
      return true;
    } catch {
      loadError.set('Could not load the channel data (videos.json).');
      return false;
    }
  }

  onMount(() => {
    if (isPhoneMode) {
      enableWakeLock();
      return;
    }
    catalogueReady = loadCatalogue();

    // Dev review console helpers — call from the browser DevTools.
    window.vktrsReviews = () => ({ ...get(videoReviews) });
    window.vktrsReviewsCount = () => {
      const r = get(videoReviews);
      const ids = Object.keys(r);
      const byStatus = {};
      let spoilerTitle = 0,
        spoilerYear = 0,
        withReplacement = 0;
      for (const v of Object.values(r)) {
        if (v.status) byStatus[v.status] = (byStatus[v.status] || 0) + 1;
        if (v.spoilerTitle) spoilerTitle++;
        if (v.spoilerYear) spoilerYear++;
        if (v.replacementId) withReplacement++;
      }
      return { reviewed: ids.length, spoilerTitle, spoilerYear, withReplacement, byStatus };
    };
    window.vktrsReviewsMarkdown = () => {
      const reviews = get(videoReviews);
      const byId = new Map(get(videos).map((v) => [v.video_id, v]));
      const rows = Object.entries(reviews).sort(([a], [b]) => {
        const av = byId.get(a) ?? {},
          bv = byId.get(b) ?? {};
        return (av.year ?? 0) - (bv.year ?? 0);
      });
      const lines = [`# VKTRS dev review — ${rows.length} track(s) reviewed`, ''];
      for (const [id, r] of rows) {
        const v = byId.get(id) ?? { artist: '?', title: '?', year: '?' };
        lines.push(`- **${v.artist} — ${v.title}** *(${v.year})* — \`${id}\``);
        const spoiler = [r.spoilerTitle && 'Titel/Artist', r.spoilerYear && 'Jahr']
          .filter(Boolean)
          .join(', ');
        if (spoiler) lines.push(`  - Spoiler: ${spoiler}`);
        if (r.status) lines.push(`  - Status: \`${r.status}\``);
        if (r.replacementId) lines.push(`  - Replacement: \`${r.replacementId}\``);
        if (r.notes) lines.push(`  - Notes: ${r.notes}`);
        if (r.reviewedAt) lines.push(`  - reviewed: ${r.reviewedAt}`);
      }
      const md = lines.join('\n');
      console.log(md);
      return md;
    };
    window.vktrsReviewsClear = () => {
      if (confirm('Wipe all video reviews?')) videoReviews.set({});
    };
    window.vktrsPlayerState = () => debugPlayerState();
  });

  // Not async: keep fullscreen + wake-lock requests inside the click gesture.
  function powerOn() {
    requestAppFullscreen(); // best-effort, must run in the gesture
    enableWakeLock(); // keep the screen on during playback
    started.set(true);
    switching.set(true); // "tuning in" static covers the warm-up until the first frame
    armInitWatchdog(); // show the test card if the player never starts
    tick().then(async () => {
      try {
        const [hasVideos] = await Promise.all([catalogueReady, loadYouTubeAPI()]);
        if (hasVideos) createPlayer('player');
      } catch {
        loadError.set('Could not load the YouTube player (network or content blocker?).');
      }
    });
  }

  // Dev-mode auto-skip filters. Two independent toggles drive playback skips:
  //   - skipReviewedOk: skip tracks reviewed as 'OK' (issue tags still play)
  //   - skipReviewed:   skip ANY reviewed track (unreviewed only)
  // Both can be on at once — the combined effect equals "unreviewed only".
  // Active only while dev mode is on so normal playback is never silently filtered.
  let lastAutoSkipId = null;
  $: maybeAutoSkip(
    $currentVideo,
    $videoReviews,
    $skipReviewedOk,
    $skipReviewed,
    $devMode,
    $started,
  );
  function maybeAutoSkip(video, reviews, skipOkOn, skipReviewedOn, devOn, started) {
    if (!started || !devOn || !video) return;
    if (!skipOkOn && !skipReviewedOn) return;
    const id = video.video_id;
    if (id === lastAutoSkipId) return; // don't skip the same id twice
    const status = reviews[id]?.status;
    const shouldSkip = (skipOkOn && status === 'OK') || (skipReviewedOn && !!status);
    if (shouldSkip) {
      lastAutoSkipId = id;
      setTimeout(() => next(), 250);
    }
  }

  // ----- Game Mode (TV side) — logic in lib/multiplayer/host.js ----------
  let gameSheetOpen = false;
  $: rebindRound($currentVideo);
  $: armAutoStart($autoStartRound, $gameMode, $room.session?.phase);
  $: armAutoContinue($autoAdvanceReveal, $gameMode, $room.session?.phase);
  // Close the sheet so the celebration sits unobstructed on the TV.
  $: if ($finalPlayers) gameSheetOpen = false;

  // Keyboard / remote control (desktop). Ignored while typing in form controls.
  function onKey(e) {
    if (isPhoneMode) return;
    // Escape always closes an open panel, even when a control inside is focused
    if (e.key === 'Escape') {
      if ($controlsOpen) {
        e.preventDefault();
        controlsOpen.set(false);
        return;
      }
      if ($settingsOpen) {
        e.preventDefault();
        settingsOpen.set(false);
        return;
      }
      if ($guideOpen) {
        e.preventDefault();
        guideOpen.set(false);
        return;
      }
      if ($queueOpen) {
        e.preventDefault();
        queueOpen.set(false);
        return;
      }
      if ($searchOpen) {
        e.preventDefault();
        searchOpen.set(false);
        return;
      }
    }
    const t = e.target;
    if (t instanceof HTMLElement && t.matches('input, textarea, button, [role="switch"]')) return;
    if ($loadError) return;

    if (!$started) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        powerOn();
      }
      return;
    }
    // while a panel is open, don't let transport keys through
    if ($guideOpen || $queueOpen || $searchOpen || $settingsOpen || $controlsOpen) return;
    switch (e.key) {
      case ' ':
        e.preventDefault();
        toggle();
        break;
      case 'ArrowRight':
        e.preventDefault();
        next();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        prev();
        break;
      case 'ArrowUp':
        e.preventDefault();
        guideOpen.set(true);
        break;
      case 'ArrowDown':
        e.preventDefault();
        revealNowPlaying();
        break;
      case 'q':
      case 'Q':
        queueOpen.set(true);
        break;
      case '/':
        e.preventDefault();
        searchOpen.set(true);
        break;
      case 'i':
      case 'I':
        revealNowPlaying();
        break;
      case 'm':
      case 'M':
        toggleMute();
        break;
      case 'f':
      case 'F':
        requestAppFullscreen();
        break;
      case 'd':
      case 'D':
        e.preventDefault();
        devMode.update((v) => !v);
        break;
      case 's':
      case 'S':
        e.preventDefault();
        toggleFavorite($currentVideo?.video_id);
        break;
    }
  }
</script>

<svelte:window on:keydown={onKey} on:online={retryWhenAwake} />
<svelte:document on:visibilitychange={retryWhenAwake} />

{#if isPhoneMode}
  <PhoneShell />
{:else}
  <main
    id="tv"
    class:dimmed={$guideOpen || $queueOpen || $searchOpen || $settingsOpen || $controlsOpen}
    inert={$guideOpen ||
      $queueOpen ||
      $searchOpen ||
      $settingsOpen ||
      $controlsOpen ||
      !!$loadError ||
      undefined}
    aria-label="Music video channel"
  >
    <div id="player"></div>

    {#if $crtOn && $started}
      <CrtOverlay />
    {/if}

    {#if $started}
      {#if $gameMode !== 'connected' || ($room.session?.phase !== 'guessing' && $room.session?.phase !== 'revealed')}
        <LowerThird />
      {/if}
      {#if $gameMode === 'connected' && $room.session?.phase === 'revealed'}
        <RevealOverlay />
      {/if}
      <AdIndicator />
      <StationLogo />
      <ProgressBar />
      <UpNext />
      {#if $gameMode === 'solo'}
        <GuessGame on:open={() => (gameSheetOpen = true)} />
      {/if}
      <TitleMask />
      <CenterFeedback />
      <DevReview />
      <TouchOverlay />
      <ChannelStatic />
      <UnmuteHint />
      <FirstRunHint />
      <RotateHint />
    {/if}
  </main>

  <div class="sr-only" aria-live="polite" aria-atomic="true">
    {#if $started && $hintsOn && $currentVideo}
      Now playing: {$currentVideo.artist} – {$currentVideo.title}, {$currentVideo.year}
    {/if}
  </div>

  <Guide on:openGame={() => (gameSheetOpen = true)} />
  <Queue />
  <Search />
  <Settings />
  <Controls />

  {#if $gameMode === 'connected' && !gameSheetOpen && !$finalPlayers}
    {#await import('./components/game/FloatingControls.svelte') then m}
      <svelte:component this={m.default} on:open={() => (gameSheetOpen = true)} />
    {/await}
  {/if}

  {#if $finalPlayers}
    {#await import('./components/game/EndGameCelebration.svelte') then m}
      <svelte:component this={m.default} players={$finalPlayers} on:dismiss={leaveGame} />
    {/await}
  {/if}

  {#if gameSheetOpen || $gameMode !== null}
    <LazyGameSheet open={gameSheetOpen} on:close={() => (gameSheetOpen = false)} />
  {/if}

  {#if !$started && !$loadError}
    <StartScreen on:power={powerOn} />
    <InstallHint />
  {/if}

  <ErrorScreen />
{/if}

<style>
  #tv {
    position: fixed;
    inset: 0;
    background: #000;
    overflow: hidden;
    transition: filter var(--dur-panel) ease;
  }
  #tv.dimmed {
    filter: brightness(0.4);
  }
</style>
