import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The learner's privacy choices and what follows from them (Rules 0834-0836): the choice kept per login
 * in the ConsentStore, the roster of who is on the course, and the learner's record. The roster and the
 * record are spies; the choice is read back from the same store the reader reads it from.
 */
const seams = vi.hoisted(() => ({
  goto: vi.fn(),
  startCourseRoster: vi.fn(async () => {}),
  stopPresenceListener: vi.fn(),
  updateLogin: vi.fn(async () => {}),
  logError: vi.fn(),
  currentCourse: { value: null as { courseId: string } | null },
  currentLo: { value: null as unknown },
  tutorsId: { value: null as Record<string, unknown> | null },
  consent: { value: null as { analytics: boolean; presence: boolean; decidedAt: string } | null }
}));

// Both names resolve to one stub module under the unit config, so each mock carries both exports.
vi.mock("$app/env", () => ({ browser: true, goto: seams.goto }));
vi.mock("$app/navigation", () => ({ browser: true, goto: seams.goto }));
vi.mock("@tutors/logger", () => ({ default: { error: seams.logError, warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));
vi.mock("../../../packages/adapters/driving/svelte-state/src/community/index.ts", () => ({
  analyticsService: { updateLogin: seams.updateLogin, updatePageCount: vi.fn() },
  presenceService: { startCourseRoster: seams.startCourseRoster, stopPresenceListener: seams.stopPresenceListener }
}));
vi.mock("../../../packages/adapters/driving/svelte-state/src/index.svelte.ts", () => ({
  currentCourse: seams.currentCourse,
  currentLo: seams.currentLo,
  tutorsId: seams.tutorsId,
  isEducator: { value: false },
  consent: seams.consent
}));
vi.mock("../../../packages/adapters/driving/svelte-state/src/rbac/index.ts", () => ({ rbacService: {} }));

import { InMemoryConsent, InMemoryProfile } from "../../../packages/application/src/testing/index.ts";
import { anonymousAdapters, configureAdapters } from "../../../packages/adapters/driving/svelte-state/src/adapters.ts";
import { tutorsConnectService } from "../../../packages/adapters/driving/svelte-state/src/connect/services/connect.svelte.ts";

let stored: Record<string, unknown> & { removeItem(key: string): void };
let record: InMemoryProfile;
let setSharing: ReturnType<typeof vi.spyOn>;
let choices: InMemoryConsent;

function signedIn(share: string, login = "alice") {
  seams.tutorsId.value = { login, share };
}

beforeEach(() => {
  vi.clearAllMocks();
  stored = {
    removeItem(key: string) {
      delete stored[key];
    }
  };
  vi.stubGlobal("localStorage", stored);
  record = new InMemoryProfile();
  setSharing = vi.spyOn(record, "setSharing");
  choices = new InMemoryConsent();
  configureAdapters({ ...anonymousAdapters(), anonymous: false, profile: { local: new InMemoryProfile(), signedIn: record }, consent: choices });
  seams.currentCourse.value = { courseId: "cs101" };
  seams.tutorsId.value = null;
  seams.consent.value = null;
});

describe("toggleShare", () => {
  it("turns sharing off: the choice is stored, the roster stops and the record says so", () => {
    signedIn("true");
    tutorsConnectService.toggleShare();
    expect(seams.tutorsId.value?.share).toBe("false");
    expect(choices.read("alice")).toMatchObject({ analytics: false, presence: false });
    expect(seams.stopPresenceListener).toHaveBeenCalledTimes(1);
    expect(seams.startCourseRoster).not.toHaveBeenCalled();
    expect(setSharing).toHaveBeenCalledWith("alice", false);
  });

  it("turns sharing on: the choice is stored, the course's roster starts and the record says so", () => {
    signedIn("false");
    tutorsConnectService.toggleShare();
    expect(seams.tutorsId.value?.share).toBe("true");
    expect(choices.read("alice")).toMatchObject({ analytics: false, presence: true });
    expect(seams.startCourseRoster).toHaveBeenCalledWith("cs101");
    expect(seams.stopPresenceListener).not.toHaveBeenCalled();
    expect(setSharing).toHaveBeenCalledWith("alice", true);
  });

  it("starts no roster when no course is open", () => {
    signedIn("false");
    seams.currentCourse.value = null;
    tutorsConnectService.toggleShare();
    expect(seams.startCourseRoster).not.toHaveBeenCalled();
    expect(seams.stopPresenceListener).toHaveBeenCalledTimes(1);
    expect(setSharing).toHaveBeenCalledWith("alice", true);
  });

  it("keeps no choice, starts no roster and writes no record for a visitor with no login", () => {
    signedIn("false", "");
    tutorsConnectService.toggleShare();
    expect(choices.choices.size).toBe(0);
    expect(seams.startCourseRoster).not.toHaveBeenCalled();
    expect(seams.stopPresenceListener).not.toHaveBeenCalled();
    expect(setSharing).not.toHaveBeenCalled();
  });

  it("keeps the analytics choice when presence is flipped", () => {
    signedIn("true");
    seams.consent.value = { analytics: true, presence: true, decidedAt: "" };
    tutorsConnectService.toggleShare();
    expect(choices.read("alice")).toMatchObject({ analytics: true, presence: false });
  });

  it("writes no record in an anonymous deployment", () => {
    configureAdapters({ anonymous: true });
    signedIn("true");
    tutorsConnectService.toggleShare();
    expect(choices.read("alice")).toMatchObject({ presence: false });
    expect(setSharing).not.toHaveBeenCalled();
  });

  it("does nothing when nobody is there", () => {
    tutorsConnectService.toggleShare();
    expect(choices.choices.size).toBe(0);
    expect(seams.stopPresenceListener).not.toHaveBeenCalled();
    expect(setSharing).not.toHaveBeenCalled();
  });

  it("logs a record that could not be written and carries on", async () => {
    signedIn("true");
    setSharing.mockRejectedValueOnce(new Error("store down"));
    tutorsConnectService.toggleShare();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seams.logError).toHaveBeenCalledWith("Failed to update online status:", expect.objectContaining({ message: "store down" }));
    expect(seams.tutorsId.value?.share).toBe("false");
  });
});

describe("reconnect in the browser", () => {
  const user = { login: "alice", name: "Alice" } as never;

  it("returns to the course the learner signed in from, once", async () => {
    stored.loginCourse = "cs101";
    await tutorsConnectService.reconnect(user);
    expect(seams.goto).toHaveBeenCalledWith("/course/cs101");
    expect(stored.loginCourse).toBeUndefined();

    await tutorsConnectService.reconnect(user);
    expect(seams.goto).toHaveBeenCalledTimes(1);
  });

  it("starts the course's roster only for a learner whose own choice allows presence", async () => {
    await tutorsConnectService.reconnect(user);
    expect(seams.consent.value).toBeNull();
    expect(seams.tutorsId.value?.share).toBe("false");
    expect(seams.startCourseRoster).not.toHaveBeenCalled();
    expect(setSharing).toHaveBeenCalledWith("alice", false);

    choices.save("alice", { analytics: false, presence: true, decidedAt: "2026-12-08T00:00:00.000Z" });
    await tutorsConnectService.reconnect(user);
    expect(seams.tutorsId.value?.share).toBe("true");
    expect(seams.startCourseRoster).toHaveBeenCalledWith("cs101");

    seams.startCourseRoster.mockClear();
    await tutorsConnectService.reconnect({ login: "bob", name: "Bob" } as never);
    expect(seams.consent.value).toBeNull();
    expect(seams.tutorsId.value?.share).toBe("false");
    expect(seams.startCourseRoster).not.toHaveBeenCalled();

    seams.currentCourse.value = null;
    await tutorsConnectService.reconnect(user);
    expect(seams.startCourseRoster).not.toHaveBeenCalled();
  });
});

describe("updateSentiment", () => {
  it("stores the choice in the browser", async () => {
    signedIn("true");
    await tutorsConnectService.updateSentiment("happy");
    expect(stored.sentiment).toBe("happy");
    expect(seams.tutorsId.value?.sentiment).toBe("happy");
  });
});
