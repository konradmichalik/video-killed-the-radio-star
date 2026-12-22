// Thin wrapper around peerjs. Lazy-loads the lib so the initial bundle stays
// untouched for users who never enter Connected Mode. Returns control objects
// with explicit lifecycle methods so callers don't depend on peerjs types.
import { PEER_CONNECT_TIMEOUT_MS, PEER_RECONNECT_BACKOFF_MS, ICE_SERVERS } from '../constants.js';

// Signaling server. Defaults to the public PeerJS broker; set VITE_PEER_HOST
// (plus optional PORT / PATH / SECURE) at build time to use your own
// peerjs-server. The E2E suite points this at a local one.
const { VITE_PEER_HOST, VITE_PEER_PORT, VITE_PEER_PATH, VITE_PEER_SECURE } = import.meta.env;
const BROKER = {
  host: VITE_PEER_HOST || '0.peerjs.com',
  port: Number(VITE_PEER_PORT) || 443,
  path: VITE_PEER_PATH || '/',
  secure: VITE_PEER_SECURE !== 'false',
};

// Shared PeerJS options. The explicit iceServers list replaces PeerJS's sparse
// default so both ends gather enough candidates to connect across devices on
// the same network, not just same-machine browser tabs over loopback.
const PEER_OPTIONS = { ...BROKER, config: { iceServers: ICE_SERVERS } };

// Lightweight pre-flight: hit the broker's `/peerjs/id` endpoint
// (returns a UUID when up) so we can disable Connected Mode in the UI before
// the user wastes 8–13s on the regular connect-timeout path. Sends `cache:
// 'no-store'` because a cached 200 from yesterday would lie about today's
// availability. Returns false on any error (CORS, network, abort, !ok status,
// offline) — the only `true` answer is a successful response within the
// timeout. The `fetcher` and `url` overrides exist for testability.
const BROKER_PROBE_URL = `${BROKER.secure ? 'https' : 'http'}://${BROKER.host}:${BROKER.port}${BROKER.path}peerjs/id`;
const BROKER_PROBE_TIMEOUT_MS = 3000;

export async function checkBrokerReachable({
  url = BROKER_PROBE_URL,
  timeoutMs = BROKER_PROBE_TIMEOUT_MS,
  fetcher = typeof fetch === 'function' ? fetch : null,
} = {}) {
  if (!fetcher) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetcher(url, { method: 'GET', signal: ctl.signal, cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

let _Peer = null;
async function loadPeer() {
  if (!_Peer) {
    const mod = await import('peerjs');
    _Peer = mod.Peer || mod.default;
  }
  return _Peer;
}

export async function hostRoom(roomId, handlers = {}) {
  const Peer = await loadPeer();
  const peer = new Peer(roomId, PEER_OPTIONS);
  const conns = new Map();

  await waitForOpen(peer);
  handlers.onBrokerStatus?.('open');

  peer.on('connection', (conn) => {
    conn.on('open', () => {
      // A phone can be back before we notice that its old link is dead.
      const stale = conns.get(conn.peer);
      conns.set(conn.peer, conn);
      stale?.close();
      handlers.onJoin?.(conn.peer);
    });
    conn.on('data', (raw) => handlers.onMessage?.(conn.peer, raw));
    conn.on('close', () => {
      // The late close of a replaced link must not take the new one down.
      if (conns.get(conn.peer) !== conn) return;
      conns.delete(conn.peer);
      handlers.onLeave?.(conn.peer);
    });
    conn.on('error', (err) => handlers.onError?.(conn.peer, err));
  });

  // The host can silently lose its socket to the broker (network blip, the TV
  // sleeping/waking, Wi-Fi roam). PeerJS keeps the local peer object alive but
  // stops registering the room id — so the QR/code stops resolving and NO new
  // phone can join, no matter how often it reloads. The host id is deterministic
  // (the room code), so re-registering the SAME id re-opens the room and lets
  // clients (which reconnect with backoff) come back. Keep trying at the last
  // delay: the room is still alive over P2P, so the host never has a reason to
  // give up. 'unreachable' only tells the user that it is taking long.
  let destroyed = false;
  let brokerAttempts = 0;
  let brokerTimer = null;
  peer.on('disconnected', () => {
    if (destroyed) return;
    const last = PEER_RECONNECT_BACKOFF_MS.length - 1;
    const delay = PEER_RECONNECT_BACKOFF_MS[Math.min(brokerAttempts, last)];
    handlers.onBrokerStatus?.(brokerAttempts > last ? 'unreachable' : 'reconnecting');
    brokerAttempts++;
    clearTimeout(brokerTimer);
    brokerTimer = setTimeout(() => peer.reconnect(), delay);
  });
  peer.on('open', () => {
    if (destroyed) return;
    brokerAttempts = 0;
    handlers.onBrokerStatus?.('open');
  });

  return {
    roomId,
    peerCount: () => conns.size,
    broadcast(message) {
      for (const c of conns.values()) c.send(message);
    },
    sendTo(peerId, message) {
      conns.get(peerId)?.send(message);
    },
    kick(peerId) {
      const c = conns.get(peerId);
      if (c) {
        try {
          c.close();
        } catch {
          /* ignore */
        }
      }
      conns.delete(peerId);
    },
    close() {
      destroyed = true;
      clearTimeout(brokerTimer);
      try {
        peer.destroy();
      } catch {
        /* ignore */
      }
    },
  };
}

// Joins a room and keeps the link alive. Resolves once our own peer is
// registered with the broker (throws if that first registration fails).
//
// Only the data channel matters once it is open: losing just the broker socket
// (phone slept, broker blip) is ignored, because the P2P link keeps working.
// When the channel itself dies, the whole peer is thrown away and the join runs
// again from scratch with the same id — a disconnected PeerJS peer can't open
// new connections, and a fresh join is the path that is known to work.
//
// onUnreachable(reason) is terminal until retryNow(): 'room-not-found' (host
// not on the broker: wrong code or closed room), 'timeout' (WebRTC could not
// connect), 'broker-down'.
export async function joinRoom(roomId, ownPeerId, handlers = {}) {
  const Peer = await loadPeer();
  // A stable token lets the broker hand our id back to us when it hasn't
  // noticed yet that the previous socket is dead (else: "ID is taken").
  const options = { ...PEER_OPTIONS, token: globalThis.crypto.randomUUID() };

  let peer = null;
  let conn = null;
  let timer = null; // connect timeout or pending retry, never both
  let attempts = 0;
  let everOpened = false;
  let closed = false;

  // Handlers of a discarded peer check `peer !== p` and stay silent.
  function teardown() {
    clearTimeout(timer);
    timer = null;
    const old = peer;
    peer = conn = null;
    old?.destroy();
  }

  function fail(reason) {
    teardown();
    // A first join that fails is reported right away; retrying a mistyped code
    // would only delay the message.
    if (!everOpened || attempts >= PEER_RECONNECT_BACKOFF_MS.length) {
      handlers.onUnreachable?.(reason);
      return;
    }
    handlers.onReconnecting?.();
    timer = setTimeout(rejoin, PEER_RECONNECT_BACKOFF_MS[attempts++]);
  }

  async function dial() {
    const p = (peer = new Peer(ownPeerId, options));
    await waitForOpen(p);
    if (peer !== p) return;

    p.on('error', (err) => {
      if (peer !== p) return;
      if (err?.type === 'peer-unavailable') fail('room-not-found');
      else handlers.onError?.(err);
    });
    p.on('disconnected', () => {
      if (peer === p && !conn?.open) fail('broker-down');
    });

    const c = (conn = p.connect(roomId, { reliable: true }));
    // Fallback for failures PeerJS doesn't surface (ICE on strict networks).
    timer = setTimeout(() => fail('timeout'), PEER_CONNECT_TIMEOUT_MS);
    c.on('open', () => {
      if (conn !== c) return;
      clearTimeout(timer);
      timer = null;
      everOpened = true;
      attempts = 0;
      handlers.onOpen?.();
    });
    c.on('data', (raw) => {
      if (conn === c) handlers.onMessage?.(raw);
    });
    c.on('close', () => {
      if (conn === c) fail('timeout');
    });
    c.on('error', (err) => handlers.onError?.(err));
  }

  function rejoin() {
    timer = null;
    const attempt = dial();
    const p = peer;
    attempt.catch(() => {
      if (peer === p) fail('broker-down');
    });
  }

  try {
    await dial();
  } catch (err) {
    teardown();
    throw err;
  }

  return {
    /** Returns false when the message could not be sent. */
    send(message) {
      if (!conn?.open) return false;
      conn.send(message);
      return true;
    },
    /** Skip the backoff (phone woke up, network is back). No-op while connected or dialing. */
    retryNow() {
      if (closed || peer) return;
      clearTimeout(timer);
      attempts = 0;
      handlers.onReconnecting?.();
      rejoin();
    },
    close() {
      closed = true;
      teardown();
    },
  };
}

function waitForOpen(peer) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('peer-open-timeout')), PEER_CONNECT_TIMEOUT_MS);
    peer.on('open', () => {
      clearTimeout(timer);
      resolve();
    });
    peer.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}
