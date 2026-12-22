// Host-side checks for whatever a phone sends. Pure, so they can be tested
// without a connection.
import { MAX_PLAYERS, MAX_NAME_LENGTH } from '../constants.js';

export function cleanName(name) {
  const text = typeof name === 'string' ? name.trim().slice(0, MAX_NAME_LENGTH) : '';
  return text || 'Player';
}

export function isValidGuess(year, { min, max }) {
  return Number.isInteger(year) && year >= min && year <= max;
}

/**
 * Why this player may not (re)join: 'removed' | 'room-full', or null if fine.
 * Someone already on the list may always come back, even to a full room.
 */
export function rejectReason(players, playerId, kickedIds) {
  if (kickedIds.has(playerId)) return 'removed';
  if (players.some((p) => p.id === playerId)) return null;
  return players.filter((p) => p.connected).length >= MAX_PLAYERS ? 'room-full' : null;
}
