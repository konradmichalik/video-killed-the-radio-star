import './app.css';
import { mount } from 'svelte';
import { get } from 'svelte/store';
import { registerSW } from 'virtual:pwa-register';
import App from './App.svelte';
import { installPromptEvent, started } from './lib/stores.js';

const app = mount(App, { target: document.body });

// Capture Chrome's PWA install prompt so the InstallHint can offer a real
// "Install" button on Android. The event fires once per page load when the
// site meets the install criteria; we preventDefault so Chrome doesn't show
// its own mini-infobar and instead let the user trigger .prompt() on click.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPromptEvent.set(e);
});
// Clear the captured event once the app is actually installed so the hint
// goes away even if the user never tapped Dismiss.
window.addEventListener('appinstalled', () => {
  installPromptEvent.set(null);
});

// A deploy happened since the last visit: switch to the new version right away,
// but only while nothing is running. With the TV on, the update stays waiting
// and is picked up on the next start — a reload would drop the channel and close
// an open game room. (Phones never set `started`; they reload and rejoin, so
// they always speak the same protocol version as a freshly started TV.)
const updateApp = registerSW({
  onNeedRefresh() {
    if (!get(started)) updateApp(true);
  },
});

export default app;
