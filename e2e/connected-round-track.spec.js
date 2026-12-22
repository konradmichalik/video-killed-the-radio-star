import { test, expect, gameSheet, startRound, guess } from './support/fixtures.js';

const endTrackSoon = (tv) => tv.evaluate(() => (window.__yt.time = window.__yt.duration - 1));
const trackIndex = (tv) => tv.evaluate(() => window.__yt.i);

test('reveal keeps showing the round track when the channel moves on', async ({
  room: { tv },
  joinPhone,
}) => {
  const kim = await joinPhone('Kim');
  await startRound(tv);
  await guess(kim, 1990);
  await expect(tv.locator('.subs-count')).toHaveText('1/1');
  await tv.getByRole('button', { name: /^reveal$/i }).tap();
  const year = await kim.locator('.reveal-year').innerText();
  const song = await tv.locator('.reveal-overlay .song').innerText();

  await gameSheet(tv).getByRole('button', { name: 'Close' }).tap();
  const before = await trackIndex(tv);
  await endTrackSoon(tv);
  await expect.poll(() => trackIndex(tv)).toBe(before + 1);
  await tv.waitForTimeout(500);
  await expect(tv.locator('.reveal-overlay .year-value')).toHaveText(year);
  expect(await tv.locator('.reveal-overlay .song').innerText()).toBe(song);
});

test('the track repeats while players are still guessing', async ({ room: { tv }, joinPhone }) => {
  const kim = await joinPhone('Kim');
  await startRound(tv);
  await guess(kim, 1990);
  const before = await trackIndex(tv);
  await endTrackSoon(tv);
  await expect.poll(() => tv.evaluate(() => window.__yt.time)).toBe(0);
  expect(await trackIndex(tv)).toBe(before);
  await expect(tv.locator('.subs-count')).toHaveText('1/1');
});

test('skipping during a round restarts it on the new track', async ({
  room: { tv },
  joinPhone,
}) => {
  const kim = await joinPhone('Kim');
  await startRound(tv);
  await guess(kim, 1990);
  await expect(tv.locator('.subs-count')).toHaveText('1/1');
  await tv.evaluate(() => window.__yt.nextVideo());
  await expect(tv.locator('.subs-count')).toHaveText('0/1');
  await expect(kim.getByRole('slider', { name: 'Year' })).toBeVisible();
});

test('auto-start waits for the first player', async ({ room: { tv }, joinPhone }) => {
  await tv.getByRole('tab', { name: /^game$/i }).tap();
  await tv.locator('.toggle-row', { hasText: 'AUTO-START' }).getByRole('switch').tap();
  await tv.waitForTimeout(1500);
  await expect(tv.locator('.phase-value')).toHaveText('idle');
  const kim = await joinPhone('Kim');
  await expect(tv.locator('.phase-value')).toHaveText('guessing');
  await expect(kim.getByRole('slider', { name: 'Year' })).toBeVisible();
});
