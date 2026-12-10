import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("$app/env/public", () => ({ PUBLIC_ANON_MODE: "" }));
vi.mock("@tutors/logger", () => ({ default: { warn } }));

import { dataApi } from "../../../packages/svelte/data-api/src/client.ts";

beforeEach(() => warn.mockClear());
afterEach(() => vi.unstubAllGlobals());

it.each([200, 401, 503, 403, 500])("returns HTTP %s and warns only for unexpected failures", async (status) => {
  const response = new Response(null, { status });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  expect(await dataApi.changeMyStatus({ sentiment: "happy" })).toBe(response);
  if (status === 403 || status === 500) {
    expect(warn).toHaveBeenCalledExactlyOnceWith("Data API call failed", { method: "PATCH", path: "/api/me", status });
  } else {
    expect(warn).not.toHaveBeenCalled();
  }
});

it.each([new Error("offline"), "offline"])("returns null and reports a network failure: %s", async (error) => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(error));
  expect(await dataApi.changeMyStatus({ sentiment: "happy" })).toBeNull();
  expect(warn).toHaveBeenCalledExactlyOnceWith("Data API unreachable", { method: "PATCH", path: "/api/me", error: "offline" });
});

it("hands in, reads, lists and withdraws a playground through the course's playground route", async () => {
  const calls: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method ?? "GET", body: init.body === undefined ? undefined : JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ snapshot: null, snapshots: [] }), { status: 200 });
    })
  );
  const handIn = { courseId: "web dev", loRoute: "/playground/web/p1", runtime: "python" as const, entry: "main.py", files: [{ path: "main.py", content: "1" }], lastOutput: "", lastOk: null, live: false };
  await dataApi.handInPlayground(handIn);
  await dataApi.withdrawPlayground("web dev", "/playground/web/p1");
  expect(await dataApi.getPlaygroundSnapshot("web dev", "/playground/web/p1")).toEqual({ snapshot: null, snapshots: [] });
  await dataApi.listPlaygroundSnapshots("web dev", "/playground/web/p1");
  const { courseId: _courseId, ...body } = handIn;
  expect(calls).toEqual([
    { url: "/api/courses/web%20dev/playground", method: "PUT", body },
    { url: "/api/courses/web%20dev/playground", method: "DELETE", body: { loRoute: "/playground/web/p1" } },
    { url: "/api/courses/web%20dev/playground?route=%2Fplayground%2Fweb%2Fp1", method: "GET", body: undefined },
    { url: "/api/courses/web%20dev/playground?route=%2Fplayground%2Fweb%2Fp1&all=true", method: "GET", body: undefined }
  ]);
});
