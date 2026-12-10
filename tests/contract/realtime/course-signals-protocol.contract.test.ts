import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { topics } from "@tutors/realtime";
import { CourseNoticeSchema, SnippetSharedSchema } from "../support/schemas";
import { validateAgainstSchema } from "../support/validators";
import { publishNotice, publishSnippetShared, type Publisher } from "../../../packages/svelte/community/src/services/course-signals.server";
import { NOTICE_EVENT, SNIPPET_EVENT, readNotice, readSnippetShared } from "../../../packages/svelte/community/src/services/course-signals";

/**
 * What the reader's server publishes for course notices (issue #78) and snippet pings (issue #155),
 * captured from the publishers themselves, and proof that the readers' listeners accept it.
 */

const COURSE = "cs101-2025";
const db = {} as SupabaseClient;

function recorder() {
  const sent: { topic: string; event: string; payload: unknown }[] = [];
  const via: Publisher = {
    publish: async (topic, event, payload) => {
      sent.push({ topic, event, payload });
    }
  };
  return { sent, via };
}

describe("course notice protocol", () => {
  const notice = { id: "n-1", courseId: COURSE, title: "Quiz is open", description: "Head to Lab 02.", actionUrl: "/lab/cs101-2025/lab-02", actionLabel: "Start", senderName: "Dr Smith", sentAt: 1712000000000 };

  it("publishes the notice on the course's notices topic", async () => {
    const { sent, via } = recorder();
    await publishNotice(db, notice, via);
    expect(sent).toHaveLength(1);
    expect(sent[0].topic).toBe(topics.courseNotices(COURSE));
    expect(sent[0].event).toBe(NOTICE_EVENT);
    expect(validateAgainstSchema(sent[0].payload, CourseNoticeSchema).errors).toEqual([]);
  });

  it("is read back by a reader of the same course, and not of another", async () => {
    const { sent, via } = recorder();
    await publishNotice(db, notice, via);
    expect(readNotice(sent[0].payload, COURSE)).toEqual(notice);
    expect(readNotice(sent[0].payload, "other-course")).toBeNull();
  });

  it("rejects a notice with an unknown field", () => {
    expect(validateAgainstSchema({ ...notice, login: "someone" }, CourseNoticeSchema).valid).toBe(false);
  });
});

describe("snippet ping protocol", () => {
  it("publishes only an id, the course and the time", async () => {
    const { sent, via } = recorder();
    await publishSnippetShared(db, { id: "s-1", courseId: COURSE, sentAt: 1, ...({ login: "leak" } as object) }, via);
    expect(sent[0].topic).toBe(topics.courseSnippets(COURSE));
    expect(sent[0].event).toBe(SNIPPET_EVENT);
    expect(sent[0].payload).toEqual({ id: "s-1", courseId: COURSE, sentAt: 1 });
    expect(validateAgainstSchema(sent[0].payload, SnippetSharedSchema).valid).toBe(true);
  });

  it("is read back by the course's dashboard, and not another's", async () => {
    const { sent, via } = recorder();
    await publishSnippetShared(db, { id: "s-1", courseId: COURSE, sentAt: 1 }, via);
    expect(readSnippetShared(sent[0].payload, COURSE)).toEqual({ id: "s-1", courseId: COURSE, sentAt: 1 });
    expect(readSnippetShared(sent[0].payload, "other")).toBeNull();
  });
});
