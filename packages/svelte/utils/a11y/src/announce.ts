/**
 * Tell screen reader users about a change they cannot see, such as "Saved" or "3 results"
 * (WCAG 4.1.3, status messages).
 *
 *   announce("Lab step saved");
 *   announce("Your session has expired", "assertive");
 *
 * One visually hidden live region per politeness is added to the page on first use and kept,
 * because screen readers only read changes to a region that already exists. The text is
 * cleared and set on the next frame, so the same message twice is read twice.
 */
export type Politeness = "polite" | "assertive";

const HIDDEN = "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0";

/** The live region `announce` writes to for `politeness`, created on first use. */
export function liveRegion(politeness: Politeness = "polite"): HTMLElement {
  const id = `tutors-live-region-${politeness}`;
  const existing = document.getElementById(id);
  if (existing) return existing;
  const region = document.createElement("div");
  region.id = id;
  region.setAttribute("role", politeness === "assertive" ? "alert" : "status");
  region.setAttribute("aria-live", politeness);
  region.setAttribute("aria-atomic", "true");
  region.style.cssText = HIDDEN;
  document.body.appendChild(region);
  return region;
}

/** Announce `message` to screen readers; does nothing outside a browser. */
export function announce(message: string, politeness: Politeness = "polite"): void {
  if (typeof document === "undefined") return;
  const region = liveRegion(politeness);
  region.textContent = "";
  requestAnimationFrame(() => {
    region.textContent = message;
  });
}
