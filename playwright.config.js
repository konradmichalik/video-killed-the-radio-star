import { defineConfig, devices } from '@playwright/test';

// Hermetic E2E: a local PeerJS broker plus a Vite dev server pointed at it, on
// their own ports so a regular `npm run dev` is never reused by accident.
// Requires a one-time browser install:  npx playwright install chromium
const APP_PORT = 5174;
const PEER_PORT = 9100;
const CONNECTED = /connected-.*\.spec\.js/;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  // The connected specs run several WebRTC pages each and wait on real timers.
  workers: process.env.CI ? 2 : undefined,
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    hasTouch: true,
    trace: 'retain-on-failure',
    // mDNS-masked host candidates resolve slowly or not at all in containers.
    launchOptions: { args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] },
  },
  webServer: [
    {
      command: 'node e2e/support/broker.js',
      url: `http://127.0.0.1:${PEER_PORT}/peerjs/id`,
      env: { PEER_PORT: String(PEER_PORT) },
    },
    {
      command: `npx vite --port ${APP_PORT} --strictPort`,
      url: `http://localhost:${APP_PORT}`,
      env: {
        VITE_PEER_HOST: '127.0.0.1',
        VITE_PEER_PORT: String(PEER_PORT),
        VITE_PEER_SECURE: 'false',
      },
    },
  ],
  projects: [
    {
      name: 'iphone',
      testIgnore: CONNECTED,
      use: { ...devices['iPhone 13'], browserName: 'chromium' },
    },
    {
      name: 'ipad',
      testIgnore: CONNECTED,
      use: { ...devices['iPad (gen 7) landscape'], browserName: 'chromium' },
    },
    { name: 'connected', testMatch: CONNECTED, use: { browserName: 'chromium' } },
  ],
});
