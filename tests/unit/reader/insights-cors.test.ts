import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ PUBLIC_SUPABASE_URL: "https://supabase.invalid", PUBLIC_ANON_MODE: "FALSE", PUBLIC_TIME_ORIGIN: undefined as string | undefined }));

vi.mock("$app/env/private", () => ({ PRIVATE_SUPABASE_SERVICE_ROLE_KEY: "service-role-key" }));
vi.mock("$app/env/public", () => env);

import { insightsCors } from "../../../src/apps/reader/src/lib/server/insights.ts";

const READER = new URL("https://reader.invalid/api/insights");
const from = (origin: string | null) => new Request(READER, { headers: origin ? { origin } : {} });
const allowed = (origin: string) => ({ "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" });

describe("the origins that may read insights with the reader's session", () => {
  beforeEach(() => {
    env.PUBLIC_TIME_ORIGIN = undefined;
  });

  it("needs no CORS headers for the reader's own pages or a request with no origin", () => {
    expect(insightsCors(from(null), READER)).toEqual({});
    expect(insightsCors(from(READER.origin), READER)).toEqual({});
  });

  it("allows Tutors Time at the reader's default Time origin when PUBLIC_TIME_ORIGIN is not set", () => {
    expect(insightsCors(from("https://time.tutors.dev"), READER)).toEqual(allowed("https://time.tutors.dev"));
  });

  it("allows Tutors Time at PUBLIC_TIME_ORIGIN, trimmed and without its trailing slash, and no longer at the default", () => {
    env.PUBLIC_TIME_ORIGIN = " https://time.invalid/ ";
    expect(insightsCors(from("https://time.invalid"), READER)).toEqual(allowed("https://time.invalid"));
    expect(insightsCors(from("https://time.tutors.dev"), READER)).toBeNull();
  });

  it("refuses any other origin", () => {
    expect(insightsCors(from("https://elsewhere.invalid"), READER)).toBeNull();
    expect(insightsCors(from("https://time.tutors.dev.elsewhere.invalid"), READER)).toBeNull();
  });
});
