import { test, expect, gameSheet, openGameSheet } from './support/fixtures.js';

test('solo game: start, reveal, self-rate, next track', async ({ page }) => {
  await openGameSheet(page);
  await page.getByRole('button', { name: /^start$/i }).tap();
  await expect(page.getByRole('heading', { name: 'Stats' })).toBeVisible();
  await gameSheet(page).getByRole('button', { name: 'Close' }).tap();

  await page.getByRole('button', { name: /reveal/i }).tap();
  await page.getByRole('button', { name: /i knew it/i }).tap();
  await expect(page.getByText('▶ Next track')).toBeVisible();

  // The channel moves on by itself; the bar resets for the new track.
  await page.evaluate(() => window.__yt.nextVideo());
  await expect(page.getByRole('button', { name: /reveal/i })).toBeVisible();
});

test('starting a game hides the song banner that is still on screen', async ({ page }) => {
  await openGameSheet(page);
  await expect(page.locator('#lower-third')).toHaveClass(/show/);
  await page.getByRole('button', { name: /^start$/i }).tap();
  await expect(page.locator('#lower-third')).not.toHaveClass(/show/, { timeout: 1000 });
});
