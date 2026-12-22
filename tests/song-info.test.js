import { describe, it, expect } from 'vitest';
import { get } from 'svelte/store';
import { gameMode, hintsOn, songInfoVisible } from '../src/lib/stores.js';

describe('songInfoVisible', () => {
  it('is off during any game without touching the user setting', () => {
    for (const setting of [true, false]) {
      hintsOn.set(setting);
      expect(get(songInfoVisible)).toBe(setting);
      for (const mode of ['solo', 'connected']) {
        gameMode.set(mode);
        expect(get(songInfoVisible)).toBe(false);
        expect(get(hintsOn)).toBe(setting);
      }
      gameMode.set(null);
      expect(get(songInfoVisible)).toBe(setting);
    }
  });
});
