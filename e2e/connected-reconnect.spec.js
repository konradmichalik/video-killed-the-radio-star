import {
  test,
  expect,
  tvPlayer,
  startRound,
  guess,
  setBroker,
  dropLinks,
} from './support/fixtures.js';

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

test('losing only the broker does not interrupt the game', async ({ room: { tv }, joinPhone }) => {
  const kim = await joinPhone('Kim');
  await setBroker(kim, false);
  await startRound(tv);
  await guess(kim, 1990);
  await expect(tv.locator('.subs-count')).toHaveText('1/1');
  await expect(kim.locator('.badge')).toHaveText(/connected/i);
});

test('a guess made while offline arrives after the phone reconnects', async ({
  room: { tv },
  joinPhone,
}) => {
  const kim = await joinPhone('Kim');
  await startRound(tv);
  await expect(kim.getByRole('slider', { name: 'Year' })).toBeVisible();

  await setBroker(kim, false);
  await dropLinks(tv);
  await expect(kim.locator('.banner')).toHaveText(/reconnecting/i);
  await guess(kim, 1990);
  await expect(kim.locator('.msg.locked')).toHaveText(/will be sent/i);

  await setBroker(kim, true);
  await expect(tv.locator('.subs-count')).toHaveText('1/1', { timeout: 20_000 });
  await expect(kim.locator('.msg.locked')).toHaveText(/locked in: 1990/i);
  await expect(kim.locator('.banner')).toHaveCount(0);
});

test('phone reports a vanished room instead of reconnecting forever', async ({
  room: { tv },
  joinPhone,
}) => {
  const kim = await joinPhone('Kim');
  await startRound(tv);
  await tv.reload();
  // Three retries with backoff; the broker takes ~5 s to report an unknown id.
  await expect(kim.getByRole('alert')).toContainText('Room not found', { timeout: 45_000 });
  await expect(kim.getByRole('button', { name: /try again/i })).toBeVisible();
});

test('final scoreboard stays up after the host closes the room', async ({
  room: { tv },
  joinPhone,
}) => {
  const kim = await joinPhone('Kim');
  await tv.getByRole('tab', { name: /^game$/i }).tap();
  await tv.getByRole('button', { name: /end game/i }).tap();
  await tv.getByRole('button', { name: 'Close room' }).tap();
  await kim.waitForTimeout(3000); // longer than the first reconnect delay
  await expect(kim.getByText('Final scoreboard')).toBeVisible();
  await expect(kim.locator('.banner')).toHaveCount(0);
});

test('a room accepts new phones again after a broker outage', async ({
  room: { tv },
  joinPhone,
}) => {
  const badge = tv.locator('.room-meta .badge');
  await setBroker(tv, false);
  await expect(badge).toHaveText(/reconnecting/i);
  await tv.waitForTimeout(3000);
  await setBroker(tv, true);
  await expect(badge).toHaveText(/connected/i, { timeout: 15_000 });
  await joinPhone('Kim');
});
