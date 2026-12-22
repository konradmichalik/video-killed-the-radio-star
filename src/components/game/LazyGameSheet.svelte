<!-- src/components/game/LazyGameSheet.svelte -->
<!--
  Lazy wrapper around GameSheet so its UI (and qrcode, which it pulls in) stays
  out of the main entry.
-->
<script>
  let { open = false, onclose } = $props();

  // Start the import as soon as this wrapper is mounted. The parent only
  // mounts us when the user has actually opened the game or a session is
  // active. (Phone mode renders PhoneShell directly, never this sheet.)
  const loader = import('./GameSheet.svelte');
</script>

{#await loader then m}
  <m.default {open} {onclose} />
{/await}
