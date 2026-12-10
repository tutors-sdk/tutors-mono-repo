import { afterEach, expect, it, vi } from "vitest";

vi.mock("$app/env/public", () => ({ PUBLIC_ANON_MODE: "", PUBLIC_SUPABASE_URL: "", PUBLIC_SUPABASE_ANON_KEY: "" }));
import { updateTutorsConnectUserOnlineStatus } from "../../../packages/svelte/community/src/utils/supabase-client.ts";

afterEach(() => vi.unstubAllGlobals());

it.each([200, 401])("does not reject an online-status update on HTTP %s", async (status) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
  await expect(updateTutorsConnectUserOnlineStatus("student", "online")).resolves.toBeUndefined();
});

it("reports a failed online-status save to its caller", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
  await expect(updateTutorsConnectUserOnlineStatus("student", "online")).rejects.toThrow("Saving the online status failed with status 503");
});

it("tolerates an offline transport without throwing", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  await expect(updateTutorsConnectUserOnlineStatus("student", "offline")).resolves.toBeUndefined();
});

import { addOrUpdateStudent, getTutorsConnectUserSentiment, updateTutorsConnectUserSentiment } from "../../../packages/svelte/community/src/utils/supabase-client.ts";
import type { TutorsId } from "../../../packages/svelte/runes/src/index.svelte.ts";

const sentBody = (fetcher: ReturnType<typeof vi.fn>) => JSON.parse(String((fetcher.mock.calls[0]![1] as RequestInit).body)) as Record<string, unknown>;

it.each([200, 401, 503])("does not reject a student record save on HTTP %s", async (status) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
  await expect(addOrUpdateStudent({ login: "student", share: "true" } as TutorsId)).resolves.toBeUndefined();
});

it("reports any other failed student record save to its caller", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
  await expect(addOrUpdateStudent({ login: "student" } as TutorsId)).rejects.toThrow("Saving the student record failed with status 500");
});

it("saves a known sentiment and the sharing choice, and drops an unknown sentiment", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  await addOrUpdateStudent({ login: "student", share: "false", sentiment: "  nonsense " } as TutorsId);
  expect(sentBody(fetcher)).toEqual({ onlineStatus: "offline" });
});

it("saves online, with a known sentiment trimmed, when the student shares", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  await addOrUpdateStudent({ login: "student", share: "true", sentiment: " confident " } as TutorsId);
  expect(sentBody(fetcher)).toEqual({ sentiment: "confident", onlineStatus: "online" });
});

it("sends nothing about sharing when the choice is unknown", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  await addOrUpdateStudent({ login: "student", share: "maybe" } as unknown as TutorsId);
  expect(sentBody(fetcher)).toEqual({});
});

it("reads no sentiment without a login", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(await getTutorsConnectUserSentiment("")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

it("tolerates a sentiment save refused for want of a session, and reports any other failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
  await expect(updateTutorsConnectUserSentiment("student", "happy")).resolves.toBeUndefined();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
  await expect(updateTutorsConnectUserSentiment("student", "happy")).rejects.toThrow("Saving the sentiment failed with status 500");
});
