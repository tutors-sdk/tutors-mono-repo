import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET/PUT/DELETE /api/courses/[courseid]/playground: a student's handed-in playground.
 * The student is always the session's, whatever the body says; only the course's educators
 * read everyone's; anonymous callers get nothing.
 */

type Row = Record<string, unknown>;

/** Just enough of the Supabase query builder for playground.ts, over one in-memory table. */
function fakeDb() {
  const rows: Row[] = [];
  const db = {
    rows,
    from(table: string) {
      expect(table).toBe("playground_snapshots");
      const filters: [string, unknown][] = [];
      const matching = () => rows.filter((row) => filters.every(([column, value]) => row[column] === value));
      let mode: "select" | "count" | "delete" = "select";
      const query = {
        select(_columns: string, options?: { count?: string; head?: boolean }) {
          if (options?.head) mode = "count";
          return query;
        },
        eq(column: string, value: unknown) {
          filters.push([column, value]);
          return query;
        },
        order() {
          return query;
        },
        limit() {
          const found = matching().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
          return Promise.resolve({ data: found, error: null });
        },
        maybeSingle() {
          return Promise.resolve({ data: matching()[0] ?? null, error: null });
        },
        delete() {
          mode = "delete";
          return query;
        },
        upsert(row: Row) {
          const at = rows.findIndex((r) => r.student_id === row.student_id && r.course_id === row.course_id && r.lo_id === row.lo_id);
          if (at >= 0) rows[at] = row;
          else rows.push(row);
          return Promise.resolve({ error: null });
        },
        then(resolve: (value: unknown) => void) {
          if (mode === "count") return resolve({ count: matching().length, error: null });
          if (mode === "delete") {
            for (const row of matching()) rows.splice(rows.indexOf(row), 1);
            return resolve({ error: null });
          }
          return resolve({ data: matching(), error: null });
        }
      };
      return query;
    }
  };
  return db;
}

const state = vi.hoisted(() => ({ db: null as unknown, educators: ["grace"] }));

vi.mock("../../../src/apps/reader/src/lib/server/api/service-client.ts", () => ({ serviceClient: () => state.db }));
vi.mock("../../../src/apps/reader/src/lib/server/api/access.ts", () => ({
  authorize: async (actor: { login: string } | null, action: string) => action === "playground:view" && !!actor && state.educators.includes(actor.login)
}));

const route = await import("../../../src/apps/reader/src/routes/api/courses/[courseid]/playground/+server.ts");

const actor = (login: string, name = login) => ({ login, name, email: null, image: null });

const workspace = { loRoute: "/playground/course.test/playground-01", runtime: "python", entry: "main.py", files: [{ path: "main.py", content: "print(1)" }], lastOutput: "1\n", lastOk: true };

async function call(method: "GET" | "PUT" | "DELETE", login: string | null, options: { body?: unknown; query?: string; courseid?: string } = {}) {
  const handler = route[method] as (event: unknown) => Promise<Response>;
  const url = new URL(`https://reader.test/api/courses/course.test/playground${options.query ?? ""}`);
  const request = new Request(url, {
    method,
    headers: options.body === undefined ? undefined : { "content-type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  try {
    return await handler({ request, url, params: { courseid: options.courseid ?? "course.test" }, locals: { actor: login ? actor(login) : null } });
  } catch (thrown) {
    const e = thrown as { status?: number; body?: { message?: string } };
    if (typeof e.status === "number") return new Response(JSON.stringify(e.body ?? {}), { status: e.status });
    throw thrown;
  }
}

let db: ReturnType<typeof fakeDb>;
beforeEach(() => {
  db = fakeDb();
  state.db = db;
  state.educators = ["grace"];
});

describe("handing in a playground", () => {
  it("stores the workspace under the session's student, whatever the body claims", async () => {
    const response = await call("PUT", "ada", { body: { ...workspace, studentId: "mallory", student_id: "mallory", live: true } });
    expect(response.status).toBe(204);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ student_id: "ada", course_id: "course.test", lo_id: workspace.loRoute, runtime: "python", last_ok: true, live: true });
  });

  it("refuses anonymous callers, and every malformed hand-in", async () => {
    expect((await call("PUT", null, { body: workspace })).status).toBe(401);
    expect((await call("PUT", "ada", { body: { ...workspace, runtime: "java" } })).status).toBe(400);
    expect((await call("PUT", "ada", { body: { ...workspace, files: [] } })).status).toBe(400);
    expect((await call("PUT", "ada", { body: { ...workspace, files: [{ path: "../etc/passwd", content: "" }] } })).status).toBe(400);
    expect((await call("PUT", "ada", { body: { ...workspace, lastOk: "yes" } })).status).toBe(400);
    expect((await call("PUT", "ada", { body: workspace, courseid: "../x" })).status).toBe(400);
    expect(db.rows).toHaveLength(0);
  });

  it("replaces the student's earlier hand-in rather than adding another", async () => {
    await call("PUT", "ada", { body: workspace });
    await call("PUT", "ada", { body: { ...workspace, lastOutput: "2\n" } });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].last_output).toBe("2\n");
  });

  it("caps how many playgrounds one student keeps", async () => {
    const { MAX_SNAPSHOTS_PER_STUDENT } = await import("../../../src/apps/reader/src/lib/server/api/playground.ts");
    for (let i = 0; i < MAX_SNAPSHOTS_PER_STUDENT; i++) db.rows.push({ student_id: "ada", course_id: "course.test", lo_id: `/playground/x/${i}` });
    expect((await call("PUT", "ada", { body: workspace })).status).toBe(409);
    // An exercise already handed in can still be handed in again.
    expect((await call("PUT", "ada", { body: { ...workspace, loRoute: "/playground/x/0" } })).status).toBe(204);
  });
});

describe("reading hand-ins", () => {
  beforeEach(async () => {
    await call("PUT", "ada", { body: workspace });
    await call("PUT", "bob", { body: { ...workspace, lastOk: false, lastOutput: "NameError" } });
  });

  it("gives a student their own hand-in and nobody else's", async () => {
    const response = await call("GET", "ada", { query: `?route=${encodeURIComponent(workspace.loRoute)}` });
    const { snapshot } = await response.json();
    expect(snapshot).toMatchObject({ studentId: "ada", lastOutput: "1\n", lastOk: true, live: false });
  });

  it("lists every hand-in for the course's educators, with the output each student last saw", async () => {
    const response = await call("GET", "grace", { query: `?route=${encodeURIComponent(workspace.loRoute)}&all=true` });
    expect(response.status).toBe(200);
    const { snapshots } = await response.json();
    expect(snapshots.map((s: { studentId: string }) => s.studentId).sort()).toEqual(["ada", "bob"]);
    expect(snapshots.find((s: { studentId: string }) => s.studentId === "bob")).toMatchObject({ lastOk: false, lastOutput: "NameError" });
  });

  it("refuses everyone's hand-ins to a student, and anything to an anonymous caller", async () => {
    expect((await call("GET", "ada", { query: `?route=${encodeURIComponent(workspace.loRoute)}&all=true` })).status).toBe(403);
    expect((await call("GET", null, { query: `?route=${encodeURIComponent(workspace.loRoute)}` })).status).toBe(401);
    expect((await call("GET", "ada")).status).toBe(400);
  });
});

describe("withdrawing a hand-in", () => {
  it("removes only the session's own hand-in", async () => {
    await call("PUT", "ada", { body: workspace });
    await call("PUT", "bob", { body: workspace });
    expect((await call("DELETE", "ada", { body: { loRoute: workspace.loRoute, studentId: "bob" } })).status).toBe(204);
    expect(db.rows.map((row) => row.student_id)).toEqual(["bob"]);
    expect((await call("DELETE", null, { body: { loRoute: workspace.loRoute } })).status).toBe(401);
  });
});

describe("the playground_snapshots migration", () => {
  it("turns row-level security on and grants the anonymous role nothing", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("operate/supabase/migrations/20261210000200_create_playground_snapshots.sql", "utf8");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).not.toMatch(/CREATE POLICY/i);
  });
});
