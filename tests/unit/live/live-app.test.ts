import { afterAll, describe, expect, it, vi } from "vitest";
import type { LiveEvent } from "@tutors/live-events";

/**
 * The live app's own code: the read routes, the ingest door, the SSE stream,
 * the dashboard's fetch client and its formatting helpers. The app runs on the
 * in-memory drivers here, which is what a deployment with no LIVE_* variables
 * gets, so the routes are exercised against the real pipeline.
 */

vi.mock("$app/env/private", () => ({
  LIVE_BUS: undefined,
  LIVE_HOT_STORE: undefined,
  LIVE_WAREHOUSE: undefined,
  LIVE_REDIS_URL: undefined,
  LIVE_DATABASE_URL: undefined,
  LIVE_INGEST_IN_PROCESS: undefined,
  LIVE_RETENTION_DAYS: undefined,
  LIVE_TERMS: undefined
}));

const { liveContext } = await import("../../../src/apps/live/src/lib/server/live.ts");
const { cached, cacheHeaders, CACHE_TTL_MS } = await import("../../../src/apps/live/src/lib/server/cache.ts");
const format = await import("../../../src/apps/live/src/lib/format.ts");
const client = await import("../../../src/apps/live/src/lib/client/live-api.ts");
const events = await import("../../../src/apps/live/src/routes/api/live/events/+server.ts");
const now = await import("../../../src/apps/live/src/routes/api/live/now/+server.ts");
const stats = await import("../../../src/apps/live/src/routes/api/live/stats/+server.ts");
const activity = await import("../../../src/apps/live/src/routes/api/live/activity/+server.ts");
const heatmap = await import("../../../src/apps/live/src/routes/api/live/heatmap/+server.ts");
const observations = await import("../../../src/apps/live/src/routes/api/live/observations/+server.ts");
const courses = await import("../../../src/apps/live/src/routes/api/live/courses/+server.ts");
const stream = await import("../../../src/apps/live/src/routes/api/live/stream/+server.ts");

type Handler = (event: never) => Response | Promise<Response>;
const call = (handler: unknown, path: string, init?: RequestInit) => {
  const url = new URL(path, "http://live.test");
  return (handler as Handler)({ url, request: new Request(url, init) } as never);
};
const statusOf = async (work: () => unknown) => {
  try {
    await work();
  } catch (thrown) {
    return (thrown as { status?: number }).status;
  }
  return undefined;
};

afterAll(async () => {
  const context = await liveContext();
  await context.ingestor?.stop?.();
});

describe("live app: the pipeline it owns", () => {
  it("builds one pipeline on the memory drivers and runs the consumer in process", async () => {
    const first = await liveContext();
    expect(await liveContext()).toBe(first);
    expect([first.bus.kind, first.hot.kind, first.warehouse.kind]).toEqual(["memory", "memory", "memory"]);
    expect(first.ingestor).toBeDefined();
  });
});

describe("live app: routes", () => {
  it("answers the preflight and takes a valid batch through the ingest door", async () => {
    expect((await (events.OPTIONS as Handler)({} as never)).status).toBe(204);
    const batch: LiveEvent[] = [{ type: "course.opened", ts: new Date().toISOString(), sid: "s1", course: "cs101" }];
    const response = await call(events.POST, "/api/live/events", { method: "POST", body: JSON.stringify(batch), headers: { "content-type": "application/json" } });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ accepted: 1, rejected: 0 });
  });

  it("serves every read route with a public cache header", async () => {
    for (const [handler, path] of [
      [now.GET, "/api/live/now"],
      [stats.GET, "/api/live/stats?range=today&course=cs101"],
      [activity.GET, "/api/live/activity?range=7d"],
      [heatmap.GET, "/api/live/heatmap?kind=service&range=30d"],
      [observations.GET, "/api/live/observations?range=today"],
      [courses.GET, "/api/live/courses"]
    ] as const) {
      const response = await call(handler, path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("cache-control"), path).toMatch(/^public, max-age=\d+$/);
    }
    const body = (await (await call(courses.GET, "/api/live/courses")).json()) as { courses: string[] };
    expect(Array.isArray(body.courses)).toBe(true);
  });

  it("refuses a range or heat map it does not know with 400", async () => {
    expect(await statusOf(() => call(stats.GET, "/api/live/stats?range=forever"))).toBe(400);
    expect(await statusOf(() => call(activity.GET, "/api/live/activity?range=forever"))).toBe(400);
    expect(await statusOf(() => call(observations.GET, "/api/live/observations?range=forever"))).toBe(400);
    expect(await statusOf(() => call(heatmap.GET, "/api/live/heatmap?kind=nonsense"))).toBe(400);
    expect(await statusOf(() => call(heatmap.GET, "/api/live/heatmap?kind=service&range=forever"))).toBe(400);
  });

  it("streams a now snapshot first, then another after the bus moves, and stops on abort", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    try {
      const abort = new AbortController();
      const url = new URL("http://live.test/api/live/stream");
      const response = await (stream.GET as Handler)({ url, request: new Request(url, { signal: abort.signal }) } as never);
      expect(response.headers.get("content-type")).toBe("text/event-stream");
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      expect(decoder.decode((await reader.read()).value)).toMatch(/^event: now\ndata: \{/);

      const { bus } = await liveContext();
      await bus.publish([{ type: "course.opened", ts: new Date().toISOString(), sid: "s2", course: "cs101" }]);
      await bus.publish([{ type: "course.opened", ts: new Date().toISOString(), sid: "s3", course: "cs101" }]);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(decoder.decode((await reader.read()).value)).toMatch(/^event: now\n/);

      await vi.advanceTimersByTimeAsync(25_000);
      expect(decoder.decode((await reader.read()).value)).toBe(": keep-alive\n\n");

      abort.abort();
      expect((await reader.read()).done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops cleanly when the client cancels the stream", async () => {
    const url = new URL("http://live.test/api/live/stream");
    const response = await (stream.GET as Handler)({ url, request: new Request(url) } as never);
    const reader = response.body!.getReader();
    await reader.read();
    await expect(reader.cancel()).resolves.toBeUndefined();
  });
});

describe("live app: the read cache", () => {
  it("shares one computation per window and recomputes after it", async () => {
    const compute = vi.fn(async () => Math.random());
    const first = await cached("k", 1_000, compute, 0);
    expect(await cached("k", 1_000, compute, 999)).toBe(first);
    expect(compute).toHaveBeenCalledTimes(1);
    await cached("k", 1_000, compute, 1_000);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("never serves a failure for the rest of the window", async () => {
    await expect(cached("bad", 1_000, () => Promise.reject(new Error("down")), 0)).rejects.toThrow("down");
    expect(await cached("bad", 1_000, async () => "up", 1)).toBe("up");
  });

  it("turns a TTL into whole seconds", () => {
    expect(cacheHeaders(CACHE_TTL_MS.stats)).toEqual({ "cache-control": "public, max-age=30" });
    expect(cacheHeaders(1_499)).toEqual({ "cache-control": "public, max-age=1" });
  });
});

describe("live app: formatting", () => {
  it("formats durations at each scale", () => {
    expect(format.duration(Number.NaN)).toBe("-");
    expect(format.duration(0)).toBe("-");
    expect(format.duration(42.4)).toBe("42s");
    expect(format.duration(65)).toBe("1m 05s");
    expect(format.duration(3_600 + 5 * 60)).toBe("1h 05m");
  });

  it("says how long ago, falling back to a date after a week", () => {
    const at = new Date("2026-09-17T12:00:00Z");
    const ago = (seconds: number) => new Date(at.getTime() - seconds * 1000).toISOString();
    expect(format.since(null, at)).toBe("never");
    expect(format.since("not a date", at)).toBe("never");
    expect(format.since(ago(5), at)).toBe("just now");
    expect(format.since(ago(-60), at)).toBe("just now");
    expect(format.since(ago(10), at)).toBe("10s ago");
    expect(format.since(ago(59), at)).toBe("59s ago");
    expect(format.since(ago(60), at)).toBe("1m ago");
    expect(format.since(ago(59 * 60), at)).toBe("59m ago");
    expect(format.since(ago(3 * 3600), at)).toBe("3h ago");
    expect(format.since(ago(7 * 86_400), at)).toBe("7d ago");
    expect(format.since(ago(9 * 86_400), at)).toBe(new Date(at.getTime() - 9 * 86_400_000).toLocaleDateString(undefined, { day: "numeric", month: "short" }));
  });

  it("formats counts, percentages, days and labels", () => {
    expect(format.count(1234.6)).toBe(new Intl.NumberFormat().format(1235));
    expect(format.percent(Number.POSITIVE_INFINITY)).toBe("0%");
    expect(format.percent(-1)).toBe("0%");
    expect(format.percent(0.426)).toBe("43%");
    expect(format.shortDay("nonsense")).toBe("nonsense");
    expect(format.shortDay("2026-09-14")).toBe(new Date("2026-09-14T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }));
    expect(format.loLabel("/lab/cs101/lab-1/")).toBe("lab-1");
    expect(format.loLabel("/")).toBe("/");
  });
});

describe("live app: the dashboard's client", () => {
  const answering = (body: unknown, status = 200) => vi.fn(async (_path: string) => new Response(JSON.stringify(body), { status }));

  it("asks each route with only the parameters that are set", async () => {
    const fetcher = answering({ observations: ["o"], courses: ["c"] });
    await client.fetchNow(fetcher as never);
    await client.fetchStats("today", null, fetcher as never);
    await client.fetchActivity("7d", "cs101", fetcher as never);
    await client.fetchHeatmap("course", "30d", null, fetcher as never);
    expect(await client.fetchObservations("today", fetcher as never)).toEqual(["o"]);
    expect(await client.fetchCourses(fetcher as never)).toEqual(["c"]);
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
      "/api/live/now",
      "/api/live/stats?range=today",
      "/api/live/activity?range=7d&course=cs101",
      "/api/live/heatmap?kind=course&range=30d",
      "/api/live/observations?range=today",
      "/api/live/courses"
    ]);
  });

  it("throws with the route and status when a route fails", async () => {
    await expect(client.fetchNow(answering({}, 503) as never)).rejects.toThrow("/api/live/now answered 503");
  });

  it("polls every ten seconds where there is no EventSource", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ active: 1 }))).mockRejectedValueOnce(new Error("offline"));
    try {
      const snapshots: unknown[] = [];
      const errors: unknown[] = [];
      const stop = client.subscribeNow((s) => snapshots.push(s), (e) => errors.push(e));
      await vi.advanceTimersByTimeAsync(10_000);
      await vi.advanceTimersByTimeAsync(10_000);
      stop();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(snapshots).toEqual([{ active: 1 }]);
      expect(errors).toHaveLength(1);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      fetchSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it("listens for now events over SSE and closes on stop", () => {
    const listeners = new Map<string, (event: { data: string }) => void>();
    const instances: { url: string; closed: boolean; onerror?: (e: unknown) => void }[] = [];
    class FakeEventSource {
      url: string;
      closed = false;
      onerror?: (e: unknown) => void;
      constructor(url: string) {
        this.url = url;
        instances.push(this);
      }
      addEventListener(name: string, listener: (event: { data: string }) => void) {
        listeners.set(name, listener);
      }
      close() {
        this.closed = true;
      }
    }
    vi.stubGlobal("EventSource", FakeEventSource);
    try {
      const snapshots: unknown[] = [];
      const errors: unknown[] = [];
      const stop = client.subscribeNow((s) => snapshots.push(s), (e) => errors.push(e));
      expect(instances[0]!.url).toBe("/api/live/stream");
      listeners.get("now")!({ data: '{"active":2}' });
      listeners.get("now")!({ data: "not json" });
      instances[0]!.onerror?.("dropped");
      stop();
      expect(snapshots).toEqual([{ active: 2 }]);
      expect(errors).toHaveLength(2);
      expect(instances[0]!.closed).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
