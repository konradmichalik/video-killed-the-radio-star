// Crockford-ish Base32 without ambiguous glyphs (no 0/O/1/I/L/U).
export const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const ROOM_ID_LENGTH = 4;

export function generateRoomId() {
  const bytes = new Uint8Array(ROOM_ID_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  let id = '';
  for (let i = 0; i < ROOM_ID_LENGTH; i++) {
    id += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return id;
}

/** Codes are typed by hand: ignore case and stray spaces, cap the length. */
export function normalizeRoomId(value) {
  return value.trim().toUpperCase().slice(0, 8);
}

export function isValidRoomId(value) {
  if (typeof value !== 'string') return false;
  if (value.length !== ROOM_ID_LENGTH) return false;
  for (const ch of value) {
    if (!ROOM_ALPHABET.includes(ch)) return false;
  }
  return true;
}

// Peer ids on the broker. The host id is derived from the room code, a phone's
// from its persistent player id.
const HOST_PREFIX = 'VKTRS-';
const PHONE_PREFIX = 'VKTRS-PEER-';

export const hostPeerId = (roomCode) => HOST_PREFIX + roomCode;
export const phonePeerId = (playerId) => PHONE_PREFIX + playerId;
export const playerIdOf = (peerId) =>
  peerId.startsWith(PHONE_PREFIX) ? peerId.slice(PHONE_PREFIX.length) : peerId;
