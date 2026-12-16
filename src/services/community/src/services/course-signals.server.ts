import { topics, type RealtimeAdapter } from "@tutors/realtime";
import { supabaseRealtimeAdapter } from "@tutors/realtime-supabase";
import { NOTICE_EVENT, SNIPPET_EVENT, type CourseNotice, type SnippetShared } from "./course-signals.ts";

/** The service-role client the reader's routes hand in, as the Supabase adapter takes it. */
type Db = Parameters<typeof supabaseRealtimeAdapter>[0];

/**
 * The reader's server side of course notices and snippet pings. Routes call these only after they have
 * checked the sender (an educator of the course for a notice, a signed-in student for a snippet), so
 * nothing a browser publishes reaches a course's readers.
 */

export type Publisher = Pick<RealtimeAdapter, "publish">;

let adapter: Publisher | null = null;
let adapterFor: Db | null = null;

function publisher(db: Db): Publisher {
  if (adapterFor !== db) {
    adapter = supabaseRealtimeAdapter(db);
    adapterFor = db;
  }
  return adapter!;
}

/** Publishes an educator's notice to everyone reading the course. */
export async function publishNotice(db: Db, notice: CourseNotice, via: Publisher = publisher(db)): Promise<void> {
  await via.publish(topics.courseNotices(notice.courseId), NOTICE_EVENT, notice);
}

/** Publishes the content-free ping that a snippet was shared with the course. */
export async function publishSnippetShared(db: Db, ping: SnippetShared, via: Publisher = publisher(db)): Promise<void> {
  await via.publish(topics.courseSnippets(ping.courseId), SNIPPET_EVENT, { id: ping.id, courseId: ping.courseId, sentAt: ping.sentAt });
}

/** One notice per educator per course per this many milliseconds. */
export const NOTICE_INTERVAL_MS = 60_000;

/**
 * Remembers when each educator last sent a notice to each course. It lives in one server process, so a
 * deployment that runs several (Netlify functions) limits each instance, not the whole fleet.
 */
export function noticeLimiter(intervalMs = NOTICE_INTERVAL_MS) {
  const last = new Map<string, number>();
  return {
    /** True, and the send is recorded, when this educator may send to this course now. */
    allow(login: string, courseId: string, now: number): boolean {
      const key = `${login.toLowerCase()}\u0000${courseId}`;
      const previous = last.get(key);
      if (previous !== undefined && now - previous < intervalMs) return false;
      last.set(key, now);
      if (last.size > 10_000) last.delete(last.keys().next().value as string);
      return true;
    }
  };
}
