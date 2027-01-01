import { flushSync, mount, unmount } from "svelte";
import { afterEach, expect, it, vi } from "vitest";
import type { Talk } from "@tutors/tutors-model-lib";
import { reactiveProps } from "./reactive-props.svelte.ts";
import TalkMarp from "../../../src/ui/components/src/content/talk/TalkMarp.svelte";

// Each deck renders when the test says so, which is what tells a slow deck from the one on screen.
const { decks } = vi.hoisted(() => ({ decks: new Map<string, (html: string) => void>() }));
vi.mock("../../../src/services/course/src/markdown/index.ts", () => ({
  buildMarpMarkdown: (lo: { title: string }) => lo.title,
  renderMarpSlides: (title: string) => new Promise((resolve) => decks.set(title, (html) => resolve({ html, css: "" }))),
  mermaidify: () => {}
}));

let component: ReturnType<typeof mount> | undefined;
let target: HTMLElement;
afterEach(() => {
  if (component) void unmount(component);
  target.remove();
  decks.clear();
});

const talk = (title: string) => ({ type: "talk", title }) as unknown as Talk;
const deck = (title: string) => `<div class="marpit">${[1, 2, 3].map((n) => `<svg data-marpit-svg="" viewBox="0 0 1280 720"><foreignObject width="1280" height="720"><section>${title} ${n}</section></foreignObject></svg>`).join("")}</div>`;
const open = (title: string, slide?: number) => {
  const props = reactiveProps({ lo: talk(title), slide });
  target = document.createElement("div");
  document.body.append(target);
  component = mount(TalkMarp, { target, props });
  flushSync();
  return props;
};
const shows = (text: string) => vi.waitFor(() => { flushSync(); expect(target.textContent).toContain(text); });

it("shows the next talk's slides, from its first, when the reader goes from one Marp talk to another", async () => {
  const props = open("One");
  decks.get("One")!(deck("One"));
  await shows("1 of 3");
  target.querySelector<HTMLButtonElement>("button:nth-of-type(2)")!.click();
  await shows("2 of 3");
  props.lo = talk("Two");
  flushSync();
  decks.get("Two")!(deck("Two"));
  await shows("Two 1");
  expect(target.textContent).toContain("1 of 3");
  expect(target.textContent).not.toContain("One 1");
});

it("ignores a deck that arrives after the student has gone on to another", async () => {
  const props = open("Slow");
  props.lo = talk("Quick");
  flushSync();
  decks.get("Quick")!(deck("Quick"));
  await shows("Quick 1");
  decks.get("Slow")!(deck("Slow"));
  await new Promise((resolve) => setTimeout(resolve));
  flushSync();
  expect(target.textContent).toContain("Quick 1");
  expect(target.textContent).not.toContain("Slow 1");
});

it("opens the next talk at the slide its address asks for, when both talks are as long", async () => {
  const props = open("One", 2);
  decks.get("One")!(deck("One"));
  await shows("One 2");
  props.lo = talk("Two");
  flushSync();
  decks.get("Two")!(deck("Two"));
  await shows("Two 2");
  expect(target.textContent).toContain("2 of 3");
});
