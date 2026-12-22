import { afterEach, expect, it, vi } from "vitest";
import { cubicOut } from "svelte/easing";

const settings = vi.hoisted(() => ({ reduced: { value: false }, delay: { value: 200 } }));
vi.mock("../../../src/ui/accessibility/src/index.ts", () => ({ prefersReducedMotion: settings.reduced }));
vi.mock("../../../src/platform/runes/src/index.svelte.ts", () => ({ animationDelay: settings.delay }));
const { scaleTransition, slideFromRight } = await import("../../../src/ui/primitives/src/utils/animations.ts");

afterEach(() => { settings.reduced.value = false; settings.delay.value = 200; });

it("a card grows into place over the shared animation time", () => {
  expect({ ...scaleTransition }).toEqual({ duration: 200, start: 0.4, easing: cubicOut });
  settings.delay.value = 50;
  expect(scaleTransition.duration).toBe(50);
});

it("a panel slides in after the one before it has slid out", () => {
  expect(slideFromRight.out).toEqual({ x: 200, duration: 200 });
  expect(slideFromRight.in).toEqual({ x: 200, duration: 200, delay: 200 });
});

it("nothing moves for a student who asks for reduced motion, even when they ask while the page is open", () => {
  settings.reduced.value = true;
  expect(scaleTransition).toMatchObject({ duration: 0, start: 1 });
  expect(slideFromRight.in).toEqual({ x: 0, duration: 0, delay: 0 });
  expect(slideFromRight.out).toEqual({ x: 0, duration: 0 });
});
