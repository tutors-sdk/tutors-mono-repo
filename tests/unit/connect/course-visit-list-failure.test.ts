import { describe, it, expect, vi } from "vitest";
import type { Course } from "@tutors/tutors-model-lib";

/**
 * Recording a course visit in Recently accessed is a network write the reader does not wait for, so its
 * failure must be logged by the promise itself: a try/catch around the call would never see it.
 */

vi.mock("$app/env/public", () => ({
  PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
  PUBLIC_SUPABASE_ANON_KEY: "mock-anon-key",
  PUBLIC_ANON_MODE: "FALSE"
}));

vi.mock("$app/env", () => ({ browser: false }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("../../../src/services/community/src/index.ts", () => ({
  analyticsService: { learningEvent: vi.fn(), reportPageLoad: vi.fn(), updatePageCount: vi.fn(), updateLogin: vi.fn() },
  presenceService: { startPresenceListener: vi.fn(), startCourseRoster: vi.fn(), stopPresenceListener: vi.fn(), sendLoEvent: vi.fn() }
}));

vi.mock("@tutors/community/utils/supabase-client", () => ({
  supabase: undefined,
  addOrUpdateStudent: vi.fn(),
  getTutorsConnectUserOnlineStatus: vi.fn(),
  getTutorsConnectUserSentiment: vi.fn(),
  updateTutorsConnectUserOnlineStatus: vi.fn(),
  updateTutorsConnectUserSentiment: vi.fn()
}));

vi.mock("../../../src/services/identity/connect/src/services/localStorageProfile.ts", () => ({
  localStorageProfile: { logCourseVisit: vi.fn(), reloadProfile: vi.fn() }
}));

vi.mock("../../../src/services/identity/connect/src/services/supabaseProfile.svelte.ts", () => ({
  supabaseProfile: { logCourseVisit: vi.fn(), reloadProfile: vi.fn() }
}));

vi.mock("../../../src/services/identity/connect/src/utils/allCourseAccess.ts", () => ({
  updateCourseList: vi.fn(async () => {
    throw new Error("offline");
  })
}));

vi.mock("../../../src/platform/logger/src/index.ts", () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn(), trace: vi.fn(), setDefaultLevel: vi.fn() }
}));

vi.mock("../../../src/platform/runes/src/index.svelte.ts", () => {
  const rune = <T>(initial: T) => ({ value: initial });
  return {
    rune,
    currentCourse: rune(null),
    currentLo: rune(null),
    tutorsId: rune(null),
    isEducator: rune(false)
  };
});

vi.mock("../../../src/platform/rbac/src/index.ts", () => ({
  rbacService: {
    loadContentLocks: vi.fn(() => Promise.resolve()),
    clear: vi.fn(),
    loadRole: vi.fn(),
    checkLecturerStatus: vi.fn()
  }
}));

import { tutorsConnectService } from "../../../src/services/identity/connect/src/services/connect.svelte.ts";
import log from "../../../src/platform/logger/src/index.ts";

describe("courseVisit when the visit cannot be recorded", () => {
  it("logs the failure instead of leaving the rejection unhandled", async () => {
    tutorsConnectService.courseVisit({ courseId: "cs103", hasEnrollment: false, authLevel: 0 } as unknown as Course);
    await vi.waitFor(() => expect(log.error).toHaveBeenCalledWith("Could not record course visit:", expect.objectContaining({ message: "offline" })));
  });
});
