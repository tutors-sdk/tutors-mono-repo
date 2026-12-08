import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The home page's state (Rules 0076-0079, 0150-0154) and the privacy choices (Rules 0834-0836) through
 * their in-memory and browser adapters: what each answers when the store is there, missing or failing.
 */
const seams = vi.hoisted(() => ({
  logError: vi.fn(),
  startCourseRoster: vi.fn(async () => {}),
  stopPresenceListener: vi.fn(),
  updateLogin: vi.fn(async () => {})
}));
vi.mock("$app/env", () => ({ browser: true, goto: vi.fn() }));
vi.mock("$app/navigation", () => ({ browser: true, goto: vi.fn() }));
vi.mock("@tutors/logger", () => ({ default: { error: seams.logError, warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));
vi.mock("../../../packages/adapters/driving/svelte-state/src/index.svelte.ts", () => import("../../bdd/support/runes-stub.ts"));
vi.mock("../../../packages/adapters/driving/svelte-state/src/community/index.ts", () => ({
  analyticsService: { updateLogin: seams.updateLogin, updatePageCount: vi.fn() },
  presenceService: { startCourseRoster: seams.startCourseRoster, stopPresenceListener: seams.stopPresenceListener }
}));
vi.mock("../../../packages/adapters/driving/svelte-state/src/rbac/index.ts", () => ({ rbacService: {} }));

import { InMemoryConsent, InMemoryHome, InMemoryProfile, InMemoryWhiteboard } from "../../../packages/application/src/testing/index.ts";
import { anonymousAdapters, configureAdapters } from "../../../packages/adapters/driving/svelte-state/src/adapters.ts";
import { consent, currentCourse, tutorsId } from "../../../packages/adapters/driving/svelte-state/src/index.svelte.ts";
import {
  bookmarkService,
  cardProgress,
  loadBookmarks,
  loadProgress,
  teachingVisits
} from "../../../packages/adapters/driving/svelte-state/src/connect/services/home.svelte.ts";
import { tutorsConnectService } from "../../../packages/adapters/driving/svelte-state/src/connect/services/connect.svelte.ts";
import { localStorageConsent } from "../../../packages/adapters/driven/profile-localstorage/src/index.ts";
import { personalRecords } from "../../../packages/adapters/driven/store-supabase/src/server/privacy.ts";
import { addBookmark, listBookmarks, removeBookmark } from "../../../packages/adapters/driven/store-supabase/src/server/home.ts";
import { allowsAnalytics, allowsPresence, decide, parseConsent, personalDataFileName } from "@tutors/domain/privacy";

const visit = (id: string) => ({ id, title: id, lastVisit: "", credits: "", visits: 1 }) as never;
let home: InMemoryHome;

beforeEach(() => {
  vi.clearAllMocks();
  home = new InMemoryHome({ courses: { cs101: { opened: 1, total: 4, continueAt: null } }, teaching: ["cs102"] });
  configureAdapters({ ...anonymousAdapters(), anonymous: false, home, consent: new InMemoryConsent(), profile: { local: new InMemoryProfile(), signedIn: new InMemoryProfile() } });
  vi.stubGlobal("localStorage", {});
  tutorsId.value = { login: "alice", name: "Alice" } as never;
  consent.value = null;
  currentCourse.value = null;
});

describe("home service", () => {
  it("asks for nothing when nobody is signed in or no store is composed", async () => {
    tutorsId.value = null;
    expect(await loadProgress()).toEqual({ kind: "signed-out" });
    expect(await loadBookmarks()).toBeNull();
    expect(await bookmarkService.load()).toEqual([]);
    expect(await bookmarkService.toggle("cs101", "/lab/cs101/t/l")).toBe(false);
    tutorsId.value = { login: "alice" } as never;
    configureAdapters({ home: null });
    expect(await loadProgress()).toEqual({ kind: "signed-out" });
  });

  it("reads progress and teaching, and gives each card its own", async () => {
    const progress = await loadProgress();
    expect(progress).toEqual({ kind: "ready", courses: { cs101: { opened: 1, total: 4, continueAt: null } }, teaching: ["cs102"] });
    expect(cardProgress(progress, "cs101")).toEqual({ opened: 1, total: 4, continueAt: null });
    expect(cardProgress(progress, "unknown")).toBe("unavailable");
    expect(cardProgress({ kind: "unavailable" }, "cs101")).toBe("unavailable");
    expect(cardProgress({ kind: "signed-out" }, "cs101")).toBeNull();
    expect(teachingVisits(progress, [visit("cs101"), visit("cs102")]).map((v: { id: string }) => v.id)).toEqual(["cs102"]);
    expect(teachingVisits({ kind: "unavailable" }, [visit("cs102")])).toEqual([]);
  });

  it("treats teaching left out by the store as none", async () => {
    configureAdapters({ home: new InMemoryHome({ courses: {} } as never) });
    expect(await loadProgress()).toEqual({ kind: "ready", courses: {}, teaching: [] });
  });

  it("says unavailable when the store does not answer", async () => {
    vi.spyOn(home, "home").mockResolvedValueOnce(null);
    vi.spyOn(home, "bookmarks").mockResolvedValueOnce(null);
    expect(await loadProgress()).toEqual({ kind: "unavailable" });
    expect(await loadBookmarks()).toBe("unavailable");
  });

  it("bookmarks and forgets, and reports a change the store refused", async () => {
    expect(await bookmarkService.toggle("cs101", "/lab/cs101/t/l")).toBe(true);
    expect(bookmarkService.isBookmarked("cs101", "/lab/cs101/t/l")).toBe(true);
    expect(bookmarkService.bookmarks).toHaveLength(1);
    expect(await bookmarkService.toggle("cs101", "/lab/cs101/t/l")).toBe(true);
    expect(bookmarkService.isBookmarked("cs101", "/lab/cs101/t/l")).toBe(false);
    expect(await home.removeBookmark("cs101", "/lab/cs101/t/none")).toBe(true);
    vi.spyOn(home, "addBookmark").mockResolvedValueOnce(false);
    expect(await bookmarkService.toggle("cs101", "/lab/cs101/t/l")).toBe(false);
    vi.spyOn(home, "bookmarks").mockResolvedValueOnce(null);
    expect(await bookmarkService.toggle("cs101", "/lab/cs101/t/l")).toBe(false);
  });

  it("keeps one bookmark per learning object in memory", async () => {
    await home.addBookmark("cs101", "/a");
    await home.addBookmark("cs101", "/a");
    expect(await home.bookmarks()).toHaveLength(1);
  });
});

describe("privacy choices", () => {
  it("reads a stored choice and refuses anything else", () => {
    expect(parseConsent({ analytics: true, presence: false, decidedAt: "d" })).toEqual({ analytics: true, presence: false, decidedAt: "d" });
    expect(parseConsent({ analytics: true, presence: false })).toEqual({ analytics: true, presence: false, decidedAt: "" });
    expect(parseConsent({ analytics: "yes", presence: false })).toBeNull();
    expect(parseConsent({ analytics: true })).toBeNull();
    expect(parseConsent(null)).toBeNull();
    expect(parseConsent("on")).toBeNull();
    expect(decide({ analytics: true, presence: false }, new Date("2026-12-08T10:00:00Z"))).toEqual({ analytics: true, presence: false, decidedAt: "2026-12-08T10:00:00.000Z" });
    expect(allowsAnalytics(null)).toBe(false);
    expect(allowsPresence(null)).toBe(false);
    expect(personalDataFileName("alice")).toBe("tutors-data-alice.json");
  });

  it("keeps one choice per login in the browser, and reads a broken entry as none", () => {
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) };
    const store = localStorageConsent(() => storage);
    store.save("alice", { analytics: true, presence: true, decidedAt: "d" });
    expect(store.read("alice")).toEqual({ analytics: true, presence: true, decidedAt: "d" });
    expect(store.read("bob")).toBeNull();
    items.set("tutors-consent:bob", "{not json");
    expect(store.read("bob")).toBeNull();
    const full = localStorageConsent(() => ({ ...storage, setItem: () => { throw new Error("quota"); } }));
    expect(() => full.save("carol", { analytics: true, presence: false, decidedAt: "d" })).not.toThrow();
    expect(localStorageConsent(() => null).read("alice")).toBeNull();
  });

  it("saves, applies and logs a record that could not be written", async () => {
    const profile = new InMemoryProfile();
    vi.spyOn(profile, "setSharing").mockRejectedValue(new Error("store down"));
    configureAdapters({ profile: { local: profile, signedIn: profile } });
    currentCourse.value = { courseId: "cs101" } as never;
    tutorsConnectService.setConsent({ analytics: true, presence: true });
    expect(consent.value).toMatchObject({ analytics: true, presence: true });
    expect(seams.startCourseRoster).toHaveBeenCalledWith("cs101");
    seams.updateLogin.mockRejectedValueOnce(new Error("users down"));
    await tutorsConnectService.reconnect({ login: "alice", name: "Alice" } as never);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seams.logError).toHaveBeenCalledWith("Failed to update online status:", expect.objectContaining({ message: "store down" }));
    expect(seams.logError).toHaveBeenCalledWith("Failed to update student record:", expect.objectContaining({ message: "users down" }));
  });

  it("does nothing for nobody", () => {
    tutorsId.value = null;
    tutorsConnectService.setConsent({ analytics: true, presence: true });
    expect(consent.value).toBeNull();
  });
});

describe("server stores", () => {
  const failing = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { message: "down" } }) , then: (r: (v: unknown) => unknown) => r({ data: null, error: { message: "down" } }) }) }), upsert: async () => ({ error: {} }), delete: () => ({ eq: () => ({ eq: () => ({ eq: async () => ({ error: { message: "gone" } }) }) }) }) }) } as never;

  it("reports a table it could not read or write", async () => {
    await expect(personalRecords(failing, "alice")).rejects.toThrow(/read: down/);
    await expect(listBookmarks(failing, "alice")).rejects.toThrow(/tutors_bookmarks read: down/);
    await expect(addBookmark(failing, "alice", { courseId: "c", loRoute: "/r", title: "t", loType: "lab" })).rejects.toThrow(/upsert: unknown error/);
    await expect(removeBookmark(failing, "alice", "c", "/r")).rejects.toThrow(/delete: gone/);
  });
});

describe("in-memory whiteboard (Rules 0653-0654)", () => {
  it("merges stored and sent image files and keeps only those an element references", async () => {
    const boards = new InMemoryWhiteboard();
    const room = { courseId: "cs101", route: "/lab/cs101/t/l", shared: false };
    await boards.save(room, [{ id: "a", fileId: "img-1" }], { "img-1": { id: "img-1" }, "img-2": { id: "img-2" } });
    expect((await boards.load(room))?.files).toEqual({ "img-1": { id: "img-1" } });
    await boards.save(room, [{ id: "a", fileId: "img-1" }, { id: "b", fileId: "img-3" }], { "img-3": { id: "img-3" } });
    expect(Object.keys((await boards.load(room))?.files ?? {}).sort()).toEqual(["img-1", "img-3"]);
    await boards.save(room, [{ id: "c" }]);
    expect((await boards.load(room))?.files).toEqual({});
  });
});
