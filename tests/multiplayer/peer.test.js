import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkBrokerReachable, hostRoom, joinRoom } from '../../src/lib/multiplayer/peer.js';
import {
  PEER_CONNECT_TIMEOUT_MS,
  PEER_RECONNECT_BACKOFF_MS,
  ICE_SERVERS,
} from '../../src/lib/constants.js';

// Minimal in-memory stand-in for the peerjs Peer class. Emits 'open' on a
// microtask so waitForOpen resolves after handlers are registered, exactly
// like the real broker handshake (just faster).
const { FakePeer, FakeConn } = vi.hoisted(() => {
  class FakeConn {
    constructor(peer) {
      this.peer = peer;
      this.sent = [];
      this.handlers = {};
      this.open = false;
    }
    on(ev, fn) {
      this.handlers[ev] = fn;
    }
    emit(ev, ...args) {
      this.handlers[ev]?.(...args);
    }
    send(message) {
      this.sent.push(message);
    }
    close() {
      this.emit('close');
    }
  }
  class FakePeer {
    static instances = [];
    constructor(id, options) {
      FakePeer.instances.push(this);
      this.id = id;
      this.options = options;
      this.handlers = {};
      this.connections = [];
      queueMicrotask(() => this.emit('open'));
    }
    on(ev, fn) {
      (this.handlers[ev] ??= []).push(fn);
    }
    emit(ev, ...args) {
      for (const fn of this.handlers[ev] || []) fn(...args);
    }
    connect() {
      const conn = new FakeConn();
      this.connections.push(conn);
      return conn;
    }
    destroy() {
      this.destroyed = true;
    }
  }
  return { FakePeer, FakeConn };
});

vi.mock('peerjs', () => ({ Peer: FakePeer }));

describe('checkBrokerReachable', () => {
  it('returns true when the broker responds OK', async () => {
    const fetcher = vi.fn(async () => ({ ok: true }));
    const ok = await checkBrokerReachable({ fetcher, url: 'http://example.test/probe' });
    expect(ok).toBe(true);
    expect(fetcher).toHaveBeenCalledWith(
      'http://example.test/probe',
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
  });

  it('returns false on non-ok status', async () => {
    const fetcher = vi.fn(async () => ({ ok: false }));
    expect(await checkBrokerReachable({ fetcher })).toBe(false);
  });

  it('returns false when the fetch throws (network / CORS / abort)', async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await checkBrokerReachable({ fetcher })).toBe(false);
  });

  it('aborts and returns false when the response exceeds the timeout', async () => {
    const fetcher = vi.fn(
      (_url, opts) =>
        new Promise((_resolve, reject) => {
          opts.signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const ok = await checkBrokerReachable({ fetcher, timeoutMs: 20 });
    expect(ok).toBe(false);
  });

  it('returns false when no fetcher is available', async () => {
    expect(await checkBrokerReachable({ fetcher: null })).toBe(false);
  });
});

describe('peer ICE configuration', () => {
  it('passes the explicit STUN iceServers to the peer so cross-device joins gather candidates', async () => {
    const client = await joinRoom('VKTRS-ABCD', 'VKTRS-PEER-ice', {});
    const peer = FakePeer.instances.at(-1);
    expect(peer.options?.config?.iceServers).toBe(ICE_SERVERS);
    expect(peer.options.config.iceServers.length).toBeGreaterThan(0);
    client.close();
  });

  it('includes a TURN relay so phones on mobile data (symmetric NAT) can still connect', () => {
    const urls = ICE_SERVERS.flatMap((s) => (Array.isArray(s.urls) ? s.urls : [s.urls]));
    expect(urls.some((u) => u.startsWith('turn:'))).toBe(true);
    // A TCP/443 relay entry is what gets through mobile networks that block UDP.
    expect(urls.some((u) => u.includes('443?transport=tcp'))).toBe(true);
  });
});

describe('joinRoom unreachable reasons', () => {
  it("reports 'room-not-found' when the broker says the room id does not exist", async () => {
    const onUnreachable = vi.fn();
    const client = await joinRoom('VKTRS-ABCD', 'VKTRS-PEER-a', { onUnreachable });
    const peer = FakePeer.instances.at(-1);
    peer.emit('error', { type: 'peer-unavailable' });
    expect(onUnreachable).toHaveBeenCalledWith('room-not-found');
    client.close();
  });

  it("reports 'timeout' when the connection never opens", async () => {
    vi.useFakeTimers();
    try {
      const onUnreachable = vi.fn();
      const client = await joinRoom('VKTRS-ABCD', 'VKTRS-PEER-b', { onUnreachable });
      vi.advanceTimersByTime(PEER_CONNECT_TIMEOUT_MS);
      expect(onUnreachable).toHaveBeenCalledWith('timeout');
      client.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports nothing when the connection opens in time', async () => {
    vi.useFakeTimers();
    try {
      const onUnreachable = vi.fn();
      const onOpen = vi.fn();
      const client = await joinRoom('VKTRS-ABCD', 'VKTRS-PEER-c', { onUnreachable, onOpen });
      const peer = FakePeer.instances.at(-1);
      peer.connections.at(-1).emit('open');
      vi.advanceTimersByTime(PEER_CONNECT_TIMEOUT_MS);
      expect(onOpen).toHaveBeenCalled();
      expect(onUnreachable).not.toHaveBeenCalled();
      client.close();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('joinRoom reconnect', () => {
  const latest = () => FakePeer.instances.at(-1);
  const openLatest = () => {
    const conn = latest().connections.at(-1);
    conn.open = true;
    conn.emit('open');
    return conn;
  };
  const handlers = () => ({ onOpen: vi.fn(), onReconnecting: vi.fn(), onUnreachable: vi.fn() });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function joined() {
    const h = handlers();
    const client = await joinRoom('VKTRS-ABCD', 'VKTRS-PEER-r', h);
    return { h, client, peer: latest(), conn: openLatest() };
  }

  it('keeps using the open channel when only the broker socket drops', async () => {
    const { h, client, peer, conn } = await joined();
    conn.send = vi.fn();
    peer.emit('disconnected');
    expect(client.send('guess')).toBe(true);
    expect(conn.send).toHaveBeenCalledWith('guess');
    expect(peer.destroyed).toBeUndefined();
    expect(h.onReconnecting).not.toHaveBeenCalled();
  });

  it('rejoins with a fresh peer, same id and token, when the channel closes', async () => {
    const { h, client, peer, conn } = await joined();
    conn.open = false;
    conn.emit('close');
    expect(peer.destroyed).toBe(true);
    expect(client.send('guess')).toBe(false);
    expect(h.onReconnecting).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(PEER_RECONNECT_BACKOFF_MS[0]);
    expect(latest()).not.toBe(peer);
    expect(latest().id).toBe(peer.id);
    expect(latest().options.token).toBe(peer.options.token);
    openLatest();
    expect(h.onOpen).toHaveBeenCalledTimes(2);
  });

  it('gives up after the backoff list, and retryNow starts over', async () => {
    const { h, client, conn } = await joined();
    conn.emit('close');
    for (const delay of PEER_RECONNECT_BACKOFF_MS) {
      expect(h.onUnreachable).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(delay);
      latest().emit('error', { type: 'peer-unavailable' });
    }
    expect(h.onUnreachable.mock.calls).toEqual([['room-not-found']]);

    client.retryNow();
    await vi.advanceTimersByTimeAsync(0);
    openLatest();
    expect(h.onOpen).toHaveBeenCalledTimes(2);
  });

  it('ignores retryNow while connected, and does not rejoin after close()', async () => {
    const { h, client, conn } = await joined();
    const count = FakePeer.instances.length;
    client.retryNow();
    client.close();
    conn.emit('close');
    client.retryNow();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakePeer.instances.length).toBe(count);
    expect(h.onReconnecting).not.toHaveBeenCalled();
  });
});

describe('hostRoom', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function hosted(handlers = {}) {
    const host = await hostRoom('VKTRS-ABCD', handlers);
    const peer = FakePeer.instances.at(-1);
    peer.reconnect = vi.fn();
    const join = (id) => {
      const conn = new FakeConn(id);
      peer.emit('connection', conn);
      conn.emit('open');
      return conn;
    };
    return { host, peer, join };
  }

  it('retries the broker with backoff and keeps retrying at the last delay', async () => {
    const onBrokerStatus = vi.fn();
    const { host, peer } = await hosted({ onBrokerStatus });
    const last = PEER_RECONNECT_BACKOFF_MS.at(-1);

    let calls = 0;
    for (const delay of [...PEER_RECONNECT_BACKOFF_MS, last, last]) {
      peer.emit('disconnected');
      vi.advanceTimersByTime(delay - 1);
      expect(peer.reconnect).toHaveBeenCalledTimes(calls);
      vi.advanceTimersByTime(1);
      expect(peer.reconnect).toHaveBeenCalledTimes(++calls);
    }
    expect(onBrokerStatus).toHaveBeenLastCalledWith('unreachable');

    peer.emit('open');
    expect(onBrokerStatus).toHaveBeenLastCalledWith('open');
    peer.emit('disconnected');
    expect(onBrokerStatus).toHaveBeenLastCalledWith('reconnecting');

    host.close();
    vi.advanceTimersByTime(last);
    expect(peer.reconnect).toHaveBeenCalledTimes(calls);
  });

  it('replaces the old link of a returning phone and ignores its late close', async () => {
    const onLeave = vi.fn();
    const { host, join } = await hosted({ onLeave });
    const before = join('VKTRS-PEER-x');
    const after = join('VKTRS-PEER-x');
    before.emit('close');

    host.broadcast('round');
    expect(after.sent).toEqual(['round']);
    expect(before.sent).toEqual([]);
    expect(onLeave).not.toHaveBeenCalled();

    after.emit('close');
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(host.peerCount()).toBe(0);
  });
});
