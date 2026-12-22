/**
 * The festive theme's snow: plain elements that styles/festive.css draws and animates, behind the page's content and
 * not at all for a student whose device asks for reduced motion.
 */

const FLAKES = 70;

/** Spreads the flakes evenly but without a visible pattern, and the same way on every visit. */
const scatter = (index: number, step: number) => (index * step) % 1;

export function startSnow(): void {
  if (document.querySelector(".festive-snow")) return;
  const snow = document.createElement("div");
  snow.className = "festive-snow";
  snow.setAttribute("aria-hidden", "true");
  for (let i = 1; i <= FLAKES; i++) {
    const flake = document.createElement("span");
    const near = scatter(i, 0.7549);
    const duration = 22 - near * 10;
    flake.style.setProperty("--flake-left", `${(scatter(i, 0.618) * 100).toFixed(1)}%`);
    flake.style.setProperty("--flake-size", `${(4 + near * 7).toFixed(1)}px`);
    flake.style.setProperty("--flake-opacity", (0.45 + near * 0.45).toFixed(2));
    flake.style.setProperty("--flake-duration", `${duration.toFixed(1)}s`);
    // A negative delay starts each flake part of the way down, so the snow is already falling when it appears.
    flake.style.setProperty("--flake-delay", `-${(scatter(i, 0.5698) * duration).toFixed(1)}s`);
    flake.style.setProperty("--flake-drift", `${(scatter(i, 0.4142) * 60 - 30).toFixed(0)}px`);
    snow.append(flake);
  }
  document.body.append(snow);
}

export function stopSnow(): void {
  document.querySelector(".festive-snow")?.remove();
}
