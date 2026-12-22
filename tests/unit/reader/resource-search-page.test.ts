// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { highlightMatches, revealMatches } from "../../../src/ui/navigation/src/search/resource-search.ts";

/** The text a student sees marked: every range handed to the browser's highlight registry under "search". */
let highlights: Map<string, { ranges: Range[] }>;
/** Where the page was scrolled to: the element, and how. */
let scrolls: { text: string; options: { block?: string; behavior?: string } }[];
/** How far down the screen a range is drawn, by its text; happy-dom lays nothing out. */
let box: { top: number; bottom: number };

const marked = () => highlights.get("search")?.ranges.map((range) => range.toString()) ?? null;
function page(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body;
}

beforeEach(() => {
  highlights = new Map();
  scrolls = [];
  box = { top: 100, bottom: 120 };
  vi.stubGlobal("CSS", { highlights });
  vi.stubGlobal("Highlight", class { ranges: Range[]; constructor(...ranges: Range[]) { this.ranges = ranges; } });
  vi.stubGlobal("innerHeight", 800);
  vi.spyOn(Range.prototype, "getBoundingClientRect").mockImplementation(() => box as DOMRect);
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element, options) {
    scrolls.push({ text: this.textContent ?? "", options: options as { block?: string; behavior?: string } });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the page a search result opens", () => {
  it("marks every occurrence of every word, in the page's own casing", () => {
    expect(highlightMatches(page("<h1>Arrays</h1><p>An array and an <b>Object</b>, then arrays.</p>"), "object ARRAY")).toBe(true);
    expect(marked()).toEqual(["Array", "array", "Object", "array"]);
  });

  it("scrolls the first match in the text to the middle, not an earlier one in the page's heading", () => {
    highlightMatches(page('<header>Arrays menu</header><div class="prose"><p>Intro</p><p>First array</p><p>Second array</p></div>'), "array");
    expect(scrolls).toEqual([{ text: "First array", options: { block: "center", behavior: "smooth" } }]);
  });

  it("scrolls to the first match anywhere when the text itself has none", () => {
    highlightMatches(page('<header>Arrays menu</header><div class="prose">Nothing</div><footer>array</footer>'), "array", "auto");
    expect(scrolls).toEqual([{ text: "Arrays menu", options: { block: "center", behavior: "auto" } }]);
  });

  it("skips what a student cannot read there: scripts, styles and closed dialogs", () => {
    const root = page("<script type='text/plain'>array</script><style>.array{}</style><dialog><p>array</p></dialog><p>one array</p>");
    highlightMatches(root, "array");
    expect(marked()).toEqual(["array"]);
    expect(scrolls[0].text).toBe("one array");
  });

  it("with no match says so, clears the last search's marks and leaves the page where it is", () => {
    const root = page("<p>array</p>");
    highlightMatches(root, "array");
    scrolls = [];
    expect(highlightMatches(root, "pointer")).toBe(false);
    expect(marked()).toBeNull();
    highlightMatches(root, "array");
    scrolls = [];
    expect(highlightMatches(root, "   ")).toBe(false);
    expect(marked()).toBeNull();
    expect(scrolls).toEqual([]);
  });

  it.each([["no highlight registry", "CSS"], ["no Highlight class", "Highlight"]])("still scrolls to the match in a browser with %s", (_name, missing) => {
    vi.stubGlobal(missing, undefined);
    expect(highlightMatches(page("<p>array</p>"), "array")).toBe(true);
    expect(scrolls).toHaveLength(1);
    expect(marked()).toBeNull();
  });

  it.each([
    ["above the screen", { top: -1, bottom: 19 }, 1],
    ["below the screen", { top: 790, bottom: 801 }, 1],
    ["exactly filling the screen", { top: 0, bottom: 800 }, 0]
  ])("asked to scroll only when needed, a match %s", (_name, at, expected) => {
    box = at;
    expect(highlightMatches(page("<p>array</p>"), "array", "auto", true)).toBe(true);
    expect(scrolls).toHaveLength(expected);
  });
});

describe("following the match while the page settles", () => {
  beforeEach(() => vi.useFakeTimers());

  it("scrolls at once, and again without animation when late content pushes the match off the screen", () => {
    revealMatches(page("<p>array</p>"), "array");
    expect(scrolls.map((s) => s.options.behavior)).toEqual(["smooth"]);
    vi.advanceTimersByTime(300);
    expect(scrolls).toHaveLength(1); // still on the screen
    box = { top: 2000, bottom: 2020 };
    vi.advanceTimersByTime(500);
    vi.advanceTimersByTime(800);
    expect(scrolls.map((s) => s.options.behavior)).toEqual(["smooth", "auto", "auto"]);
    vi.advanceTimersByTime(10_000);
    expect(scrolls).toHaveLength(3);
  });

  it("marks text that was drawn after the page opened", () => {
    const root = page("<p>Loading</p>");
    revealMatches(root, "array");
    expect(marked()).toBeNull();
    root.innerHTML = "<p>A late array</p>";
    vi.advanceTimersByTime(300);
    expect(marked()).toEqual(["array"]);
  });

  it.each(["wheel", "touchmove", "pointerdown", "keydown"])("never pulls a student back once they move the page themselves (%s)", (event) => {
    revealMatches(page("<p>array</p>"), "array");
    box = { top: 2000, bottom: 2020 };
    dispatchEvent(new Event(event));
    vi.advanceTimersByTime(2000);
    expect(scrolls).toHaveLength(1);
  });

  it("listens passively, so scrolling stays smooth, and stops listening once the page has settled", () => {
    const added = vi.spyOn(globalThis, "addEventListener");
    const removed = vi.spyOn(globalThis, "removeEventListener");
    revealMatches(page("<p>array</p>"), "array");
    expect(added.mock.calls.map(([, , options]) => options)).toEqual(Array(4).fill({ passive: true }));
    expect(removed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1700);
    expect(removed.mock.calls.map(([name, listener]) => [name, listener])).toEqual(added.mock.calls.map(([name, listener]) => [name, listener]));
  });

  it("does nothing more for an empty search", () => {
    revealMatches(page("<p>array</p>"), " ");
    expect(vi.getTimerCount()).toBe(0);
    expect(scrolls).toEqual([]);
  });
});
