import { test, expect, startRound, guess } from './support/fixtures.js';

test('host opens room, two phones join, round resolves', async ({ room: { tv }, joinPhone }) => {
  const kim = await joinPhone('Kim');
  const jordan = await joinPhone('Jordan');
  await expect(tv.locator('.players li')).toHaveCount(2);

  await startRound(tv);
  await guess(kim, 1990);
  await guess(jordan, 2001);
  await expect(tv.locator('.subs-count')).toHaveText('2/2');

  await tv.getByRole('button', { name: /^reveal$/i }).tap();
  await expect(kim.locator('.reveal-year')).toBeVisible();
  await expect(jordan.locator('.reveal-year')).toBeVisible();
  // Closest guess scores; a tie would give both a point.
  await expect(tv.locator('.scoreboard .score').first()).toHaveText('1');
});
