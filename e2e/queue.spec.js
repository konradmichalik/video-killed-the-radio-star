import { test, expect, guide, swipeUp } from './support/fixtures.js';

const queue = (page) => page.locator('.sheet-root.open').getByRole('dialog', { name: /^queue/i });

const powerOn = async (page) => {
  await page.goto('/');
  await page.getByRole('button', { name: /turn on tv/i }).tap();
  await expect(page.locator('#touch-overlay')).toBeAttached();
  // The player loads its playlist a moment later; skipping before that is lost.
  await expect.poll(() => page.evaluate(() => window.__yt?.ids.length)).toBeGreaterThan(0);
};

test('starts at the current track and shows the rest on demand', async ({ page }) => {
  await powerOn(page);
  await page.evaluate(() => {
    window.__yt.nextVideo();
    window.__yt.nextVideo();
  });
  await expect.poll(() => page.evaluate(() => window.__yt.i)).toBe(2);
  await page.waitForTimeout(200);
  await page.keyboard.press('q');
  const rows = queue(page).locator('.row');
  await expect(rows).toHaveCount(101);
  await expect(rows.first()).toHaveClass(/now/);

  // Reordering works on the real positions, not on the visible slice.
  const second = await rows.nth(1).locator('.meta').innerText();
  await rows.nth(1).getByRole('button', { name: 'Move down' }).tap();
  expect(await rows.nth(2).locator('.meta').innerText()).toBe(second);
  await expect(rows.nth(2).locator('.pos')).toHaveText('5');

  await queue(page)
    .getByRole('button', { name: /show all/i })
    .tap();
  await expect(rows.nth(2)).toHaveClass(/now/);
  expect(await rows.count()).toBeGreaterThan(1000);
});

test('removing a track found via search keeps the favourites', async ({ page }) => {
  await page.goto('/');
  const favourites = () => page.evaluate(() => JSON.parse(localStorage['vktrs-favorites']).length);
  await page.evaluate(async () => {
    const all = await (await fetch('/videos.json')).json();
    localStorage['vktrs-favorites'] = JSON.stringify(all.slice(0, 5).map((v) => v.video_id));
  });
  await powerOn(page);
  await swipeUp(page);
  await guide(page)
    .getByRole('button', { name: /channels/i })
    .tap();
  await guide(page)
    .getByRole('button', { name: /favorites/i })
    .tap();
  await expect(guide(page)).toHaveCount(0);

  await swipeUp(page);
  await guide(page).getByRole('button', { name: 'Search tracks' }).tap();
  await page.getByRole('combobox').fill('Bill Haley');
  await page.getByRole('combobox').press('Enter');
  await expect(page.locator('.sheet-root.open')).toHaveCount(0);

  await swipeUp(page);
  await guide(page).getByRole('button', { name: 'View queue' }).tap();
  await expect(queue(page).locator('.count')).toHaveText(/1\d{3} tracks/);
  await queue(page).getByRole('button', { name: 'Remove' }).first().tap();
  expect(await favourites()).toBe(5);
});
