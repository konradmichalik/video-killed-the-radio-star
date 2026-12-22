<!-- src/components/game/RevealOverlay.svelte -->
<!--
  Full-screen TV overlay shown during the Connected game's "revealed" phase.
  Surfaces the actual year, song info, and every player's guess with distance.
  Mounts above channel content and FloatingControls, below sheets so the host
  can still open the Guide.
-->
<script>
  import { room, exactMatchBonus } from '../../lib/stores.js';
  import { closestYearWinners } from '../../lib/multiplayer/scoring.js';
  import { nextRound } from '../../lib/multiplayer/host.js';

  // Local-only dismissal so the host can keep listening to the current track
  // without ending the round. Resets automatically because the overlay
  // unmounts when the phase leaves 'revealed' (App.svelte gates the mount).
  let dismissed = $state(false);

  // The round's own track: the channel may already be playing the next one.
  let video = $derived($room.session?.currentVideo);
  let actualYear = $derived(video?.year ?? null);
  let submissions = $derived($room.submissions || {});
  let winners = $derived(
    actualYear != null ? new Set(closestYearWinners(submissions, actualYear)) : new Set(),
  );
  let playerName = $derived((id) => $room.players.find((p) => p.id === id)?.name || 'Player');

  let allRows = $derived(
    Object.entries(submissions)
      .map(([id, sub]) => ({
        id,
        name: playerName(id),
        guess: sub.year,
        distance: actualYear != null ? Math.abs(sub.year - actualYear) : null,
        winner: winners.has(id),
      }))
      .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity)),
  );

  // Cap the on-screen list at the top three closest guesses so the overlay
  // still fits a TV when the room is crowded. Scores still update for every
  // player — only the per-round preview is truncated, and we surface "+N
  // more" so the host can see how many didn't make the cut.
  const PODIUM_SIZE = 3;
  let rows = $derived(allRows.slice(0, PODIUM_SIZE));
  let hiddenCount = $derived(Math.max(0, allRows.length - rows.length));

  // Surface "+2" on the winner badge when the host has the exact-match bonus
  // toggled on and the winner(s) hit the actual year on the nose. Computed
  // from `allRows` rather than the truncated `rows` so a hidden exact-match
  // winner (e.g. five-way tie at distance 0) still flips the bonus styling
  // for the visible winners. Mirrors the points calculation in reveal()
  // (multiplayer/host.js) — both must agree because the scoreboard update has
  // already happened by the time the overlay mounts.
  let bonusAwarded = $derived(
    $exactMatchBonus && winners.size > 0 && allRows.some((r) => r.winner && r.distance === 0),
  );
</script>

{#if !dismissed}
  <div class="reveal-overlay" role="dialog" aria-modal="false" aria-label="Reveal">
    <div class="content">
      <div class="year-block">
        <span class="year-label">ACTUAL YEAR</span>
        <div class="year-value">{actualYear ?? '????'}</div>
      </div>

      {#if video}
        <div class="song">
          <span class="song-title">{video.title}</span>
          <span class="song-artist">{video.artist}</span>
        </div>
      {/if}

      {#if rows.length > 0}
        <ul class="guesses">
          {#each rows as r (r.id)}
            <li
              class={[
                r.winner && 'winner',
                r.winner && r.distance === 0 && bonusAwarded && 'exact',
              ]}
            >
              <span class="g-name">{r.name}</span>
              <span class="g-guess">{r.guess}</span>
              <span class="g-dist">{r.distance === 0 ? 'EXACT' : `±${r.distance ?? '?'}`}</span>
              {#if r.winner}
                <span class={['g-badge', r.distance === 0 && bonusAwarded && 'bonus']}>
                  {r.distance === 0 && bonusAwarded ? '★ +2' : 'WINNER'}
                </span>
              {/if}
            </li>
          {/each}
        </ul>
        {#if hiddenCount > 0}
          <p class="more">+{hiddenCount} more {hiddenCount === 1 ? 'guess' : 'guesses'}</p>
        {/if}
      {:else}
        <p class="no-subs">No submissions this round.</p>
      {/if}

      <div class="actions" role="group" aria-label="Reveal actions">
        <button class="game-bar__ghost" type="button" onclick={() => (dismissed = true)}>
          Keep listening
        </button>
        <button class="game-bar__cta" type="button" onclick={nextRound}> Next round </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .reveal-overlay {
    position: fixed;
    inset: 0;
    z-index: 46;
    background: radial-gradient(circle at 50% 35%, rgba(20, 0, 30, 0.92), #050505 75%);
    display: grid;
    place-items: center;
    padding: 24px;
    overflow: auto;
    animation: fade-in 220ms ease-out;
  }
  .content {
    width: min(960px, 100%);
    display: grid;
    gap: 24px;
    text-align: center;
  }
  .year-block {
    display: grid;
    gap: 8px;
  }
  .year-label {
    font-family: 'VT323', monospace;
    font-size: clamp(18px, 2.5vw, 26px);
    letter-spacing: 8px;
    color: rgba(255, 255, 255, 0.55);
    text-transform: uppercase;
  }
  .year-value {
    font-family: 'Anton', sans-serif;
    font-size: clamp(96px, 16vw, 220px);
    letter-spacing: 6px;
    color: var(--bug-yellow);
    line-height: 0.9;
    text-shadow: 6px 6px 0 #050505;
    animation:
      ry-glitch-in 0.85s steps(1, end),
      ry-glitch-idle 5.5s steps(1, end) 1.8s infinite;
  }
  /* Entrance: stepped RGB-split text-shadow + position jitter + clip-path
     tears for ~85 % of the duration, settles to the brutalist 6 px black
     offset for the last frame. */
  @keyframes ry-glitch-in {
    0% {
      opacity: 0;
      transform: translate(0, 0) scale(0.92);
      text-shadow:
        6px 6px 0 #050505,
        8px 0 0 var(--accent),
        -8px 0 0 var(--accent-2);
    }
    10% {
      opacity: 1;
      transform: translate(-4px, 2px) scale(1.04);
      text-shadow:
        6px 6px 0 #050505,
        6px 0 0 var(--accent),
        -6px 0 0 var(--accent-2);
      clip-path: inset(0 0 32% 0);
    }
    22% {
      transform: translate(3px, -2px) scale(1);
      text-shadow:
        6px 6px 0 #050505,
        -5px 0 0 var(--accent),
        5px 0 0 var(--accent-2);
      clip-path: inset(0 0 0 0);
    }
    34% {
      transform: translate(0, 1px);
      text-shadow:
        6px 6px 0 #050505,
        3px 0 0 var(--bug-yellow),
        -3px 0 0 var(--accent-2);
      clip-path: inset(38% 0 0 0);
    }
    48% {
      transform: translate(-2px, 0);
      text-shadow:
        6px 6px 0 #050505,
        2px 0 0 var(--accent),
        -2px 0 0 var(--accent-2);
      clip-path: inset(0 0 0 0);
    }
    62% {
      transform: translate(1px, 1px);
      text-shadow:
        6px 6px 0 #050505,
        -2px 0 0 var(--accent),
        2px 0 0 var(--accent-2);
    }
    78% {
      transform: translate(0, 0);
      text-shadow: 6px 6px 0 #050505;
    }
    100% {
      transform: translate(0, 0);
      text-shadow: 6px 6px 0 #050505;
    }
  }
  /* Periodic short burst while the reveal stays on screen. */
  @keyframes ry-glitch-idle {
    0%,
    88%,
    100% {
      transform: translate(0, 0);
      text-shadow: 6px 6px 0 #050505;
    }
    90% {
      transform: translate(-2px, 0);
      text-shadow:
        6px 6px 0 #050505,
        3px 0 0 var(--accent),
        -3px 0 0 var(--accent-2);
    }
    93% {
      transform: translate(2px, 1px);
      text-shadow:
        6px 6px 0 #050505,
        -3px 0 0 var(--accent),
        3px 0 0 var(--accent-2);
    }
    96% {
      transform: translate(0, 0);
      text-shadow:
        6px 6px 0 #050505,
        1px 0 0 var(--accent),
        -1px 0 0 var(--accent-2);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .year-value {
      animation: none;
    }
  }
  .song {
    display: grid;
    gap: 4px;
    font-family: 'Anton', sans-serif;
    color: #fff;
    text-transform: uppercase;
  }
  .song-title {
    font-size: clamp(24px, 3.4vw, 38px);
    letter-spacing: 4px;
  }
  .song-artist {
    font-family: 'VT323', monospace;
    font-size: clamp(18px, 2.4vw, 24px);
    letter-spacing: 3px;
    color: var(--accent-2);
  }
  .guesses {
    list-style: none;
    padding: 0;
    margin: 8px 0 0;
    display: grid;
    gap: 8px;
    text-align: left;
  }
  .guesses li {
    display: grid;
    grid-template-columns: 1fr auto auto auto;
    align-items: center;
    gap: 14px;
    padding: 10px 14px;
    background: rgba(255, 255, 255, 0.06);
    border: 2px solid rgba(255, 255, 255, 0.18);
    font-family: 'VT323', monospace;
    font-size: clamp(16px, 2vw, 20px);
    letter-spacing: 1px;
    color: #fff;
  }
  .g-name {
    text-transform: uppercase;
  }
  .g-guess {
    font-family: 'Anton', sans-serif;
    letter-spacing: 2px;
    color: var(--bug-yellow);
  }
  .g-dist {
    font-family: 'Anton', sans-serif;
    letter-spacing: 2px;
    color: rgba(255, 255, 255, 0.7);
  }
  .g-badge {
    font-family: 'Anton', sans-serif;
    font-size: 14px;
    letter-spacing: 3px;
    color: #050505;
    background: var(--bug-yellow);
    border: 2px solid #050505;
    padding: 2px 8px;
  }
  .g-badge.bonus {
    background: var(--accent);
    color: #fff;
    border-color: #050505;
    box-shadow: 2px 2px 0 #050505;
  }
  /* The round's points winner is always highlighted in the design red
     (--accent). Exact hits keep a stronger, faster pulse to stay distinct
     within the same red palette. */
  .winner {
    border-color: var(--accent);
    box-shadow: 4px 4px 0 var(--accent);
    animation: winner-pulse 1.4s ease-in-out infinite;
  }
  .winner.exact {
    animation: exact-pulse 1.2s ease-in-out infinite;
  }
  .no-subs {
    margin: 0;
    font-family: 'VT323', monospace;
    font-size: 20px;
    letter-spacing: 2px;
    color: rgba(255, 255, 255, 0.6);
  }
  .more {
    margin: 4px 0 0;
    font-family: 'VT323', monospace;
    font-size: 18px;
    letter-spacing: 2px;
    text-align: left;
    color: rgba(255, 255, 255, 0.55);
  }
  .actions {
    display: flex;
    gap: 12px;
    justify-content: center;
    flex-wrap: wrap;
    margin-top: 8px;
  }
  @keyframes fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @keyframes winner-pulse {
    0%,
    100% {
      box-shadow: 4px 4px 0 var(--accent);
    }
    50% {
      box-shadow: 8px 8px 0 var(--accent);
    }
  }
  @keyframes exact-pulse {
    0%,
    100% {
      box-shadow: 4px 4px 0 var(--accent);
    }
    50% {
      box-shadow: 9px 9px 0 var(--accent);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .reveal-overlay {
      animation: none;
    }
    .winner,
    .winner.exact {
      animation: none;
    }
  }
</style>
