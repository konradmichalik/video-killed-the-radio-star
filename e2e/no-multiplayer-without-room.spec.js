import { test, expect } from './support/fixtures.js';

test('app does not contact the peerjs broker on initial load', async ({ page }) => {
  const brokerRequests = [];
  page.on('request', (req) => {
    if (req.url().includes('/peerjs/id')) brokerRequests.push(req.url());
  });
  page.on('websocket', (ws) => {
    if (ws.url().includes('/peerjs?')) brokerRequests.push(ws.url());
  });
  await page.goto('/');
  await page.waitForTimeout(1500);
  expect(brokerRequests).toEqual([]);
});
