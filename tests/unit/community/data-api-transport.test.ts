import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("$app/env/public", () => ({ PUBLIC_ANON_MODE: "" }));
vi.mock("@tutors/logger", () => ({ default: { warn } }));

import { dataApi } from "../../../src/services/data/src/client.ts";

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

const PATH = "/api/courses/a%20course/broken-links";

it("sends a broken page report, and its removal, to the course's own address", async () => {
  const fetch = vi.fn().mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  await dataApi.reportBrokenPage({ courseId: "a course", route: "/note/a/gone", from: "/note/a/here" });
  await dataApi.removeBrokenPage("a course", "/note/a/gone");
  const sent = fetch.mock.calls.map(([path, init]) => [init.method, path, JSON.parse(init.body)]);
  expect(sent).toEqual([
    ["POST", PATH, { route: "/note/a/gone", from: "/note/a/here" }],
    ["DELETE", PATH, { route: "/note/a/gone" }]
  ]);
});

it("reads a course's broken pages, and null when they cannot be read", async () => {
  const brokenPages = [{ route: "/note/a/gone" }];
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ brokenPages })).mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  expect(await dataApi.getBrokenPages("a course")).toEqual(brokenPages);
  expect(fetch.mock.calls[0]![0]).toBe(PATH);
  expect(await dataApi.getBrokenPages("a course")).toBeNull();
  expect(await dataApi.getBrokenPages("a course")).toBeNull();
});
