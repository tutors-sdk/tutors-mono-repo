import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../bdd/support/svelte-runes-shim.ts";
import type { BesideLab } from "../../../src/services/community/src/services/second-screen.svelte.ts";
import { LAPTOP, MONITOR, pass, StudentBrowser, type ReaderWindow } from "../../support/second-screen-windows.ts";

const LAB_A = "/lab/cs101/topic-01/book-a";
const LAB_B = "/lab/cs101/topic-02/book-b";
const TALK_A = "/talk/cs101/topic-01/talk-a";
const TALK_B = "/talk/cs101/topic-02/talk-b";
const LIST_B = "/second-screen/cs101/topic-02/book-b";
const labA: BesideLab = { lab: LAB_A, step: "Setup", beside: TALK_A, list: "/second-screen/cs101/topic-01/book-a" };
const labB: BesideLab = { lab: LAB_B, step: "Setup", beside: TALK_B, list: LIST_B };

let student: StudentBrowser;
let main: ReaderWindow;
beforeEach(() => {
  vi.useFakeTimers();
  student = new StudentBrowser();
  main = student.openWindow(LAB_A);
});
afterEach(() => vi.useRealTimers());

const secondOf = () => student.windows.find((candidate) => candidate.name !== "")!;
const paired = async () => {
  main.screen.besideLab(labA);
  main.screen.open(TALK_A);
  await pass(0);
  return secondOf();
};

describe("opening the second screen", () => {
  it("opens one window, brings it forward and follows", async () => {
    const second = await paired();
    expect(second).toMatchObject({ path: TALK_A, focused: true, visited: [] });
    expect(second.screen.following.value).toBe(true);
    expect(second.screen.lab.value).toBe(LAB_A);
    expect(main.screen.following.value).toBe(false);
    main.screen.open(TALK_B);
    expect(student.windows).toHaveLength(2);
    expect(second.path).toBe(TALK_B);
  });

  it("says which address the browser blocked, until it opens", () => {
    student.popupsBlocked = true;
    expect(main.screen.open(TALK_A)).toBe(false);
    expect(main.screen.blocked.value).toBe(TALK_A);
    student.popupsBlocked = false;
    expect(main.screen.open(TALK_A)).toBe(true);
    expect(main.screen.blocked.value).toBe("");
  });

  it("fills the other monitor when the student allows it, once", async () => {
    student.screens = [LAPTOP, MONITOR];
    const second = await paired();
    expect(second.bounds).toEqual(MONITOR);
    second.bounds = LAPTOP;
    main.screen.open(TALK_A);
    await pass(0);
    expect(second.bounds).toEqual(LAPTOP);
  });

  it("leaves the window where the browser put it when it may not be placed or there is nowhere else", async () => {
    student.screens = [LAPTOP, MONITOR];
    student.placementRefused = true;
    expect((await paired()).bounds).toBeUndefined();
  });

  it("does not move the window when there is one monitor", async () => {
    student.screens = [LAPTOP];
    expect((await paired()).bounds).toBeUndefined();
  });

  it("asks nothing more of the student when the window was blocked", async () => {
    student.screens = [LAPTOP, MONITOR];
    student.placementRefused = true;
    student.popupsBlocked = true;
    expect(main.screen.open(TALK_A)).toBe(false);
    await pass(0);
  });

  it("opens again after the student closed it", async () => {
    (await paired()).close();
    main.screen.open(TALK_A);
    expect(student.windows.filter((candidate) => candidate.name !== "" && !candidate.closed)).toHaveLength(1);
  });
});

describe("following", () => {
  it("goes to what goes beside the next lab", async () => {
    const second = await paired();
    main.screen.besideLab(labB);
    expect(second.path).toBe(TALK_B);
  });

  it("goes to the list when nothing does, and back to what the student chose there", async () => {
    const second = await paired();
    main.screen.besideLab({ ...labB, beside: undefined });
    expect(second.path).toBe(LIST_B);
    second.screen.choose("/note/cs101/topic-02/note-1");
    second.goTo("/note/cs101/topic-02/note-1");
    main.screen.besideLab(labA);
    main.screen.besideLab({ ...labB, beside: undefined });
    expect(second.path).toBe("/note/cs101/topic-02/note-1");
  });

  it("moves with a step only when that step is paired", async () => {
    const second = await paired();
    main.screen.besideLab({ ...labA, step: "Build", besideStep: `${TALK_A}#slide-7` });
    expect(second.path).toBe(`${TALK_A}#slide-7`);
    main.screen.besideLab({ ...labA, step: "Test" });
    expect(second.path).toBe(`${TALK_A}#slide-7`);
    second.goTo(TALK_B);
    main.screen.besideLab({ ...labA, step: "Test", beside: LIST_B });
    expect(second.path).toBe(TALK_B);
  });

  it("goes to the paired step before what goes with the lab", async () => {
    const second = await paired();
    main.screen.besideLab({ ...labB, besideStep: `${TALK_B}#slide-3` });
    expect(second.path).toBe(`${TALK_B}#slide-3`);
  });

  it("stays put on a page that is not a lab, and does not go where it already is", async () => {
    const second = await paired();
    main.screen.besideLab(null);
    main.screen.besideLab(labA);
    expect(second.visited).toEqual([]);
  });

  it("knows it is there when a folder's name has a space", async () => {
    main.screen.besideLab({ ...labA, beside: "/talk/cs101/Topic 1/talk-a" });
    main.screen.open("/talk/cs101/Topic%201/talk-a");
    expect(secondOf().visited).toEqual([]);
    expect(secondOf().screen.countsVisit()).toBe(false);
  });

  it("does not hear another pair of windows", async () => {
    const second = await paired();
    const other = student.openWindow(LAB_B);
    other.screen.besideLab(labB);
    other.screen.open(TALK_B);
    expect(second.path).toBe(TALK_A);
    expect(student.windows).toHaveLength(4);
  });
});

describe("keeping a page", () => {
  it("stays while pinned and catches up when let go", async () => {
    const second = await paired();
    second.screen.setPinned(true);
    main.screen.besideLab(labB);
    expect(second.path).toBe(TALK_A);
    second.screen.setPinned(false);
    expect(second.path).toBe(TALK_B);
  });

  it("is let go without having heard of a lab", () => {
    main.screen.open(TALK_A);
    secondOf().screen.setPinned(true);
    secondOf().screen.setPinned(false);
    expect(secondOf().path).toBe(TALK_A);
  });

  it("is remembered when the second window reloads, with what the student chose", async () => {
    const second = await paired();
    second.screen.choose(TALK_B);
    second.screen.setPinned(true);
    second.reload();
    expect(second.screen.pinned.value).toBe(true);
    expect(second.screen.lab.value).toBe(LAB_A);
    main.screen.besideLab(labB);
    expect(second.path).toBe(TALK_A);
    second.screen.setPinned(false);
    main.screen.besideLab({ ...labA, beside: undefined });
    expect(second.path).toBe(TALK_B);
  });

  it("starts afresh when what it remembered cannot be read, or is for no lab", async () => {
    const second = await paired();
    for (const key of second.storage.keys()) second.storage.set(key, "{");
    second.reload();
    expect(second.screen.pinned.value).toBe(false);
    expect(second.screen.following.value).toBe(true);
    const alone = student.openWindow(TALK_A);
    alone.screen.choose(TALK_B);
    expect([...alone.storage]).toEqual([]);
  });
});

describe("whose time and visits count", () => {
  it("counts a window on its own", () => {
    expect([main.screen.countsTime(), main.screen.countsVisit(), main.screen.reportsPresence()]).toEqual([true, true, true]);
  });

  it("counts the main window of two in view, and the second while the main one is out of view", async () => {
    const second = await paired();
    expect([main.screen.countsTime(), second.screen.countsTime()]).toEqual([true, false]);
    main.setHidden(true);
    expect(second.screen.countsTime()).toBe(true);
    main.setHidden(false);
    expect(second.screen.countsTime()).toBe(false);
  });

  it("counts the second while the main one is outside the course", async () => {
    const second = await paired();
    main.screen.leave();
    expect(second.screen.countsTime()).toBe(true);
    main.screen.start(() => {});
    expect(second.screen.countsTime()).toBe(false);
  });

  it("reports the student's place from the main window only", async () => {
    const second = await paired();
    expect([main.screen.reportsPresence(), second.screen.reportsPresence()]).toEqual([true, false]);
  });

  it("counts a page the student opened in the second window, not one it followed to", async () => {
    const second = await paired();
    expect(second.screen.countsVisit()).toBe(false);
    second.goTo(TALK_B);
    expect(second.screen.countsVisit()).toBe(true);
    main.screen.besideLab(labB);
    main.screen.besideLab(labA);
    expect(second.screen.countsVisit()).toBe(false);
  });
});

describe("windows coming and going", () => {
  it("lets the second window go when the main one closes, and takes it back", async () => {
    const second = await paired();
    main.close();
    expect(second.screen.countsTime()).toBe(true);
    await pass(4);
    expect(second.screen.following.value).toBe(true);
    await pass(2);
    expect([second.screen.following.value, second.screen.countsVisit(), second.screen.reportsPresence()]).toEqual([false, true, true]);
    main.comeBack();
    expect(second.screen.following.value).toBe(false);
  });

  it("keeps following across a reload of the main window", async () => {
    const second = await paired();
    main.reload();
    await pass(1);
    main.screen.besideLab(labB);
    expect(second.path).toBe(TALK_B);
    await pass(10);
    expect(second.screen.following.value).toBe(true);
    main.screen.open(TALK_A);
    expect(student.windows).toHaveLength(2);
  });

  it("tells the second window about a lab reached while the reload was settling", async () => {
    const second = await paired();
    main.reload();
    main.screen.besideLab(labB);
    expect(second.path).toBe(TALK_A);
    await pass(1);
    expect(second.path).toBe(TALK_B);
  });

  it("follows again when a page comes back from the browser's history", async () => {
    const second = await paired();
    main.leave();
    expect(second.screen.countsTime()).toBe(true);
    main.comeBack();
    expect(second.screen.countsTime()).toBe(false);
    await pass(10);
    expect(second.screen.following.value).toBe(true);
  });

  it("lets go of a main window that closed without a goodbye", async () => {
    const second = await paired();
    main.crash();
    await pass(4);
    expect(second.screen.following.value).toBe(true);
    await pass(2);
    expect(second.screen.following.value).toBe(false);
  });

  it("lets go of a main window that is no longer heard, and not of a quiet one", async () => {
    const second = await paired();
    await pass(300);
    expect(second.screen.following.value).toBe(true);
    second.opener = undefined;
    main.crash();
    await pass(80);
    expect(second.screen.following.value).toBe(true);
    await pass(60);
    expect(second.screen.following.value).toBe(false);
  });

  it("does not follow when it was opened with no main window there", async () => {
    const alone = student.openWindow(TALK_A, "tutors-second-screen:1-2");
    expect(alone.screen.following.value).toBe(true);
    await pass(5);
    expect(alone.screen.following.value).toBe(false);
    expect(alone.screen.countsTime()).toBe(true);
  });

  it("becomes a main window of its own once let go", async () => {
    const second = await paired();
    main.close();
    await pass(5);
    second.screen.open(TALK_B);
    expect(second.name).toBe("");
    expect(second.screen.following.value).toBe(false);
    expect(secondOf().path).toBe(TALK_B);
    expect(secondOf().screen.following.value).toBe(true);
  });

  it("leaves the second window to the first of two copies of a tab", async () => {
    const second = await paired();
    const copy = student.openWindow(LAB_B, "", new Map(main.storage));
    copy.screen.besideLab(labB);
    await pass(5);
    expect(second.path).toBe(TALK_A);
    copy.close();
    await pass(10);
    expect(second.screen.following.value).toBe(true);
    copy.screen.open(TALK_B);
    expect(student.windows.filter((candidate) => candidate.name !== "")).toHaveLength(2);
  });
});
