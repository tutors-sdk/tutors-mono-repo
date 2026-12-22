import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  db: null as unknown,
  educators: new Set<string>(),
  unavailable: false,
  origins: ["https://time.test"],
  published: [] as { kind: string; value: unknown }[],
  publishFails: false,
  anon: "FALSE"
}));

vi.mock("$app/env/public", () => ({
  get PUBLIC_ANON_MODE() {
    return state.anon;
  }
}));
vi.mock("../../../src/apps/reader/src/lib/server/api/service-client.ts", () => ({ serviceClient: () => state.db }));
vi.mock("../../../src/apps/reader/src/lib/server/api/access.ts", async () => {
  const { AuthorizationUnavailableError } = await import("../../../src/apps/reader/src/lib/server/api/authorization.ts");
  const can = async (actor: { login: string } | null) => {
    if (state.unavailable) throw new AuthorizationUnavailableError("down");
    return !!actor && state.educators.has(actor.login);
  };
  return {
    authorization: () => ({ can }),
    authorize: async (actor: { login: string } | null) => can(actor),
    allowedOrigins: () => state.origins
  };
});
vi.mock("../../../src/services/community/src/services/course-signals.server.ts", async (original) => {
  const real = await original<typeof import("../../../src/services/community/src/services/course-signals.server.ts")>();
  return {
    ...real,
    publishNotice: async (_db: unknown, notice: unknown) => {
      if (state.publishFails) throw new Error("broker down");
      state.published.push({ kind: "notice", value: notice });
    },
    publishSnippetShared: async (_db: unknown, ping: unknown) => {
      if (state.publishFails) throw new Error("broker down");
      state.published.push({ kind: "snippet", value: ping });
    }
  };
});

import { GET, OPTIONS, POST } from "../../../src/apps/reader/src/routes/api/gists/+server.ts";
import { POST as NOTICE } from "../../../src/apps/reader/src/routes/api/courses/[courseid]/notices/+server.ts";
import { fakeSnippetDb } from "./snippet-db.ts";

type Event = Parameters<typeof POST>[0];

function event(method: string, path: string, { body, login = "student", origin, params = {} }: { body?: unknown; login?: string | null; origin?: string; params?: Record<string, string> } = {}): Event {
  const url = new URL(path, "https://reader.test");
  const headers = new Headers();
  if (body !== undefined) headers.set("content-type", "application/json");
  if (origin) headers.set("origin", origin);
  const request = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { request, url, params, locals: { actor: login ? { login, name: login === "lecturer" ? "Dr Smith" : null, email: null, image: null } : null } } as unknown as Event;
}

async function status(run: Promise<Response>): Promise<number> {
  try {
    return (await run).status;
  } catch (thrown) {
    const e = thrown as { status?: number };
    if (typeof e.status === "number") return e.status;
    throw thrown;
  }
}

const share = { courseId: "cs101", filename: "error.txt", content: "TypeError", title: "Step 3", loRoute: "/lab/cs101/lab-01", loTitle: "Lab 1" };

beforeEach(() => {
  state.db = fakeSnippetDb();
  state.educators = new Set(["lecturer"]);
  state.unavailable = false;
  state.published = [];
  state.publishFails = false;
  state.anon = "FALSE";
});

describe("POST /api/gists", () => {
  it("saves the snippet under the session's login and pings without content", async () => {
    const response = await POST(event("POST", "/api/gists", { body: share }));
    expect(response.status).toBe(201);
    const saved = (state.db as ReturnType<typeof fakeSnippetDb>).rows;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ course_id: "cs101", student_id: "student", filename: "error.txt", content: "TypeError", title: "Step 3", lo_route: "/lab/cs101/lab-01", lo_title: "Lab 1" });
    expect(state.published).toEqual([{ kind: "snippet", value: { id: saved[0].id, courseId: "cs101", sentAt: expect.any(Number) } }]);
  });

  it("keeps the snippet when the ping fails", async () => {
    state.publishFails = true;
    expect(await status(POST(event("POST", "/api/gists", { body: share })))).toBe(201);
  });

  it("stores empty optional fields as null", async () => {
    await POST(event("POST", "/api/gists", { body: { courseId: "cs101", filename: "a.txt", content: "x", title: "", loRoute: "" } }));
    expect((state.db as ReturnType<typeof fakeSnippetDb>).rows[0]).toMatchObject({ title: null, lo_route: null, lo_title: null });
  });

  it.each([
    ["signed out", { login: null, body: share }, 401],
    ["no course", { body: { ...share, courseId: "" } }, 400],
    ["no file name", { body: { ...share, filename: "" } }, 400],
    ["no content", { body: { ...share, content: "   " } }, 400],
    ["content not text", { body: { ...share, content: 3 } }, 400],
    ["title too long", { body: { ...share, title: "t".repeat(501) } }, 400],
    ["malformed route", { body: { ...share, loRoute: "<script>" } }, 400],
    ["over 400 KB", { body: { ...share, content: "x".repeat(400_001) } }, 413]
  ] as const)("refuses %s", async (_name, options, expected) => {
    expect(await status(POST(event("POST", "/api/gists", options as never)))).toBe(expected);
    expect(state.published).toEqual([]);
  });

  it("refuses in anonymous mode", async () => {
    state.anon = "TRUE";
    expect(await status(POST(event("POST", "/api/gists", { body: share })))).toBe(403);
  });

  it("allows three an hour, then answers 429", async () => {
    for (let i = 0; i < 3; i++) expect(await status(POST(event("POST", "/api/gists", { body: share })))).toBe(201);
    expect(await status(POST(event("POST", "/api/gists", { body: share })))).toBe(429);
  });

  it("answers 503 when saving is not configured, and 500 when the write fails", async () => {
    state.db = null;
    expect(await status(POST(event("POST", "/api/gists", { body: share })))).toBe(503);
    state.db = fakeSnippetDb({ failInsert: true });
    expect(await status(POST(event("POST", "/api/gists", { body: share })))).toBe(500);
  });
});

describe("GET /api/gists", () => {
  beforeEach(async () => {
    await POST(event("POST", "/api/gists", { body: share }));
  });

  it("gives the course's educator its snippets, cross-origin with credentials", async () => {
    const response = await GET(event("GET", "/api/gists?courseId=cs101", { login: "lecturer", origin: "https://time.test" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://time.test");
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const rows = await response.json();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ student_id: "student", avatar_url: "https://avatars.test/student.png" });
  });

  it.each([
    ["a student", { login: "student" }, 403],
    ["no session", { login: null }, 401],
    ["an origin not allowed", { login: "lecturer", origin: "https://evil.test" }, 403]
  ] as const)("refuses %s", async (_name, options, expected) => {
    expect((await GET(event("GET", "/api/gists?courseId=cs101", options))).status).toBe(expected);
  });

  it("answers 400 without a course, 503 when educators cannot be read or saving is off, 502 when the read fails", async () => {
    expect((await GET(event("GET", "/api/gists", { login: "lecturer" }))).status).toBe(400);
    state.unavailable = true;
    expect((await GET(event("GET", "/api/gists?courseId=cs101", { login: "lecturer" }))).status).toBe(503);
    state.unavailable = false;
    state.db = null;
    expect((await GET(event("GET", "/api/gists?courseId=cs101", { login: "lecturer" }))).status).toBe(503);
    state.db = fakeSnippetDb({ failSelect: true });
    expect((await GET(event("GET", "/api/gists?courseId=cs101", { login: "lecturer" }))).status).toBe(502);
  });

  it("rethrows an unexpected authorization failure", async () => {
    state.educators = { has: () => { throw new Error("boom"); } } as never;
    await expect(GET(event("GET", "/api/gists?courseId=cs101", { login: "lecturer" }))).rejects.toThrow("boom");
  });

  it("answers the time app's preflight and refuses another origin's", async () => {
    const ok = await OPTIONS(event("OPTIONS", "/api/gists", { origin: "https://time.test" }));
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-methods")).toBe("GET");
    expect((await OPTIONS(event("OPTIONS", "/api/gists", { origin: "https://evil.test" }))).status).toBe(403);
  });
});

describe("POST /api/courses/:courseid/notices", () => {
  const notice = { title: "Quiz is open", description: "Head to Lab 02.", actionUrl: "/lab/cs101/lab-02", actionLabel: "Start" };
  const send = (body: unknown, login: string | null = "lecturer", courseid = "cs101") => NOTICE(event("POST", `/api/courses/${courseid}/notices`, { body, login, params: { courseid } }));

  it("publishes an educator's notice with their name", async () => {
    const response = await send(notice);
    expect(response.status).toBe(202);
    expect(state.published).toEqual([{ kind: "notice", value: { ...notice, id: expect.any(String), courseId: "cs101", senderName: "Dr Smith", sentAt: expect.any(Number) } }]);
  });

  it("names the sender by login when they have no name, and accepts an https link", async () => {
    state.educators.add("ta");
    await send({ ...notice, actionUrl: "https://example.test/quiz", actionLabel: "" }, "ta");
    expect(state.published[0].value).toMatchObject({ senderName: "ta", actionUrl: "https://example.test/quiz", actionLabel: undefined });
  });

  it("allows one a minute per educator and course", async () => {
    state.educators.add("other");
    expect(await status(send(notice, "other", "cs102"))).toBe(202);
    expect(await status(send(notice, "other", "cs102"))).toBe(429);
    expect(await status(send(notice, "other", "cs103"))).toBe(202);
  });

  it.each([
    ["signed out", notice, null, 401],
    ["a student", notice, "student", 403],
    ["no title", { ...notice, title: "" }, "lecturer", 400],
    ["a long description", { ...notice, description: "d".repeat(281) }, "lecturer", 400],
    ["a javascript link", { ...notice, actionUrl: "javascript:alert(1)" }, "lecturer", 400],
    ["a protocol-relative link", { ...notice, actionUrl: "//evil.test" }, "lecturer", 400],
    ["not a link", { ...notice, actionUrl: "not a url" }, "lecturer", 400],
    ["a long label", { ...notice, actionLabel: "l".repeat(25) }, "lecturer", 400]
  ] as const)("refuses %s", async (_name, body, login, expected) => {
    expect(await status(send(body, login, `course-${expected}-${String(login)}`))).toBe(expected);
  });

  it("answers 400 for a malformed course id and 502 when publishing fails", async () => {
    expect(await status(send(notice, "lecturer", "bad..id"))).toBe(400);
    state.publishFails = true;
    expect(await status(send(notice, "lecturer", "cs199"))).toBe(502);
  });
});
