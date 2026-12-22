import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { get } from 'svelte/store';

// The room without WebRTC: `phone(id)` plays a connected phone.
const fake = vi.hoisted(() => ({ handlers: null, sent: [], kicked: [], onAir: 'a' }));
vi.mock('../../src/lib/multiplayer/peer.js', () => ({
  checkBrokerReachable: async () => true,
  hostRoom: async (_id, handlers) => {
    fake.handlers = handlers;
    return {
      broadcast: (raw) => fake.sent.push({ to: 'all', ...JSON.parse(raw) }),
      sendTo: (to, raw) => fake.sent.push({ to, ...JSON.parse(raw) }),
      kick: (id) => fake.kicked.push(id),
      close() {},
    };
  },
}));
vi.mock('../../src/lib/player.js', () => ({
  next: vi.fn(),
  nudgePlay: vi.fn(),
  currentPlayerVideoId: () => fake.onAir,
}));

import * as host from '../../src/lib/multiplayer/host.js';
import { encode } from '../../src/lib/multiplayer/protocol.js';
import { EMPTY_ROOM } from '../../src/lib/multiplayer/state.js';
import { next } from '../../src/lib/player.js';
import { finalPlayers, gameMode, playlist, room, videos } from '../../src/lib/stores.js';

const TRACKS = [
  { video_id: 'a', year: 1980, title: 'A', artist: 'X' },
  { video_id: 'b', year: 2010, title: 'B', artist: 'Y' },
];

const phone = (id) => {
  const peerId = `VKTRS-PEER-${id}`;
  const send = (type, payload) => fake.handlers.onMessage(peerId, encode(type, payload));
  fake.handlers.onJoin(peerId);
  send('join', { name: id });
  return { send, received: (type) => fake.sent.filter((m) => m.to === peerId && m.type === type) };
};
const scores = () => Object.fromEntries(get(room).players.map((p) => [p.id, p.score]));
const phase = () => get(room).session?.phase;

beforeEach(async () => {
  vi.stubGlobal('location', { origin: 'http://tv.test' });
  Object.assign(fake, { sent: [], kicked: [], onAir: 'a' });
  room.set(EMPTY_ROOM);
  videos.set(TRACKS);
  playlist.set(TRACKS);
  await host.startMode('connected');
  await Promise.resolve();
});
afterEach(() => {
  host.leaveGame();
  vi.unstubAllGlobals();
});

describe('rounds', () => {
  it('scores the closest guess once, even if reveal arrives twice', () => {
    const [kim, jo] = [phone('kim'), phone('jo')];
    host.startRound();
    kim.send('guess', { year: 1981 });
    jo.send('guess', { year: 2009 });
    host.reveal();
    host.reveal();
    expect(scores()).toEqual({ kim: 1, jo: 0 });
    expect(fake.sent.filter((m) => m.type === 'reveal')).toHaveLength(1);
  });

  it('restarts on the new track when it changes mid-round', () => {
    const kim = phone('kim');
    host.startRound();
    kim.send('guess', { year: 1980 });
    host.rebindRound(TRACKS[0]); // same track: nothing happens
    expect(get(room).submissions).toHaveProperty('kim');
    host.rebindRound(TRACKS[1]);
    expect(get(room).submissions).toEqual({});
    expect(get(room).session.currentVideo).toBe(TRACKS[1]);
  });

  it('keeps the round track when the channel moves on during the reveal', () => {
    phone('kim');
    host.startRound();
    host.reveal();
    host.rebindRound(TRACKS[1]);
    expect(phase()).toBe('revealed');
    expect(get(room).session.currentVideo).toBe(TRACKS[0]);
  });
});

describe('welcome', () => {
  it('answers the first join of a link, not a rename', () => {
    const kim = phone('kim');
    expect(kim.received('welcome')).toHaveLength(1);
    expect(kim.received('welcome')[0].payload.sessionState).toEqual({ round: 1, phase: 'idle' });
    kim.send('join', { name: 'Kimmy' });
    expect(kim.received('welcome')).toHaveLength(1);
    phone('kim'); // reconnected
    expect(kim.received('welcome')).toHaveLength(2);
  });
});

describe('playing again', () => {
  it('keeps room and players, restarts scores and moves to another track', () => {
    const kim = phone('kim');
    host.setController('kim');
    host.startRound();
    kim.send('guess', { year: 1980 });
    host.reveal();
    host.endGame();
    host.endGame(); // e.g. the controller tapped as well
    expect(fake.sent.filter((m) => m.type === 'end')).toHaveLength(1);
    expect(get(finalPlayers)).toEqual([{ id: 'kim', name: 'kim', score: 1 }]);
    expect(phase()).toBeUndefined();

    next.mockClear();
    host.playAgain();
    expect(get(finalPlayers)).toBeNull();
    expect(get(room).session).toMatchObject({ round: 1, phase: 'idle' });
    expect(get(room).players).toMatchObject([{ id: 'kim', score: 0, isController: true }]);
    expect(next).toHaveBeenCalledTimes(1);
    expect(fake.sent.at(-1)).toMatchObject({ to: 'all', type: 'round', payload: { round: 1 } });
  });
});

describe('leaving a game', () => {
  it('tells the phones that the room is closed', () => {
    phone('kim');
    host.leaveGame();
    expect(fake.sent.at(-1)).toMatchObject({ type: 'kick', payload: { reason: 'closed' } });
  });

  it('starts the next room without the previous players', async () => {
    phone('kim');
    host.setController('kim');
    host.leaveGame();
    await host.startMode('connected');
    expect(get(room).players).toEqual([]);
  });
});

describe('what phones may do', () => {
  it('ignores invalid guesses and guesses from strangers', () => {
    const kim = phone('kim');
    host.startRound();
    for (const year of ['1980', 1979, 1980.5, null]) kim.send('guess', { year });
    fake.handlers.onMessage('VKTRS-PEER-stranger', encode('guess', { year: 1980 }));
    expect(get(room).submissions).toEqual({});
  });

  it('never sends the track before the reveal', () => {
    phone('kim');
    host.startRound();
    phone('late');
    expect(JSON.stringify(fake.sent)).not.toMatch(/video_id|"title"|"artist"/);
  });

  it('takes commands from the controller only', () => {
    const [kim, jo] = [phone('kim'), phone('jo')];
    host.setController('kim');
    expect(kim.received('control').at(-1).payload).toEqual({ granted: true });
    jo.send('command', { action: 'round' });
    expect(phase()).toBe('idle');
    kim.send('command', { action: 'round' });
    expect(phase()).toBe('guessing');
    kim.send('command', { action: 'skip' });
    expect(next).toHaveBeenCalled();
    kim.send('command', { action: 'end' });
    expect(get(finalPlayers)).toHaveLength(2);
  });

  it('keeps a removed player out of this room but not the next one', async () => {
    const kim = phone('kim');
    host.kickPlayer('kim');
    kim.send('join', { name: 'kim' });
    expect(get(room).players).toEqual([]);
    expect(kim.received('kick').at(-1).payload).toEqual({ reason: 'removed' });

    host.leaveGame();
    expect(get(gameMode)).toBeNull();
    await host.startMode('connected');
    await Promise.resolve();
    phone('kim');
    expect(get(room).players).toHaveLength(1);
  });
});
