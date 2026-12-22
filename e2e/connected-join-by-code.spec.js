import { test, expect } from './support/fixtures.js';

test('joins by typing the code on the start screen, in lower case', async ({
  room: { code },
  device,
}) => {
  const phone = await device('iPhone 13');
  await phone.goto('/');
  await phone.getByLabel(/join a game/i).fill(code.toLowerCase());
  await phone.getByRole('button', { name: 'Join' }).tap();
  await expect(phone.locator('.room-code')).toHaveText(code);
  await expect(phone.locator('.badge')).toHaveText(/connected/i, { timeout: 15_000 });
});

test('a mistyped link says so and offers the code field', async ({ room: { code }, device }) => {
  const phone = await device('iPhone 13');
  await phone.goto(`/?join=${code.slice(0, 3)}`);
  await expect(phone.getByRole('alert')).toContainText('Room not found');
  await phone.getByLabel(/enter the code again/i).fill(code);
  await phone.getByRole('button', { name: 'Join' }).tap();
  await expect(phone.locator('.badge')).toHaveText(/connected/i, { timeout: 15_000 });
});
