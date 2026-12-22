import { test, expect, guide, swipeUp } from './support/fixtures.js';

test('start screen renders and turns the TV on', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('TURN ON TV')).toBeVisible();
  await page.getByRole('button', { name: /turn on tv/i }).tap();
  // start screen should be gone, the touch overlay should now exist
  await expect(page.locator('#touch-overlay')).toBeAttached();
});

test('swipe up opens the TV Guide', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /turn on tv/i }).tap();
  await swipeUp(page);
  await expect(guide(page)).toBeVisible();
});

test('tap on the guide backdrop closes it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /turn on tv/i }).tap();
  await swipeUp(page);
  await expect(guide(page)).toBeVisible();
  // tap the dimmed backdrop near the top, outside the bottom sheet
  await page.mouse.click(20, 20);
  await expect(guide(page)).toHaveCount(0);
});
