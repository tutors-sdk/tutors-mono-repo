import { afterEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "../../../src/apps/reader/src/lib/server/api/rate-limit.ts";

describe("createRateLimiter", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows the limit within a window, refuses the next with the seconds left, and allows again in the next window", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 0 });
    const limiter = createRateLimiter({ limit: 2, windowMs: 10_000 });
    expect(limiter.take("alice")).toEqual({ allowed: true });
    expect(limiter.take("alice")).toEqual({ allowed: true });
    vi.setSystemTime(2_500);
    expect(limiter.take("alice")).toEqual({ allowed: false, retryAfterSeconds: 8 });
    expect(limiter.take("bob")).toEqual({ allowed: true });
    vi.setSystemTime(10_000);
    expect(limiter.take("alice")).toEqual({ allowed: true });
  });

  it("forgets ended windows when it holds as many keys as it may, and keeps the ones still running", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 0 });
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000, maxKeys: 2 });
    limiter.take("a");
    vi.setSystemTime(500);
    limiter.take("b");
    vi.setSystemTime(1_200);
    expect(limiter.take("c")).toEqual({ allowed: true });
    expect(limiter.take("b")).toEqual({ allowed: false, retryAfterSeconds: 1 });
    limiter.reset();
    expect(limiter.take("b")).toEqual({ allowed: true });
  });
});
