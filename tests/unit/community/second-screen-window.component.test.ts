import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SecondScreen } from "../../../src/services/community/src/services/second-screen.svelte.ts";

// The shared secondScreen against a real window: second-screen.test.ts stands in for the browser, so it cannot see this seam.
const TALK = "/talk/cs101/topic-01/talk-a";
const here = { availLeft: 0, availTop: 0, availWidth: 1280, availHeight: 720 };
const other = { availLeft: 1280, availTop: 0, availWidth: 1440, availHeight: 900 };

let sent: { channel: string; type: string; counting?: boolean }[];
let popup: { closed: boolean; focus: () => void; moveTo: () => void; resizeTo: () => void };
let secondScreen: SecondScreen;

beforeEach(async () => {
  vi.useFakeTimers();
  sent = [];
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      onmessage = null;
      constructor(readonly name: string) {}
      postMessage(message: { type: string }) {
        sent.push({ channel: this.name, ...message });
      }
      close() {}
    }
  );
  popup = { closed: false, focus: vi.fn(), moveTo: vi.fn(), resizeTo: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  vi.resetModules();
  ({ secondScreen } = await import("../../../src/services/community/src/services/second-screen.svelte.ts"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "opener");
  Reflect.deleteProperty(document, "hidden");
  sessionStorage.clear();
  window.name = "";
});

it("opens the second window by its pair's name, and says when the page is hidden, left and back", () => {
  secondScreen.start(() => {});
  expect(secondScreen.open(TALK)).toBe(true);
  const [route, name, features] = vi.mocked(window.open).mock.calls[0];
  expect(route).toBe(TALK);
  expect(name).toBe(`tutors-second-screen:${sessionStorage.getItem("tutors-second-screen-pair")}`);
  expect(features).toMatch(/^popup,width=\d+,height=\d+$/);
  expect(popup.focus).toHaveBeenCalledOnce();

  Object.defineProperty(document, "hidden", { value: true, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("pagehide"));
  Object.defineProperty(document, "hidden", { value: false, configurable: true });
  window.dispatchEvent(new Event("pageshow"));
  expect(sent).toEqual([
    { channel: name, from: "main", type: "state", counting: false },
    { channel: name, from: "main", type: "bye" },
    { channel: name, from: "main", type: "state", counting: true }
  ]);
});

it("fills the other monitor where the browser can place windows and there is one", async () => {
  vi.stubGlobal("screen", { ...here, isExtended: true });
  vi.stubGlobal("getScreenDetails", () => Promise.resolve({ currentScreen: here, screens: [here, other] }));
  secondScreen.open(TALK);
  await vi.advanceTimersByTimeAsync(0);
  expect(popup.moveTo).toHaveBeenCalledWith(1280, 0);
  expect(popup.resizeTo).toHaveBeenCalledWith(1440, 900);
});

it("does not ask to place windows when there is one monitor", () => {
  const ask = vi.fn();
  vi.stubGlobal("screen", { ...here, isExtended: false });
  vi.stubGlobal("getScreenDetails", ask);
  secondScreen.open(TALK);
  expect(ask).not.toHaveBeenCalled();
});

it("is the second window by its name, until the window that opened it closes or it opens one itself", () => {
  window.name = "tutors-second-screen:1-2";
  const opener = { closed: false };
  Object.defineProperty(window, "opener", { value: opener, configurable: true });
  secondScreen.start(() => {});
  expect(sent).toEqual([{ channel: "tutors-second-screen:1-2", from: "second", type: "hello" }]);
  expect(secondScreen.following.value).toBe(true);
  opener.closed = true;
  vi.advanceTimersByTime(5000);
  expect(secondScreen.following.value).toBe(false);
  secondScreen.open(TALK);
  expect(window.name).toBe("");
});
