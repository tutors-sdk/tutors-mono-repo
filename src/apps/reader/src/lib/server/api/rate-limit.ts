/**
 * Fixed-window request counters per key (a GitHub login, or a course id), held in this server process.
 *
 * Each reader process counts on its own and forgets on restart: with N reader pods behind a load
 * balancer, a client whose requests are spread across them can make up to N times the limit. The bound
 * is per process, not global. That stops one session flooding a route through one connection; a global
 * limit would need a store shared by the pods (the database or a cache).
 */
export interface RateLimiter {
  /** Counts one request from `key`, and says whether it is within the limit and, if not, how long to wait. */
  take(key: string): { allowed: true } | { allowed: false; retryAfterSeconds: number };
  /** Forgets every count, for tests. */
  reset(): void;
}

export function createRateLimiter(options: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const maxKeys = options.maxKeys ?? 10_000;
  const windows = new Map<string, { start: number; count: number }>();

  /** Drops the windows that have ended, so the map holds at most the keys seen in the last window. */
  function forgetEnded(at: number) {
    for (const [key, window] of windows) if (at - window.start >= options.windowMs) windows.delete(key);
  }

  return {
    take(key) {
      const at = Date.now();
      let window = windows.get(key);
      if (!window || at - window.start >= options.windowMs) {
        if (!window && windows.size >= maxKeys) forgetEnded(at);
        window = { start: at, count: 0 };
        windows.set(key, window);
      }
      if (window.count >= options.limit) {
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((window.start + options.windowMs - at) / 1000)) };
      }
      window.count++;
      return { allowed: true };
    },
    reset() {
      windows.clear();
    }
  };
}

/**
 * Learning events a signed-in student may post to /api/live/activity: 60 a minute. The reader posts one
 * per learning object opened, so a student reading normally stays far below it.
 */
const LIVE_ACTIVITY_PER_MINUTE = 60;
export const liveActivityLimit = createRateLimiter({ limit: LIVE_ACTIVITY_PER_MINUTE, windowMs: 60_000 });

/**
 * Analytics events (a page opened, a 30-second tick) a signed-in student may record: 120 a minute. One tab sends two
 * ticks a minute, so the rest is room for opening pages and for more tabs.
 */
export const analyticsLimit = createRateLimiter({ limit: 120, windowMs: 60_000 });

/** Whiteboard saves a signed-in student may make: 60 a minute. The editor saves at most once every 2 seconds. */
export const whiteboardSaveLimit = createRateLimiter({ limit: 60, windowMs: 60_000 });

/**
 * Visits counted for one course: 60 a minute. Visits need no sign-in, so there is no student to count by, and the
 * reader does not record who a visitor is.
 */
export const courseVisitLimit = createRateLimiter({ limit: 60, windowMs: 60_000 });
