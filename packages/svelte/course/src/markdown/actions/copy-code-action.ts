/**
 * The code a copy button copies: the block as shown, less any line marked removed (Rule 0828),
 * so a diff copies as the code after the change. Line numbers are CSS, never text.
 */
export function codeToCopy(code: HTMLElement): string {
  if (!code.querySelector(".line.diff.remove")) return code.innerText;
  const clone = code.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(".line.diff.remove").forEach((line) => {
    // Shiki separates lines with a newline text node: drop the one after the removed line too.
    if (line.nextSibling?.nodeType === 3 && line.nextSibling.textContent === "\n") line.nextSibling.remove();
    line.remove();
  });
  return clone.textContent ?? "";
}

/** Copy controls are emitted by the markdown renderer, then sanitized before mounting. */
export function copyCode(node: HTMLElement) {
  function labelButtons() {
    node.querySelectorAll<HTMLButtonElement>('button.copy:not([aria-label])').forEach(button => {
      button.type = "button";
      button.setAttribute("aria-label", "Copy code");
      button.title = "Copy code";
    });
  }
  labelButtons();
  const observer = new MutationObserver(labelButtons);
  observer.observe(node, { childList: true, subtree: true });

  async function handleClick(event: MouseEvent) {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button.copy");
    const code = button?.closest("pre")?.querySelector("code");
    if (!button || !code) return;
    try {
      await navigator.clipboard.writeText(codeToCopy(code));
      button.classList.add("copied");
      button.setAttribute("aria-label", "Code copied");
      setTimeout(() => {
        button.classList.remove("copied");
        button.setAttribute("aria-label", "Copy code");
      }, 2000);
    } catch {
      button.setAttribute("aria-label", "Copy failed. Select and copy the code manually.");
    }
  }
  node.addEventListener("click", handleClick);
  return { destroy() { observer.disconnect(); node.removeEventListener("click", handleClick); } };
}
