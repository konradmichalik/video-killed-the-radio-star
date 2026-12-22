// TV side of the game modes: owns the room, drives rounds and talks to the
// phones. State lives in the stores; components call the exported actions
// directly. The phone side is client.js.
//
// App.svelte calls rebindRound / armAutoStart / armAutoContinue from reactive
// statements rather than store subscriptions here: those run after a batch of
// store updates has settled (playlist + index change in two steps).
import { get } from 'svelte/store';
import {
  videos,
  playlist,
  currentVideo,
  gameMode,
  room,
  hostedRoom,
  finalPlayers,
  brokerReachable,
  autoStartRound,
  autoCountdown,
  exactMatchBonus,
  resetGuessStats,
} from '../stores.js';
import { next, currentPlayerVideoId, nudgePlay } from '../player.js';
import { yearRange } from '../data.js';
import {
  AUTO_ADVANCE_REVEAL_MS,
  AUTO_ADVANCE_POLL_MS,
  AUTO_ADVANCE_TRACK_TIMEOUT_MS,
} from '../constants.js';
import {
  startSession,
  startRound as reduceStartRound,
  reveal as reduceReveal,
  nextRound as reduceNextRound,
  submitGuess as reduceSubmit,
  setController as reduceController,
  EMPTY_ROOM,
  endSession,
  addPlayer,
  markPlayerDisconnected,
} from './state.js';
import { cleanName, isValidGuess, rejectReason } from './admission.js';
import { hostRoom, checkBrokerReachable } from './peer.js';
import { encode, parseMessage } from './protocol.js';
import { generateRoomId, hostPeerId, phonePeerId, playerIdOf } from './room.js';
import { closestYearWinners } from './scoring.js';

// Connected-mode host handle (PeerJS room). null when not hosting.
let host = null;

// Removed players stay out for as long as this room is open.
const kickedIds = new Set();

// Links that are open but whose phone hasn't said 'join' yet. The snapshot is
// the reply to that message: sent right when the channel opens, Chromium
// occasionally drops it and the phone would never learn about the game.
const awaitingWelcome = new Set();

async function startConnectedRoom() {
  const code = generateRoomId();
  const joinUrl = `${globalThis.location.origin}${import.meta.env.BASE_URL}?join=${code}`;
  hostedRoom.set({ code, joinUrl, error: false, brokerStatus: 'connecting' });
  try {
    host = await hostRoom(hostPeerId(code), {
      onBrokerStatus: (brokerStatus) => hostedRoom.update((s) => s && { ...s, brokerStatus }),
      onJoin: (peerId) => awaitingWelcome.add(peerId),
      onLeave: (peerId) => {
        room.update((s) => markPlayerDisconnected(s, playerIdOf(peerId)));
      },
      onMessage: (peerId, raw) => onPeerMessage(peerId, raw),
    });
  } catch (err) {
    console.error('Failed to open room', err);
    hostedRoom.update((s) => s && { ...s, error: true });
  }
}

function sendWelcome(peerId) {
  const r = get(room);
  host?.sendTo(
    peerId,
    encode('welcome', {
      // No track here: it would hand the answer to anyone joining mid-round.
      sessionState: r.session && { round: r.session.round, phase: r.session.phase },
      scoreboard: scoreboardOf(r),
      yearRange: yearRange(get(videos)),
    }),
  );
}

function onPeerMessage(peerId, raw) {
  const msg = parseMessage(raw);
  if (!msg) return;
  const playerId = playerIdOf(peerId);
  if (msg.type === 'join') {
    const reason = rejectReason(get(room).players, playerId, kickedIds);
    if (reason) {
      turnAway(playerId, reason);
      return;
    }
    room.update((s) => addPlayer(s, { id: playerId, name: cleanName(msg.payload.name) }));
    if (awaitingWelcome.delete(peerId)) sendWelcome(peerId); // not on a rename
    broadcastScore();
    // A controller that dropped and rejoined keeps its role — re-tell the phone.
    if (get(room).players.find((p) => p.id === playerId)?.isController) {
      host?.sendTo(peerId, encode('control', { granted: true }));
    }
  } else if (msg.type === 'guess') {
    const r = get(room);
    const known = r.players.some((p) => p.id === playerId);
    if (known && isValidGuess(msg.payload.year, yearRange(get(videos)))) {
      room.update((s) => reduceSubmit(s, playerId, msg.payload.year));
    }
  } else if (msg.type === 'command') {
    const r = get(room);
    const isCtrl = r.players.find((p) => p.id === playerId)?.isController;
    if (!isCtrl) return; // only the delegated controller may drive the game
    const action = msg.payload.action;
    if (action === 'reveal') reveal();
    else if (action === 'round') {
      if (r.session?.phase === 'idle') startRound();
      else if (r.session?.phase === 'revealed') nextRound();
    } else if (action === 'skip') next();
    else if (action === 'end') endGame();
    else if (action === 'cancelCountdown') cancelAutoContinue();
  }
}

export function reveal() {
  const r = get(room);
  // A late or repeated command must not award the points twice.
  if (r.session?.phase !== 'guessing') return;
  // The round's own track, not whatever is on air by now.
  const cv = r.session.currentVideo;
  const actual = cv?.year;
  const winners = closestYearWinners(r.submissions, actual);
  // Exact-match bonus: when the toggle is on AND every winner guessed the
  // exact year (distance 0), award 2 points instead of 1. Non-exact closest
  // guesses keep the standard 1 point. `winners` from closestYearWinners
  // all share the same distance, so checking one is enough — an empty
  // array yields `undefined === actual` which is false for any real year.
  const exact =
    get(exactMatchBonus) && actual != null && r.submissions[winners[0]]?.year === actual;
  const points = exact ? 2 : 1;
  room.update((s) => reduceReveal(s, winners, points));
  host?.broadcast(
    encode('reveal', {
      year: actual,
      title: cv?.title,
      artist: cv?.artist,
      winners,
      submissions: r.submissions,
      points,
    }),
  );
  broadcastScore();
}

const scoreboardOf = (r) =>
  r.players.map(({ id, name, score, isController }) => ({ id, name, score, isController }));

function broadcastScore() {
  host?.broadcast(encode('score', { scoreboard: scoreboardOf(get(room)) }));
}

function broadcastRound(phase) {
  const r = get(room);
  host?.broadcast(encode('round', { round: r.session.round, phase }));
}

function closeConnectedRoom() {
  // Without this the phones would try to reconnect.
  host?.broadcast(encode('kick', { reason: 'closed' }));
  host?.close();
  host = null;
  kickedIds.clear();
  awaitingWelcome.clear();
}

/** Enter a game mode: 'solo' | 'connected'. */
export async function startMode(mode) {
  // Connected mode needs the PeerJS broker. If a prior probe (ModeSelector)
  // already came back false, refuse to enter the mode at all so we don't
  // leave gameMode set with no working room. Re-probe when unknown to
  // catch cases where ModeSelector was skipped or the result expired.
  if (mode === 'connected') {
    let ok = get(brokerReachable);
    if (ok === null) {
      ok = await checkBrokerReachable();
      brokerReachable.set(ok);
    }
    if (!ok) return;
  }
  gameMode.set(mode);
  room.update((s) => startSession(s));
  if (mode === 'connected') startConnectedRoom();
  // Solo HUD starts fresh each session — previous streak/best shouldn't bleed in.
  if (mode === 'solo') resetGuessStats();
}

// What the player reports, because `currentVideo` lags behind a fresh skip
// until the next clip reaches PLAYING.
function trackOnAir() {
  const id = currentPlayerVideoId();
  return get(playlist).find((t) => t.video_id === id) ?? get(currentVideo);
}

export function startRound() {
  beginRound(trackOnAir());
}

// Skipping while players are guessing restarts the round on the new track:
// the guesses were for a song that is no longer playing.
export function rebindRound(video) {
  const session = get(room).session;
  if (get(gameMode) !== 'connected' || session?.phase !== 'guessing') return;
  if (video && video.video_id !== session.currentVideo?.video_id) beginRound(video);
}

export function nextRound() {
  room.update((s) => reduceNextRound(s));
  broadcastRound('idle');
  // Advance to the next track so each round plays something new.
  next();
}

// ----- Auto-mode (two independent machines) ----------------------------
// AUTO-START: while a round is idle, poll until a fresh, playable track is
// actually playing (matched from what the PLAYER reports back to the
// playlist, which excludes ads for free), then start the round straight to
// 'guessing'. Covers session start, post-next-round and post-skip. The
// last-started id guard prevents re-starting the same track if the phase
// bounces to idle without a track change.
let autoStartWatch = null;
let autoStartWaited = 0;
let lastAutoStartedTrackId = null;
const hasConnectedPlayer = () => get(room).players.some((p) => p.connected);
function clearAutoStart() {
  if (autoStartWatch) clearInterval(autoStartWatch);
  autoStartWatch = null;
  autoStartWaited = 0;
}
function autoStartActive() {
  return (
    get(autoStartRound) && get(gameMode) === 'connected' && get(room).session?.phase === 'idle'
  );
}
function beginRound(track) {
  if (!track?.video_id) return;
  lastAutoStartedTrackId = track.video_id;
  room.update((s) => reduceStartRound(s, track));
  broadcastRound('guessing');
}
export function armAutoStart(enabled, mode, phase) {
  if (!(enabled && mode === 'connected' && phase === 'idle')) {
    clearAutoStart();
    return;
  }
  if (autoStartWatch) return; // already armed
  autoStartWaited = 0;
  autoStartWatch = setInterval(() => {
    if (!autoStartActive()) {
      clearAutoStart();
      return;
    }
    if (!hasConnectedPlayer()) return; // same rule as the Start button
    autoStartWaited += AUTO_ADVANCE_POLL_MS;
    nudgePlay();
    const playedId = currentPlayerVideoId();
    const fresh =
      playedId && playedId !== lastAutoStartedTrackId
        ? get(playlist).find((t) => t.video_id === playedId)
        : null;
    const timedOut = autoStartWaited >= AUTO_ADVANCE_TRACK_TIMEOUT_MS;
    if (fresh) {
      clearAutoStart();
      beginRound(fresh);
    } else if (timedOut) {
      clearAutoStart();
      beginRound(get(currentVideo));
    }
  }, AUTO_ADVANCE_POLL_MS);
}

// AUTO-CONTINUE: once the reveal has been on screen, run a visible,
// cancellable countdown, then perform "Next round" (advance the track ->
// idle). If AUTO-START is on it then starts the round; otherwise it waits
// for a manual / delegated Start. The countdown end time is mirrored to the
// delegated controller phone via the 'autocountdown' message.
let autoContinueTimer = null;
function clearAutoContinue() {
  if (autoContinueTimer) clearTimeout(autoContinueTimer);
  autoContinueTimer = null;
  autoCountdown.set(null);
}
export function cancelAutoContinue() {
  clearAutoContinue();
  host?.broadcast(encode('autocountdown', { active: false }));
}
export function armAutoContinue(enabled, mode, phase) {
  if (!(enabled && mode === 'connected' && phase === 'revealed')) {
    clearAutoContinue();
    return;
  }
  if (autoContinueTimer) return; // already armed for this reveal
  const endsAt = Date.now() + AUTO_ADVANCE_REVEAL_MS;
  autoCountdown.set({ endsAt });
  host?.broadcast(encode('autocountdown', { active: true, endsAt }));
  autoContinueTimer = setTimeout(() => {
    autoContinueTimer = null;
    autoCountdown.set(null);
    host?.broadcast(encode('autocountdown', { active: false }));
    if (get(room).session?.phase !== 'revealed') return;
    nextRound();
  }, AUTO_ADVANCE_REVEAL_MS);
}

// Ending a Connected game keeps the room open: the TV shows the final standings
// (`finalPlayers` in stores.js) and the host picks playAgain() or leaveGame().
// Solo has no scoreboard worth celebrating and leaves right away.
export function endGame() {
  if (get(gameMode) !== 'connected') {
    leaveGame();
    return;
  }
  if (!get(room).session) return; // already over
  finalPlayers.set(get(room).players.map(({ id, name, score }) => ({ id, name, score })));
  room.update((s) => endSession(s));
  host?.broadcast(encode('end'));
}

/** Another game in the same room: everyone stays connected, scores restart. */
export function playAgain() {
  finalPlayers.set(null);
  room.update((s) => startSession(s));
  broadcastScore();
  broadcastRound('idle');
  next();
}

/** Leave the mode: closes the room. */
export function leaveGame() {
  if (get(gameMode) === 'connected') {
    closeConnectedRoom();
  }
  // The next room starts empty: its code is new, so nobody carries over.
  room.set(EMPTY_ROOM);
  gameMode.set(null);
  hostedRoom.set(null);
  finalPlayers.set(null);
  lastAutoStartedTrackId = null;
}

export function changeScore(playerId, delta) {
  room.update((s) => ({
    ...s,
    players: s.players.map((p) =>
      p.id === playerId ? { ...p, score: Math.max(0, (p.score || 0) + delta) } : p,
    ),
  }));
  broadcastScore();
}

function turnAway(playerId, reason) {
  const peerId = phonePeerId(playerId);
  // Tell the phone why BEFORE closing the connection.
  host?.sendTo(peerId, encode('kick', { reason }));
  host?.kick(peerId);
}

export function kickPlayer(playerId) {
  kickedIds.add(playerId);
  turnAway(playerId, 'removed');
  room.update((s) => ({
    ...s,
    players: s.players.filter((p) => p.id !== playerId),
    submissions: Object.fromEntries(
      Object.entries(s.submissions).filter(([id]) => id !== playerId),
    ),
  }));
  broadcastScore();
}

/** Hand the game controls to one phone, or to nobody with null. */
export function setController(playerId) {
  const prev = get(room).players.find((p) => p.isController);
  room.update((s) => reduceController(s, playerId));
  if (prev && prev.id !== playerId) {
    host?.sendTo(phonePeerId(prev.id), encode('control', { granted: false }));
  }
  if (playerId) {
    host?.sendTo(phonePeerId(playerId), encode('control', { granted: true }));
  }
  broadcastScore();
}
