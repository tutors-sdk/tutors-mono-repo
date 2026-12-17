import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { choiceToShare, recordPresenceChoice } from "../../../src/services/identity/connect/src/services/presenceChoice.ts";

/** A browser's localStorage, or one that refuses every write as a full or blocked store does. */
function storage(refuseWrites = false): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refuseWrites) throw new Error("QuotaExceededError");
      items.set(key, value);
    }
  } as Storage;
}

describe("presence choice", () => {
  beforeEach(() => vi.stubGlobal("localStorage", storage()));
  afterEach(() => vi.unstubAllGlobals());

  it("is no choice until the student makes one, and then the one they made", () => {
    expect(choiceToShare("alice")).toBeNull();
    recordPresenceChoice("alice", true);
    expect(choiceToShare("alice")).toBe(true);
    recordPresenceChoice("alice", false);
    expect(choiceToShare("alice")).toBe(false);
    expect(choiceToShare("bob")).toBeNull();
  });

  it("keeps the analytics choice stored beside it, in the privacy choices' shape", () => {
    localStorage.setItem("tutors-consent:alice", JSON.stringify({ analytics: true, presence: false, decidedAt: "2026-01-01T00:00:00.000Z" }));
    recordPresenceChoice("alice", true);
    expect(JSON.parse(localStorage.getItem("tutors-consent:alice")!)).toMatchObject({ analytics: true, presence: true });
  });

  it("reads an unreadable or malformed choice as none", () => {
    localStorage.setItem("tutors-consent:alice", "{not json");
    expect(choiceToShare("alice")).toBeNull();
    localStorage.setItem("tutors-consent:alice", JSON.stringify({ presence: "yes" }));
    expect(choiceToShare("alice")).toBeNull();
    localStorage.setItem("tutors-consent:alice", "7");
    expect(choiceToShare("alice")).toBeNull();
  });

  it("does not throw when the browser refuses to store the choice", () => {
    vi.stubGlobal("localStorage", storage(true));
    expect(() => recordPresenceChoice("alice", true)).not.toThrow();
  });
});
