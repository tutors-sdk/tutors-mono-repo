// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { focusableElements, trapFocus } from "../../../packages/adapters/driving/a11y/src/focus-trap.ts";
import { announce, liveRegion } from "../../../packages/adapters/driving/a11y/src/announce.ts";

/** Press Tab (or Shift+Tab) on whatever has focus; returns whether the trap took the key. */
function tab(container: HTMLElement, shiftKey = false): boolean {
  const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
  container.dispatchEvent(event);
  return event.defaultPrevented;
}

function dialog(html: string): HTMLElement {
  const container = document.createElement("div");
  container.tabIndex = -1;
  container.innerHTML = html;
  document.body.appendChild(container);
  return container;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("trapFocus", () => {
  it("moves Tab on the last focusable element to the first", () => {
    const box = dialog(`<button id="a">A</button><a id="b" href="#">B</a><input id="c" />`);
    trapFocus(box);
    box.querySelector<HTMLElement>("#c")!.focus();
    expect(tab(box)).toBe(true);
    expect(document.activeElement?.id).toBe("a");
  });

  it("moves Shift+Tab on the first focusable element to the last", () => {
    const box = dialog(`<button id="a">A</button><button id="b">B</button>`);
    trapFocus(box);
    box.querySelector<HTMLElement>("#a")!.focus();
    expect(tab(box, true)).toBe(true);
    expect(document.activeElement?.id).toBe("b");
  });

  it("leaves Tab between inner elements to the browser", () => {
    const box = dialog(`<button id="a">A</button><button id="b">B</button>`);
    trapFocus(box);
    box.querySelector<HTMLElement>("#a")!.focus();
    expect(tab(box)).toBe(false);
  });

  it("skips disabled, hidden, inert and tabindex=-1 elements", () => {
    const box = dialog(
      `<button id="a">A</button><button disabled>x</button><div hidden><button>y</button></div><div inert><button>z</button></div><span tabindex="-1">w</span><button id="b">B</button>`
    );
    expect(focusableElements(box).map((el) => el.id)).toEqual(["a", "b"]);
  });

  it("keeps focus on a container with nothing focusable", () => {
    const box = dialog(`<p>Nothing to press</p>`);
    trapFocus(box);
    expect(tab(box)).toBe(true);
    expect(document.activeElement).toBe(box);
  });

  it("finds elements added after the trap was set", () => {
    const box = dialog(`<button id="a">A</button>`);
    trapFocus(box);
    box.insertAdjacentHTML("beforeend", `<button id="late">Late</button>`);
    box.querySelector<HTMLElement>("#late")!.focus();
    tab(box);
    expect(document.activeElement?.id).toBe("a");
  });

  it("skips elements hidden by display: none or visibility: hidden", () => {
    const box = dialog(`<button id="a">A</button><button id="b">B</button><button style="display:none">x</button><div style="visibility:hidden"><button>y</button></div>`);
    expect(focusableElements(box).map((el) => el.id)).toEqual(["a", "b"]);
    trapFocus(box);
    box.querySelector<HTMLElement>("#b")!.focus();
    expect(tab(box)).toBe(true);
    expect(document.activeElement?.id).toBe("a");
  });

  it("orders positive tabindex values first, as the browser does", () => {
    const box = dialog(`<button id="a">A</button><button id="two" tabindex="2">2</button><button id="one" tabindex="1">1</button>`);
    expect(focusableElements(box).map((el) => el.id)).toEqual(["one", "two", "a"]);
  });

  it("moves focus into the container when the trap is set", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const box = dialog(`<p>Text</p><button id="a">A</button>`);
    trapFocus(box);
    expect(document.activeElement?.id).toBe("a");
  });

  it("returns a function that releases the trap", () => {
    const box = dialog(`<button id="a">A</button><button id="b">B</button>`);
    const release = trapFocus(box);
    release();
    box.querySelector<HTMLElement>("#b")!.focus();
    expect(tab(box)).toBe(false);
    expect(document.activeElement?.id).toBe("b");
  });
});

describe("announce", () => {
  it("writes the message into a polite status region on the next frame", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(0);
      return 0;
    });
    announce("Lab step saved");
    const region = document.getElementById("tutors-live-region-polite")!;
    expect(region.getAttribute("role")).toBe("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.getAttribute("aria-atomic")).toBe("true");
    expect(region.textContent).toBe("Lab step saved");
    vi.restoreAllMocks();
  });

  it("uses an assertive alert region when asked", () => {
    const region = liveRegion("assertive");
    expect(region.getAttribute("role")).toBe("alert");
    expect(region.getAttribute("aria-live")).toBe("assertive");
  });

  it("reuses one region per politeness, so screen readers see it change", () => {
    const frames: ((time: number) => void)[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
    announce("first");
    announce("second");
    expect(document.querySelectorAll("#tutors-live-region-polite")).toHaveLength(1);
    expect(liveRegion("polite").textContent).toBe("");
    for (const frame of frames) frame(0);
    expect(liveRegion("polite").textContent).toBe("second");
    vi.restoreAllMocks();
  });

  it("keeps the region visually hidden", () => {
    const style = liveRegion().style;
    expect(style.position).toBe("absolute");
    expect(style.width).toBe("1px");
    expect(style.overflow).toBe("hidden");
  });
});
