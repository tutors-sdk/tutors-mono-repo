// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startLaterSession, startWithNoStoredPreferences } from "../../bdd/support/theme.ts";

vi.mock("../../../src/platform/runes/src/index.svelte.ts", () => import("../../bdd/support/runes-stub.ts"));
const { themeService } = await import("../../../src/ui/themes/src/services/themes.svelte.ts");

const snow = () => document.querySelectorAll<HTMLElement>(".festive-snow");
const flakes = () => [...document.querySelectorAll<HTMLElement>(".festive-snow > span")];
const values = (name: string) => flakes().map((flake) => Number.parseFloat(flake.style.getPropertyValue(name)));

beforeEach(() => {
  document.body.replaceChildren();
  startWithNoStoredPreferences(themeService);
});

describe("the festive theme's snow", () => {
  it("falls only while the student has the festive theme, and again the next time they visit", () => {
    expect(snow()).toHaveLength(0);
    themeService.setTheme("festive");
    expect(snow()).toHaveLength(1);
    themeService.setTheme("rose");
    expect(snow()).toHaveLength(0);
    themeService.setTheme("festive");
    document.body.replaceChildren();
    startLaterSession(themeService);
    expect(snow()).toHaveLength(1);
  });

  it("does not pile up when the student picks the theme they already have", () => {
    themeService.setTheme("festive");
    const falling = flakes().length;
    themeService.setTheme("festive");
    expect(snow()).toHaveLength(1);
    expect(flakes()).toHaveLength(falling);
  });

  it("is not read out by a screen reader", () => {
    themeService.setTheme("festive");
    expect(snow()[0].getAttribute("aria-hidden")).toBe("true");
    expect(snow()[0].textContent).toBe("");
  });

  it("covers the width of the page with small flakes that are all part of the way down when it appears", () => {
    themeService.setTheme("festive");
    const left = values("--flake-left").sort((a, b) => a - b);
    expect(left[0]).toBeGreaterThanOrEqual(0);
    expect(left.at(-1)).toBeLessThanOrEqual(100);
    // No bare strip wider than a tenth of the page.
    [0, ...left].forEach((from, i) => expect(([...left, 100][i]) - from).toBeLessThan(10));
    for (const size of values("--flake-size")) {
      expect(size).toBeGreaterThanOrEqual(4);
      expect(size).toBeLessThanOrEqual(11);
    }
    for (const opacity of values("--flake-opacity")) {
      expect(opacity).toBeGreaterThanOrEqual(0.45);
      expect(opacity).toBeLessThanOrEqual(0.9);
    }
    const durations = values("--flake-duration");
    values("--flake-delay").forEach((delay, i) => {
      expect(durations[i]).toBeGreaterThanOrEqual(12);
      expect(durations[i]).toBeLessThanOrEqual(22);
      expect(delay).toBeLessThanOrEqual(0);
      expect(-delay).toBeLessThanOrEqual(durations[i]);
    });
    const drifts = values("--flake-drift");
    expect(Math.min(...drifts)).toBeLessThan(0);
    expect(Math.max(...drifts)).toBeGreaterThan(0);
    drifts.forEach((drift) => expect(Math.abs(drift)).toBeLessThanOrEqual(30));
  });

  it("draws nearer flakes bigger, brighter and faster", () => {
    themeService.setTheme("festive");
    const bySize = values("--flake-size").map((size, i) => ({ size, opacity: values("--flake-opacity")[i], duration: values("--flake-duration")[i] })).sort((a, b) => a.size - b.size);
    expect(bySize.at(-1)!.opacity).toBeGreaterThan(bySize[0].opacity);
    expect(bySize.at(-1)!.duration).toBeLessThan(bySize[0].duration);
  });
});
