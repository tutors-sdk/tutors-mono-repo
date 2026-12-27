import { expect, it, vi } from "vitest";
import { writeLock } from "../../../src/apps/reader/src/lib/server/api/store.ts";

const lock = { login: "lecturer", courseId: "pf1", loRoute: "/topic/pf1/topic-01", locked: true };
const missingColumn = { code: "PGRST204", message: "Could not find the 'release_at' column" };

/** A table that answers each upsert with the next of `errors`. */
function table(...errors: unknown[]) {
  const upsert = vi.fn(async (_row: Record<string, unknown>, _options: unknown) => ({ error: errors.shift() ?? null }));
  return { upsert, db: { from: () => ({ upsert }) } as never };
}

it("saves a lock without a schedule on a database that has no release_at column yet", async () => {
  const { db, upsert } = table(missingColumn);
  expect(await writeLock(db, { ...lock, releaseAt: null })).toBeNull();
  expect(upsert).toHaveBeenCalledTimes(2);
  expect(upsert.mock.calls[0][0]).toMatchObject({ release_at: null });
  expect(upsert.mock.calls[1][0]).toMatchObject({ course_id: "pf1", lo_route: lock.loRoute, locked: true, locked_by: "lecturer" });
  expect(upsert.mock.calls[1][0]).not.toHaveProperty("release_at");
});

it("reports a schedule it cannot keep instead of saving the lock without it", async () => {
  const { db, upsert } = table(missingColumn);
  expect(await writeLock(db, { ...lock, releaseAt: "2027-01-11T09:00:00.000Z" })).toBe(missingColumn);
  expect(upsert).toHaveBeenCalledTimes(1);
});

it("does not try again after any other error", async () => {
  const offline = { code: "57P01", message: "offline" };
  const { db, upsert } = table(offline);
  expect(await writeLock(db, { ...lock, releaseAt: null })).toBe(offline);
  expect(upsert).toHaveBeenCalledTimes(1);
});
