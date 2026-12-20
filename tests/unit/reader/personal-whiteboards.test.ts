import { describe, expect, it, vi } from "vitest";
vi.mock("$app/env/private", () => ({}));
import { MAX_PERSONAL_WHITEBOARDS, personalWhiteboardAllowed, whiteboardRoomId } from "../../../src/apps/reader/src/lib/server/api/store.ts";

/** A Supabase client whose whiteboard_scenes query answers `rooms` and records the LIKE pattern it was given. */
function dbHolding(rooms: string[]) {
  const seen: { pattern?: string; limit?: number } = {};
  const query = {
    select: () => query,
    like: (_column: string, pattern: string) => ((seen.pattern = pattern), query),
    limit: (n: number) => ((seen.limit = n), Promise.resolve({ data: rooms.map((room_id) => ({ room_id })), error: null }))
  };
  return { db: { from: () => query } as never, seen };
}

describe("personalWhiteboardAllowed", () => {
  const room = (n: number, owner = "alice") => whiteboardRoomId(`course-${n}`, `/whiteboard/course-${n}/board`, owner);
  const full = Array.from({ length: MAX_PERSONAL_WHITEBOARDS }, (_, n) => room(n));

  it("asks only for the owner's personal rooms, escaping LIKE's wildcards, and reads one more than the cap", async () => {
    const { db, seen } = dbHolding([]);
    await personalWhiteboardAllowed(db, room(1, "a_b%c"), "a_b%c");
    expect(seen).toEqual({ pattern: "wb-personal:%:a\\_b\\%25c", limit: MAX_PERSONAL_WHITEBOARDS + 1 });
  });

  it("allows a new room below the cap, an existing room at it, and no new room at it", async () => {
    expect(await personalWhiteboardAllowed(dbHolding(full.slice(1)).db, room(0), "alice")).toBe(true);
    expect(await personalWhiteboardAllowed(dbHolding(full).db, room(0), "alice")).toBe(true);
    expect(await personalWhiteboardAllowed(dbHolding(full).db, room(99), "alice")).toBe(false);
  });
});
