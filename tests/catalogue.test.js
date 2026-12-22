import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// Checks on the real catalogue. The year decides who scores in Connected mode
// and duplicates are noticed quickly, so both are worth failing CI for.
const catalogue = JSON.parse(readFileSync('public/videos.json', 'utf8'));
const name = (v) => `${v.artist} – ${v.title} (${v.year}, ${v.video_id})`;

const plain = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\(.*?\)|\b(feat|ft)\b.*/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .trim();
const FILLER = new Set(['the', 'and', 'feat', 'his', 'die', 'der']);
const artistWords = (v) =>
  plain(v.artist)
    .split(/\s+/)
    .filter((w) => w.length > 2 && !FILLER.has(w));

describe('public/videos.json', () => {
  it('has complete entries with a plausible year', () => {
    const broken = catalogue.filter(
      (v) =>
        !v.title?.trim() ||
        !v.artist?.trim() ||
        !v.genre?.trim() ||
        !/^[\w-]{11}$/.test(v.video_id) ||
        !Number.isInteger(v.year) ||
        v.year < 1950 ||
        v.year > new Date().getFullYear(),
    );
    expect(broken.map(name)).toEqual([]);
  });

  it('contains no song twice', () => {
    const byTitle = new Map();
    for (const v of catalogue) {
      const key = plain(v.title);
      byTitle.set(key, [...(byTitle.get(key) ?? []), v]);
    }
    const duplicates = [];
    for (const versions of byTitle.values()) {
      versions.forEach((a, i) =>
        versions.slice(i + 1).forEach((b) => {
          // Covers by someone else are fine; a shared artist name is not.
          if (artistWords(a).some((w) => artistWords(b).includes(w))) {
            duplicates.push(`${name(a)} = ${name(b)}`);
          }
        }),
      );
    }
    expect(duplicates).toEqual([]);
  });

  it('has clean titles', () => {
    // "- 2003 Remaster" even shows a wrong year; "3:00:00 AM" is a spreadsheet's idea of "3AM".
    const odd = catalogue.filter((v) =>
      /\s-\s.*\b(remaster(ed)?|edit|mix|version)$|^\d+:\d\d:\d\d/i.test(v.title),
    );
    expect(odd.map(name)).toEqual([]);
  });
});
