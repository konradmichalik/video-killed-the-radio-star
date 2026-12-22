import { describe, it, expect } from 'vitest';
import { cleanName, isValidGuess, rejectReason } from '../../src/lib/multiplayer/admission.js';
import { MAX_PLAYERS, MAX_NAME_LENGTH } from '../../src/lib/constants.js';

describe('cleanName', () => {
  it('trims and caps the name', () => {
    expect(cleanName('  Kim ')).toBe('Kim');
    expect(cleanName('x'.repeat(500))).toHaveLength(MAX_NAME_LENGTH);
  });
  it.each([undefined, null, '', '   ', 42, {}])('falls back to "Player" for %o', (name) => {
    expect(cleanName(name)).toBe('Player');
  });
});

describe('isValidGuess', () => {
  const range = { min: 1954, max: 2024 };
  it.each([1954, 1990, 2024])('accepts %o', (year) => {
    expect(isValidGuess(year, range)).toBe(true);
  });
  it.each([1953, 2025, 1990.5, NaN, Infinity, '1990', 'abc', null, undefined, {}])(
    'rejects %o',
    (year) => {
      expect(isValidGuess(year, range)).toBe(false);
    },
  );
});

describe('rejectReason', () => {
  const full = Array.from({ length: MAX_PLAYERS }, (_, i) => ({ id: `p${i}`, connected: true }));
  const nobody = new Set();

  it('lets players in until the room is full', () => {
    expect(rejectReason(full.slice(1), 'new', nobody)).toBeNull();
    expect(rejectReason(full, 'new', nobody)).toBe('room-full');
  });
  it('does not count disconnected players', () => {
    const oneGone = full.map((p, i) => ({ ...p, connected: i > 0 }));
    expect(rejectReason(oneGone, 'new', nobody)).toBeNull();
  });
  it('lets a known player back into a full room', () => {
    expect(rejectReason(full, 'p3', nobody)).toBeNull();
  });
  it('keeps removed players out', () => {
    expect(rejectReason([], 'p1', new Set(['p1']))).toBe('removed');
  });
});
