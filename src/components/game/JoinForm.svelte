<!-- src/components/game/JoinForm.svelte -->
<!-- Join a room by typing its code. A plain GET form: submitting it opens the
     same ?join=CODE link that the QR code contains. -->
<script>
  import { ROOM_ID_LENGTH } from '../../lib/multiplayer/room.js';

  let { label = 'Join a game with a code' } = $props();
</script>

<form class="join" method="get" action={import.meta.env.BASE_URL}>
  <label for="join-code">{label}</label>
  <span class="row">
    <input
      id="join-code"
      name="join"
      required
      minlength={ROOM_ID_LENGTH}
      maxlength={ROOM_ID_LENGTH}
      placeholder={'·'.repeat(ROOM_ID_LENGTH)}
      autocomplete="off"
      autocapitalize="characters"
      autocorrect="off"
      spellcheck="false"
    />
    <button type="submit">Join</button>
  </span>
</form>

<style>
  .join {
    display: inline-grid;
    gap: 8px;
    font-family: 'VT323', monospace;
    font-size: 18px;
    letter-spacing: 1px;
    color: rgba(255, 255, 255, 0.7);
  }
  .row {
    display: flex;
    gap: 10px;
  }
  input,
  button {
    min-height: 44px;
    font-family: 'Anton', sans-serif;
    font-size: 20px;
    letter-spacing: 3px;
    text-transform: uppercase;
    border: 2px solid #fff;
    border-radius: 0;
  }
  input {
    width: 6em;
    padding: 0 8px;
    text-align: center;
    color: var(--bug-yellow);
    background: #050505;
  }
  button {
    padding: 0 16px;
    color: #fff;
    background: transparent;
    cursor: pointer;
  }
  button:hover {
    color: var(--accent-2);
    border-color: var(--accent-2);
  }
</style>
