// Small accessibility helpers as Svelte attachments.

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Focus trap for a dialog/sheet: `{@attach isOpen && trapFocus}`.
 * Moves focus into the node (which should have tabindex="-1") and cycles Tab
 * within it. When detached, focus returns to where it was.
 */
export function trapFocus(node) {
  const previous = document.activeElement;

  const visibleFocusables = () =>
    Array.from(node.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null);

  function onKey(e) {
    if (e.key !== 'Tab') return;
    const f = visibleFocusables();
    if (!f.length) {
      e.preventDefault();
      node.focus();
      return;
    }
    const first = f[0];
    const last = f[f.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === node)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  node.addEventListener('keydown', onKey);
  const target = node.querySelector('[data-autofocus]') || node;
  requestAnimationFrame(() => target.focus());

  return () => {
    node.removeEventListener('keydown', onKey);
    // After the current update: what is behind the dialog is inert until then,
    // and inert elements can't take focus.
    queueMicrotask(() => previous?.focus?.());
  };
}

/** Move focus to the node once it mounts. `{@attach focusOnMount}`. */
export function focusOnMount(node) {
  requestAnimationFrame(() => node.focus && node.focus());
}
