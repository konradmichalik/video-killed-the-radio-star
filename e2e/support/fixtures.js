import { test as base, expect, devices } from '@playwright/test';

export { expect };

// Minimal stand-in for the YouTube IFrame API: "plays" a playlist without any
// network. Exposed as window.__yt so specs can move time or end a track.
function fakeYouTube() {
  class Player {
    constructor(_node, { events }) {
      Object.assign(this, { events, ids: [], i: 0, state: -1, muted: false });
      Object.assign(this, { duration: 200, time: 10 });
      window.__yt = this;
      setTimeout(() => events.onReady({ target: this }), 20);
    }
    start(i) {
      this.i = (i + this.ids.length) % this.ids.length;
      this.time = 10;
      this.playVideo();
    }
    loadPlaylist(ids, i = 0) {
      this.ids = ids;
      this.start(i);
    }
    playVideo() {
      this.state = 1;
      setTimeout(() => this.events.onStateChange({ data: 1 }), 20);
    }
    pauseVideo() {
      this.state = 2;
      this.events.onStateChange({ data: 2 });
    }
    nextVideo = () => this.start(this.i + 1);
    previousVideo = () => this.start(this.i - 1);
    seekTo = (s) => (this.time = s);
    getCurrentTime = () => this.time;
    getDuration = () => this.duration;
    getPlayerState = () => this.state;
    getPlaylistIndex = () => this.i;
    getVideoData = () => ({ video_id: this.ids[this.i] });
    setLoop() {}
    unloadModule() {}
    mute = () => (this.muted = true);
    unMute = () => (this.muted = false);
    isMuted = () => this.muted;
  }
  window.YT = { Player, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 } };
  window.onYouTubeIframeAPIReady();
}

async function stubExternals(context) {
  await context.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: `(${fakeYouTube})()` }),
  );
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
}

// Per-page switch for the signaling link: sockets are proxied to the local
// broker, so a spec can cut them and refuse new ones without a server restart.
async function proxyBroker(context) {
  const broker = { up: true, sockets: new Set() };
  await context.routeWebSocket(/\/peerjs\?/, (ws) => {
    if (!broker.up) return ws.close();
    broker.sockets.add({ ws, server: ws.connectToServer() });
  });
  await context.route(/\/peerjs\/id/, (route) => (broker.up ? route.continue() : route.abort()));
  return broker;
}
const brokers = new WeakMap();

/** Cut the page's broker connection; `up: false` keeps it down until restored. */
export async function setBroker(page, up) {
  const broker = brokers.get(page);
  broker.up = up;
  if (up) return;
  for (const { ws, server } of broker.sockets) {
    await server.close();
    await ws.close();
  }
  broker.sockets.clear();
}

// Remember peer connections so a spec can kill the P2P link to a phone.
const trackPeerConnections = () => {
  const Native = window.RTCPeerConnection;
  window.__pcs = [];
  window.RTCPeerConnection = class extends Native {
    constructor(...args) {
      super(...args);
      window.__pcs.push(this);
    }
  };
};

/** Drop every P2P link of the given page (Wi-Fi loss, seen from the other side). */
export const dropLinks = (page) => page.evaluate(() => window.__pcs.forEach((pc) => pc.close()));

/** Swipe up on the touch overlay — the gesture that opens the TV Guide. */
export async function swipeUp(page) {
  const { width, height } = page.viewportSize();
  await page.locator('#touch-overlay').evaluate(
    (el, [x, from, to]) => {
      const fire = (type, clientY) =>
        el.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 1,
            isPrimary: true,
            clientX: x,
            clientY,
            bubbles: true,
          }),
        );
      fire('pointerdown', from);
      fire('pointerup', to);
    },
    [width / 2, height * 0.7, height * 0.2],
  );
}

// Closed sheets stay mounted (inert), so scope to the open one.
const openSheet = (page) => page.locator('.sheet-root.open');
export const guide = (page) => openSheet(page).getByRole('dialog', { name: /^tv guide/i });
export const gameSheet = (page) => openSheet(page).getByRole('dialog', { name: /^game mode/i });

/** Power on the TV and open the GAME MODE sheet. */
export async function openGameSheet(page) {
  await page.goto('/');
  await page.getByRole('button', { name: /turn on tv/i }).tap();
  await swipeUp(page);
  await expect(guide(page)).toBeVisible();
  await page.getByRole('button', { name: /^game mode$/i }).tap();
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await stubExternals(context);
    await use(context);
  },

  // Factory for isolated devices (own localStorage). Uncaught page errors fail
  // the test: a crashed handler is how multiplayer bugs tend to show up.
  device: async ({ browser }, use) => {
    const contexts = [];
    const errors = [];
    await use(async (descriptor) => {
      const context = await browser.newContext({
        ...devices[descriptor],
        serviceWorkers: 'block',
        reducedMotion: 'reduce',
      });
      contexts.push(context);
      await stubExternals(context);
      await context.addInitScript(trackPeerConnections);
      const broker = await proxyBroker(context);
      const page = await context.newPage();
      brokers.set(page, broker);
      page.on('pageerror', (e) => errors.push(e.message));
      return page;
    });
    await Promise.all(contexts.map((c) => c.close()));
    expect(errors, 'uncaught page errors').toEqual([]);
  },

  /** TV with an open Connected room: `{ tv, code }`. */
  room: async ({ device }, use) => {
    const tv = await device('iPad (gen 7) landscape');
    await openGameSheet(tv);
    await tv.getByRole('button', { name: /open room/i }).tap();
    await expect(tv.locator('.room-meta .badge')).toHaveText(/connected/i);
    await use({ tv, code: (await tv.locator('.code').innerText()).trim() });
  },

  /** Joins the open room from a fresh phone and waits until the TV lists it. */
  joinPhone: async ({ device, room }, use) => {
    await use(async (name) => {
      const phone = await device('iPhone 13');
      await phone.goto(`/?join=${room.code}`);
      await expect(phone.locator('.badge')).toHaveText(/connected/i, { timeout: 15_000 });
      await phone.getByPlaceholder(/your name/i).fill(name);
      await phone.getByRole('button', { name: /^save$/i }).tap();
      await expect(tvPlayer(room.tv, name)).toBeAttached();
      return phone;
    });
  },
});

// The player shows up in the ROOM tab list or, during a round, the scoreboard.
export const tvPlayer = (tv, name) =>
  tv.locator('.players li, .scoreboard li').filter({ hasText: name });

export async function startRound(tv) {
  await tv.getByRole('tab', { name: /^game$/i }).tap();
  await tv.getByRole('button', { name: /start round/i }).tap();
}

export async function guess(phone, year) {
  await phone.getByRole('slider', { name: 'Year' }).fill(String(year));
  await phone.getByRole('button', { name: /lock it in/i }).tap();
}
