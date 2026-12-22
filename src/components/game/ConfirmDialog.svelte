<!-- src/components/game/ConfirmDialog.svelte -->
<!-- Blocking yes/no dialog; the slot is the body text. Mount it to open it. -->
<script>
  import { createEventDispatcher } from 'svelte';
  import { trapFocus } from '../../lib/a11y.js';

  export let title;
  export let confirmLabel;

  const dispatch = createEventDispatcher();
  const cancel = () => dispatch('cancel');

  function onKey(e) {
    if (e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    cancel();
  }
</script>

<!-- Capture: Escape belongs to this dialog, not to the sheet underneath. -->
<svelte:window on:keydown|capture={onKey} />

<!-- Backdrop is its own <button> so the "click outside to dismiss" gesture is
     keyboard-reachable and screen-reader-announced. -->
<button type="button" class="confirm-backdrop" aria-label="Cancel" on:click={cancel}></button>
<div
  class="confirm-card"
  role="dialog"
  aria-modal="true"
  aria-label={title}
  tabindex="-1"
  use:trapFocus={true}
>
  <h3 class="confirm-title">{title}</h3>
  <p class="confirm-body"><slot /></p>
  <div class="confirm-actions">
    <button type="button" class="ghost" on:click={cancel}>Cancel</button>
    <button type="button" class="cta" on:click={() => dispatch('confirm')}>{confirmLabel}</button>
  </div>
</div>

<style>
  /* Own dialog rather than Sheet.svelte because
     Sheet is a slide-up panel (semantics: secondary surface) while this is
     a blocking yes/no dialog that must center over the view. */
  .confirm-backdrop {
    position: fixed;
    inset: 0;
    z-index: 70;
    background: rgba(5, 5, 5, 0.78);
    /* Reset native <button> chrome — we use the button only for its built-in
       click/keyboard semantics, not its visual identity. */
    border: 0;
    padding: 0;
    margin: 0;
    cursor: pointer;
    appearance: none;
    animation: confirm-fade 160ms ease-out;
  }
  .confirm-card {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 71;
    width: min(420px, calc(100% - 32px));
    display: grid;
    gap: 14px;
    padding: 22px;
    background: #050505;
    border: 3px solid #fff;
    box-shadow: 8px 8px 0 var(--bug-yellow);
    outline: none;
  }
  .confirm-title {
    margin: 0;
    font-family: 'Anton', sans-serif;
    font-size: clamp(22px, 4vw, 28px);
    letter-spacing: 3px;
    text-transform: uppercase;
    color: var(--bug-yellow);
  }
  .confirm-body {
    margin: 0;
    font-family: 'VT323', monospace;
    font-size: 18px;
    letter-spacing: 1px;
    color: rgba(255, 255, 255, 0.85);
  }
  .confirm-actions {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    margin-top: 4px;
  }
  @keyframes confirm-fade {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .confirm-backdrop {
      animation: none;
    }
  }

  .cta {
    flex: 1 1 auto;
    min-width: 140px;
    min-height: 52px;
    padding: 0 24px;
    font-family: 'Anton', sans-serif;
    font-size: clamp(18px, 3vw, 22px);
    letter-spacing: 3px;
    text-transform: uppercase;
    color: #050505;
    background: var(--accent-2);
    border: 3px solid #050505;
    cursor: pointer;
    box-shadow: 5px 5px 0 #050505;
    transition:
      transform 0.1s ease,
      box-shadow 0.1s ease;
  }
  .cta:hover {
    box-shadow: 8px 8px 0 #050505;
    transform: translate(-2px, -2px);
  }
  .cta:active {
    transform: translate(3px, 3px);
    box-shadow: 0 0 0 #050505;
  }

  .ghost {
    flex: 1 1 auto;
    min-width: 140px;
    min-height: 52px;
    padding: 0 20px;
    font-family: 'Anton', sans-serif;
    font-size: clamp(16px, 2.4vw, 20px);
    letter-spacing: 3px;
    text-transform: uppercase;
    color: #fff;
    background: transparent;
    border: 3px solid #fff;
    cursor: pointer;
    transition:
      transform 0.1s ease,
      box-shadow 0.1s ease,
      color 0.12s ease,
      border-color 0.12s ease;
  }
  .ghost:hover {
    color: var(--accent);
    border-color: var(--accent);
    box-shadow: 5px 5px 0 var(--accent);
    transform: translate(-2px, -2px);
  }
  .ghost:active {
    transform: translate(2px, 2px);
    box-shadow: 0 0 0 var(--accent);
  }
</style>
