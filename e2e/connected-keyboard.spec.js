import { test, expect, gameSheet, startRound, guess } from './support/fixtures.js';

test('transport keys do nothing while the game sheet is open', async ({
  room: { tv },
  joinPhone,
}) => {
  const kim = await joinPhone('Kim');
  await startRound(tv);
  await guess(kim, 1990);
  await expect(tv.locator('.subs-count')).toHaveText('1/1');

  await tv.locator('.round').click(); // move focus off the buttons
  const track = await tv.evaluate(() => window.__yt.i);
  await tv.keyboard.press('ArrowRight');
  await tv.waitForTimeout(300);
  expect(await tv.evaluate(() => window.__yt.i)).toBe(track);
  await expect(tv.locator('.subs-count')).toHaveText('1/1');
});

test('Escape closes the confirm dialog first, then the game sheet', async ({
  room: { tv },
  joinPhone,
}) => {
  await joinPhone('Kim');
  await startRound(tv);
  await tv.getByRole('button', { name: /^reveal$/i }).tap();
  const confirm = tv.getByRole('dialog', { name: 'Reveal anyway?' });
  await expect(confirm).toBeVisible();

  await tv.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(gameSheet(tv)).toHaveCount(1);
  await tv.keyboard.press('Escape');
  await expect(gameSheet(tv)).toHaveCount(0);
});
