/**
 * Keep keyboard focus inside a container, for a modal, a dialog or an open menu (WCAG 2.4.3).
 *
 *   const release = trapFocus(dialog);
 *   // ... when the dialog closes:
 *   release();
 *
 * Tab on the last focusable element moves to the first, and Shift+Tab on the first moves to
 * the last. The focusable elements are found on each key press, so content that appears or
 * is disabled while the container is open is respected. A container with nothing focusable
 * keeps focus on itself. Elements inside `hidden` or `inert` subtrees are skipped.
 */
const FOCUSABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])"
].join(",");

/** The elements Tab can reach inside `container`, in document order. */
export function focusableElements(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest("[hidden], [inert]") && el.tabIndex >= 0);
}

/** Trap Tab and Shift+Tab inside `container`; returns a function that releases the trap. */
export function trapFocus(container: HTMLElement): () => void {
  function onKeydown(event: KeyboardEvent) {
    if (event.key !== "Tab") return;
    const elements = focusableElements(container);
    if (elements.length === 0) {
      event.preventDefault();
      container.focus();
      return;
    }
    const first = elements[0];
    const last = elements[elements.length - 1];
    const active = document.activeElement;
    const outside = !(active instanceof Node) || !container.contains(active);
    if (event.shiftKey && (active === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  }
  container.addEventListener("keydown", onKeydown);
  return () => container.removeEventListener("keydown", onKeydown);
}
