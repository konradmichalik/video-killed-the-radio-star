// Phone side of Connected mode: keeps `phoneRoom` in sync with the host and
// sends the player's input. The TV side is host.js.
import { get } from 'svelte/store';
import { phoneRoom, brokerReachable } from '../stores.js';
import { loadOrCreate, setName } from './identity.js';
import { joinRoom, checkBrokerReachable } from './peer.js';
import { encode, parseMessage } from './protocol.js';
import { hostPeerId, isValidRoomId, phonePeerId } from './room.js';

let phoneClient = null;

export async function startPhone(roomCode) {
  const me = loadOrCreate();
  const unreachable = (reason) =>
    phoneRoom.update((s) => ({
      ...s,
      connectionStatus: 'unreachable',
      unreachableReason: reason,
    }));
  phoneRoom.update((s) => ({
    ...s,
    roomCode,
    player: me,
    connectionStatus: 'connecting',
    unreachableReason: null,
  }));
  if (!isValidRoomId(roomCode)) {
    unreachable('room-not-found');
    return;
  }
  // Pre-flight the public broker so the phone doesn't sit on the ~13s
  // retry-backoff path just to discover the signaling server is down.
  const ok = await checkBrokerReachable();
  brokerReachable.set(ok);
  if (!ok) {
    unreachable('broker-down');
    return;
  }
  try {
    phoneClient = await joinRoom(hostPeerId(roomCode), phonePeerId(me.id), {
      onOpen: () => {
        phoneRoom.update((s) => ({ ...s, connectionStatus: 'open', unreachableReason: null }));
        const p = get(phoneRoom).player;
        phoneClient?.send(
          encode('join', {
            name: p.name || 'Player',
          }),
        );
      },
      onMessage: (raw) => onTvMessage(raw),
      onReconnecting: () => phoneRoom.update((s) => ({ ...s, connectionStatus: 'reconnecting' })),
      onUnreachable: (reason) => unreachable(reason || 'timeout'),
    });
  } catch (err) {
    console.error('phone-join failed', err);
    // joinRoom only throws before the connect attempt: our own broker
    // registration failed, usually because of the signaling server.
    unreachable(err?.type === 'unavailable-id' ? 'already-open' : 'broker-down');
  }
}

function onTvMessage(raw) {
  const msg = parseMessage(raw);
  if (!msg) return;
  if (msg.type === 'welcome') {
    phoneRoom.update((s) => ({
      ...s,
      session: msg.payload.sessionState,
      scoreboard: msg.payload.scoreboard || [],
      yearRange: msg.payload.yearRange || { min: 1900, max: new Date().getFullYear() },
      // The role may have been revoked while we were away; a grant is re-sent.
      isController: false,
      autoCountdownEndsAt: null,
      // Whatever happened while we were away: drop state of an older round.
      ...(msg.payload.sessionState?.round === s.session?.round
        ? {}
        : { mySubmission: null, lastReveal: null }),
    }));
    // A guess made while offline is still owed to the host. Re-sending one
    // that did arrive is harmless — it overwrites itself.
    const { session, mySubmission } = get(phoneRoom);
    if (session?.phase === 'guessing' && mySubmission) sendGuess(mySubmission.year);
  } else if (msg.type === 'round') {
    phoneRoom.update((s) => ({
      ...s,
      session: { ...(s.session || {}), ...msg.payload },
      mySubmission: msg.payload.phase === 'guessing' ? null : s.mySubmission,
      // A new guessing phase means the previous reveal is no longer relevant.
      lastReveal: msg.payload.phase === 'guessing' ? null : s.lastReveal,
    }));
  } else if (msg.type === 'reveal') {
    phoneRoom.update((s) => ({
      ...s,
      session: { ...(s.session || {}), phase: 'revealed' },
      lastReveal: msg.payload || null,
    }));
  } else if (msg.type === 'score') {
    phoneRoom.update((s) => ({ ...s, scoreboard: msg.payload.scoreboard || [] }));
  } else if (msg.type === 'end') {
    // Stay connected: the host may start another game in this room.
    phoneRoom.update((s) => ({
      ...s,
      session: null,
      mySubmission: null,
      lastReveal: null,
      autoCountdownEndsAt: null,
    }));
  } else if (msg.type === 'control') {
    phoneRoom.update((s) => ({ ...s, isController: !!msg.payload.granted }));
  } else if (msg.type === 'autocountdown') {
    phoneRoom.update((s) => ({
      ...s,
      autoCountdownEndsAt: msg.payload.active ? (msg.payload.endsAt ?? null) : null,
    }));
  } else if (msg.type === 'kick') {
    phoneClient?.close();
    phoneClient = null;
    const { reason } = msg.payload;
    phoneRoom.update((s) =>
      reason === 'closed'
        ? { ...s, session: null, connectionStatus: 'idle' }
        : { ...s, connectionStatus: 'unreachable', unreachableReason: reason },
    );
  }
}

export function changeName(name) {
  const player = setName(name);
  phoneRoom.update((s) => ({ ...s, player }));
  phoneClient?.send(encode('join', { name: player.name }));
}

// `sent: false` = kept on the phone and delivered with the next welcome.
export function sendGuess(year) {
  const sent = phoneClient?.send(encode('guess', { year })) ?? false;
  phoneRoom.update((s) => ({ ...s, mySubmission: { year, sent } }));
}

/** Drive the game as the delegated controller; the host checks the role. */
export function sendCommand(action) {
  phoneClient?.send(encode('command', { action }));
}

// Phones drop the link while locked or roaming; get back in without waiting
// for the backoff once the page is visible / the network is up again.
export function retryWhenAwake() {
  if (document.visibilityState === 'visible') phoneClient?.retryNow();
}

export function stopPhone() {
  phoneClient?.close();
  phoneClient = null;
}
