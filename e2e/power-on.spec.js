import { test, expect } from './support/fixtures.js';

const powerOn = async (page) => {
  await page.goto('/');
  await page.getByRole('button', { name: /turn on tv/i }).tap();
  await expect(page.locator('#touch-overlay')).toBeAttached();
};

test('the channel starts even if the TV is on before the catalogue', async ({ page }) => {
  let deliver;
  const held = new Promise((resolve) => (deliver = resolve));
  await page.route('**/videos.json', async (route) => {
    await held;
    await route.continue();
  });
  await powerOn(page);
  await page.waitForTimeout(500);
  deliver();
  await expect.poll(() => page.evaluate(() => window.__yt?.ids.length ?? 0)).toBeGreaterThan(0);
});

test('a missing catalogue is reported, also after power-on', async ({ page }) => {
  await page.route('**/videos.json', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fulfill({ status: 500 });
  });
  await powerOn(page);
  await expect(page.getByText(/could not load the channel data/i)).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByText(/could not load the channel data/i)).toBeVisible();
});
