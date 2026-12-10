/**
 * The reader's and Tutors Live's own help services (Rules 0393, 0399): the singletons the pages use,
 * wired to the reader's /api/assistance through the global fetch, the real clock and, in Live, the
 * course's help queue topic. The use cases behind them are covered in help-services.test.ts.
 */
import "../../bdd/support/svelte-runes-shim.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("$app/env/public", () => ({ PUBLIC_ANON_MODE: "FALSE", PUBLIC_READER_ORIGIN: "https://reader.test/" }));
const watched = vi.hoisted(() => ({ topics: [] as string[], closed: 0 }));
vi.mock("../../../packages/svelte/community/src/services/realtime.ts", () => ({
  realtime: {
    subscribe: (topic: string) => {
      watched.topics.push(topic);
      return { close: async () => void watched.closed++ };
    }
  }
}));
vi.mock("../../../packages/svelte/community/src/utils/supabase-client.ts", () => ({ watchLiveTopic: async () => undefined }));

import { openRequest } from "../../../packages/svelte/community/src/assistance/help-request.ts";
import { readerHelpDesk } from "../../../packages/svelte/community/src/assistance/desk.ts";
import { helpService } from "../../../packages/svelte/community/src/assistance/help.svelte.ts";
import { helpQueueService } from "../../../packages/svelte/community/src/assistance/live-queue.ts";

const REF = { courseId: "cs101", labRoute: "/lab/cs101/lab-01", stepId: "02" };
const live = { ...openRequest(REF, { login: "alice", name: "Alice" }, "stuck", new Date(Date.now() - 60_000).toISOString()), id: "help-1" };

function answering(body: unknown) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  return calls;
}

afterEach(() => {
  helpService.reset();
  helpQueueService.reset();
  vi.unstubAllGlobals();
});

describe("the help services the pages use", () => {
  it("reads through the global fetch on the reader's own origin by default", async () => {
    const calls = answering({ request: null });
    expect(await readerHelpDesk().mine("cs101")).toBeNull();
    expect(calls).toEqual(["/api/assistance/mine?courseId=cs101"]);
  });

  it("shows the reader's student their own request, waiting by the real clock", async () => {
    answering({ request: live });
    await helpService.arrive(REF, true);
    expect(helpService.request.value?.id).toBe("help-1");
    expect(helpService.waitedMs()).toBeGreaterThanOrEqual(60_000);
  });

  it("reads Tutors Live's queue from the reader's origin and hears the course's help queue topic", async () => {
    const calls = answering({ queue: [{ request: live }] });
    await helpQueueService.start("cs101");
    expect(calls).toEqual(["https://reader.test/api/assistance?courseId=cs101"]);
    expect(watched.topics).toHaveLength(1);
    expect(helpQueueService.rows().map((row) => row.request.id)).toEqual(["help-1"]);
  });
});
