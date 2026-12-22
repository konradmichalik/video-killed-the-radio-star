import { test, expect, gameSheet, openGameSheet, setBroker, swipeUp } from './support/fixtures.js';

test('Connected mode recovers once the broker is back', async ({ device }) => {
  const tv = await device('iPad (gen 7) landscape');
  await setBroker(tv, false);
  await openGameSheet(tv);
  await expect(tv.getByRole('button', { name: /broker offline/i })).toBeVisible();

  await setBroker(tv, true);
  await gameSheet(tv).getByRole('button', { name: 'Close' }).tap();
  await swipeUp(tv);
  await tv.getByRole('button', { name: /^game mode$/i }).tap();
  await tv.getByRole('button', { name: /open room/i }).tap();
  await expect(tv.locator('.room-meta .badge')).toHaveText(/connected/i);
});
