import { defineConfig, devices } from '@playwright/test';

// Hermetic E2E: a local PeerJS broker plus a production build pointed at it, on
// their own ports. A build rather than the dev server, because that may reload
// pages on its own in the middle of a test.
// Requires a one-time browser install:  npx playwright install chromium
const APP_PORT = 5174;
const PEER_PORT = 9100;
const OUT_DIR = 'node_modules/.cache/e2e-dist';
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
    serviceWorkers: 'block',
    // The start screen's power-on animation moves the button away under a tap.
    contextOptions: { reducedMotion: 'reduce' },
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
      command: `npx vite build --outDir ${OUT_DIR} && npx vite preview --outDir ${OUT_DIR} --port ${APP_PORT} --strictPort`,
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
