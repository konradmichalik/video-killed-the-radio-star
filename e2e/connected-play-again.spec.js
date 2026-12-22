import { test, expect, startRound, guess, tvPlayer } from './support/fixtures.js';

test('two games in one room without rejoining', async ({ room: { tv, code }, joinPhone }) => {
  const kim = await joinPhone('Kim');
  await startRound(tv);
  await guess(kim, 1990);
  await tv.getByRole('button', { name: /^reveal$/i }).tap();
  await expect(kim.locator('.reveal-year')).toBeVisible();

  await tv.getByRole('button', { name: 'End game' }).tap();
  await expect(kim.getByText('Final scoreboard')).toBeVisible();
  await expect(kim.getByText(/play again/i)).toBeVisible();
  await tv.getByRole('button', { name: 'Play again' }).tap();
  await expect(kim.getByText(/round 1 is about to start/i)).toBeVisible();

  // Same room, clean scores, and a round works like in the first game.
  await tv.getByRole('button', { name: 'Open game sheet' }).tap();
  await tv.getByRole('tab', { name: /^room$/i }).tap();
  await expect(tv.locator('.code')).toHaveText(code);
  await startRound(tv);
  await expect(tvPlayer(tv, 'Kim').locator('.score')).toHaveText('0');
  await guess(kim, 2001);
  await expect(tv.locator('.subs-count')).toHaveText('1/1');
});
