import { test, expect, tvPlayer } from './support/fixtures.js';

test('phone reopens the join link and keeps its identity', async ({
  room: { tv, code },
  joinPhone,
}) => {
  const first = await joinPhone('Kim');
  const context = first.context();
  await first.close();

  // Same context, so localStorage (vktrs:player) survives.
  const again = await context.newPage();
  await again.goto(`/?join=${code}`);
  await expect(again.locator('header strong')).toHaveText('Kim');
  await expect(again.locator('.badge')).toHaveText(/connected/i);

  // The slot is reclaimed, not duplicated.
  await expect(tv.locator('.players li')).toHaveCount(1);
  await expect(tvPlayer(tv, 'Kim')).not.toHaveClass(/offline/);
});
