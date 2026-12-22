import { test, expect, tvPlayer, startRound } from './support/fixtures.js';

// Record what a page receives over its data channels, before the app reads it.
const recordMessages = () => {
  window.__received = [];
  const Native = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Native {
    createDataChannel(...args) {
      const channel = super.createDataChannel(...args);
      channel.addEventListener('message', async ({ data }) => {
        window.__received.push(
          new TextDecoder().decode(data.arrayBuffer ? await data.arrayBuffer() : data),
        );
      });
      return channel;
    }
  };
};

test('a removed player is told so and cannot rejoin', async ({ room: { tv }, joinPhone }) => {
  const kim = await joinPhone('Kim');
  await tvPlayer(tv, 'Kim')
    .getByRole('button', { name: /remove player/i })
    .tap();
  await expect(kim.getByRole('alert')).toContainText('You were removed');
  await kim.reload();
  await expect(kim.getByRole('alert')).toContainText('You were removed', { timeout: 15_000 });
  await expect(tv.locator('.players li')).toHaveCount(0);
});

test('joining mid-round does not reveal the track', async ({
  room: { tv, code },
  device,
  joinPhone,
}) => {
  await joinPhone('Kim');
  await startRound(tv);
  const late = await device('iPhone 13');
  await late.addInitScript(recordMessages);
  await late.goto(`/?join=${code}`);
  await expect(late.getByRole('slider', { name: 'Year' })).toBeVisible({ timeout: 15_000 });

  const received = (await late.evaluate(() => window.__received)).join('\n');
  expect(received).toContain('"welcome"');
  expect(received).not.toMatch(/video_id|artist|title/);
});

test('a second tab with the same identity gets a clear message', async ({ room, joinPhone }) => {
  const kim = await joinPhone('Kim');
  const second = await kim.context().newPage();
  await second.goto(`/?join=${room.code}`);
  await expect(second.getByRole('alert')).toContainText('Already open on this phone', {
    timeout: 15_000,
  });
  await expect(kim.locator('.badge')).toHaveText(/connected/i);
});
