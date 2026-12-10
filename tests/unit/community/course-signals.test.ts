import { describe, expect, it } from "vitest";
import { createRealtimeGateway, topics, type RealtimeAdapter } from "@tutors/realtime";
import { listenForNotices, listenForSnippets, readNotice, readSnippetShared, NOTICE_EVENT, SNIPPET_EVENT } from "../../../packages/svelte/community/src/services/course-signals.ts";
import { noticeLimiter } from "../../../packages/svelte/community/src/services/course-signals.server.ts";

function broker() {
  const joined = new Map<string, (event: string, payload: unknown) => void>();
  const left: string[] = [];
  const adapter: RealtimeAdapter = {
    publish: async () => {},
    join(topic, _options, onMessage, onStatus) {
      joined.set(topic, onMessage);
      queueMicrotask(() => onStatus("SUBSCRIBED"));
      return { send: async () => {}, leave: async () => void left.push(topic) };
    }
  };
  return { gateway: createRealtimeGateway({ adapter }), joined, left };
}

const notice = { id: "n-1", courseId: "cs101", title: "Quiz", description: "Lab 2", senderName: "Dr Smith", sentAt: 1 };

describe("reading a notice", () => {
  it("keeps the known fields of a notice for this course", () => {
    expect(readNotice({ ...notice, actionUrl: "/x", actionLabel: "Go", extra: 1 }, "cs101")).toEqual({ ...notice, actionUrl: "/x", actionLabel: "Go" });
  });

  it("defaults a missing sender and drops empty action fields", () => {
    expect(readNotice({ ...notice, senderName: 3, actionUrl: "", actionLabel: 4 }, "cs101")).toEqual({ ...notice, senderName: "", actionUrl: undefined, actionLabel: undefined });
  });

  it.each([null, "x", { ...notice, courseId: "other" }, { ...notice, id: "" }, { ...notice, title: "" }, { ...notice, description: 2 }, { ...notice, sentAt: "1" }])("refuses %j", (payload) => {
    expect(readNotice(payload, "cs101")).toBeNull();
  });
});

describe("reading a snippet ping", () => {
  it("keeps only the id, course and time", () => {
    expect(readSnippetShared({ id: "s", courseId: "cs101", sentAt: 2, login: "leak" }, "cs101")).toEqual({ id: "s", courseId: "cs101", sentAt: 2 });
  });

  it.each([null, 5, { id: "s", courseId: "other", sentAt: 2 }, { id: "", courseId: "cs101", sentAt: 2 }, { id: "s", courseId: "cs101" }])("refuses %j", (payload) => {
    expect(readSnippetShared(payload, "cs101")).toBeNull();
  });
});

describe("listening", () => {
  it("shows each notice for the course once, and stops on request", async () => {
    const { gateway, joined, left } = broker();
    const shown: unknown[] = [];
    const stop = listenForNotices(gateway, "cs101", (n) => shown.push(n));
    await Promise.resolve();
    const deliver = joined.get(topics.courseNotices("cs101"))!;
    deliver(NOTICE_EVENT, notice);
    deliver(NOTICE_EVENT, notice);
    deliver(NOTICE_EVENT, { ...notice, id: "n-2" });
    deliver(NOTICE_EVENT, { ...notice, courseId: "other", id: "n-3" });
    deliver("other-event", { ...notice, id: "n-4" });
    expect(shown.map((n) => (n as { id: string }).id)).toEqual(["n-1", "n-2"]);
    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(left).toContain(topics.courseNotices("cs101"));
  });

  it("forgets the oldest ids after 256, so memory stays bounded", async () => {
    const { gateway, joined } = broker();
    const shown: string[] = [];
    listenForNotices(gateway, "cs101", (n) => shown.push(n.id));
    await Promise.resolve();
    const deliver = joined.get(topics.courseNotices("cs101"))!;
    for (let i = 0; i < 258; i++) deliver(NOTICE_EVENT, { ...notice, id: `n${i}` });
    deliver(NOTICE_EVENT, { ...notice, id: "n0" });
    deliver(NOTICE_EVENT, { ...notice, id: "n257" });
    expect(shown).toHaveLength(259);
  });

  it("hears each snippet ping for the course once", async () => {
    const { gateway, joined } = broker();
    const heard: unknown[] = [];
    const stop = listenForSnippets(gateway, "cs101", (p) => heard.push(p));
    await Promise.resolve();
    const deliver = joined.get(topics.courseSnippets("cs101"))!;
    deliver(SNIPPET_EVENT, { id: "s1", courseId: "cs101", sentAt: 1 });
    deliver(SNIPPET_EVENT, { id: "s1", courseId: "cs101", sentAt: 1 });
    deliver(SNIPPET_EVENT, { id: "s2", courseId: "other", sentAt: 1 });
    expect(heard).toEqual([{ id: "s1", courseId: "cs101", sentAt: 1 }]);
    stop();
  });
});

describe("the notice limiter", () => {
  it("allows one notice per educator and course per interval, whatever the login's case", () => {
    const limiter = noticeLimiter(1000);
    expect(limiter.allow("Lecturer", "cs101", 0)).toBe(true);
    expect(limiter.allow("lecturer", "cs101", 999)).toBe(false);
    expect(limiter.allow("lecturer", "cs102", 999)).toBe(true);
    expect(limiter.allow("other", "cs101", 999)).toBe(true);
    expect(limiter.allow("lecturer", "cs101", 1000)).toBe(true);
  });

  it("forgets the oldest entry past 10,000", () => {
    const limiter = noticeLimiter(1000);
    for (let i = 0; i <= 10_000; i++) limiter.allow(`l${i}`, "c", 0);
    expect(limiter.allow("l0", "c", 1)).toBe(true);
    expect(limiter.allow("l10000", "c", 1)).toBe(false);
  });
});

describe("publishing through a database client", () => {
  it("sends over the client's REST broadcast, without joining", async () => {
    const { publishNotice, publishSnippetShared } = await import("../../../packages/svelte/community/src/services/course-signals.server.ts");
    const sent: { topic: string; event: string; payload: unknown }[] = [];
    const client = (name: string) =>
      ({
        channel: (topic: string) => ({ httpSend: async (event: string, payload: unknown) => void sent.push({ topic: `${name}:${topic}`, event, payload }) })
      }) as never;
    const first = client("a");
    await publishNotice(first, notice);
    await publishSnippetShared(first, { id: "s", courseId: "cs101", sentAt: 1 });
    await publishNotice(client("b"), notice);
    expect(sent.map((s) => s.topic)).toEqual([`a:${topics.courseNotices("cs101")}`, `a:${topics.courseSnippets("cs101")}`, `b:${topics.courseNotices("cs101")}`]);
    expect(sent[1]).toMatchObject({ event: SNIPPET_EVENT, payload: { id: "s", courseId: "cs101", sentAt: 1 } });
  });
});

describe("topic names", () => {
  it("keeps notices and snippet pings on their own per-course topics", () => {
    expect(topics.courseNotices("cs101")).toBe("notices:cs101");
    expect(topics.courseSnippets("cs101")).toBe("snippets:cs101");
  });
});
