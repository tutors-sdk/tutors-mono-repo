import { topics, type RealtimeGateway } from "@tutors/realtime";

/**
 * What a reader tab hears about its course without asking: an educator's notice (issue #78) and the
 * ping that a student shared a snippet (issue #155). Both are published only by the reader's server
 * (course-signals.server.ts), after it has checked who is sending; a browser only listens.
 */

export const NOTICE_EVENT = "course-notice";
export const SNIPPET_EVENT = "snippet-shared";

/** An educator's notice, as every reader of the course receives it. */
export interface CourseNotice {
  id: string;
  courseId: string;
  title: string;
  description: string;
  actionUrl?: string;
  actionLabel?: string;
  senderName: string;
  sentAt: number;
}

/**
 * The snippet ping. It names no student and carries no snippet: anyone who joins the topic can read it,
 * so the educator's dashboard fetches the snippets through the reader's authorised route instead.
 */
export interface SnippetShared {
  id: string;
  courseId: string;
  sentAt: number;
}

const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;

/** The notice in a payload, or null when it is not a well-formed notice for this course. */
export function readNotice(payload: unknown, courseId: string): CourseNotice | null {
  const p = payload as Partial<CourseNotice> | null;
  if (!p || typeof p !== "object" || p.courseId !== courseId) return null;
  if (!text(p.id) || !text(p.title) || !text(p.description) || typeof p.sentAt !== "number") return null;
  return {
    id: p.id,
    courseId,
    title: p.title,
    description: p.description,
    actionUrl: text(p.actionUrl) ? p.actionUrl : undefined,
    actionLabel: text(p.actionLabel) ? p.actionLabel : undefined,
    senderName: text(p.senderName) ? p.senderName : "",
    sentAt: p.sentAt
  };
}

/** The ping in a payload, or null when it is not a well-formed ping for this course. */
export function readSnippetShared(payload: unknown, courseId: string): SnippetShared | null {
  const p = payload as Partial<SnippetShared> | null;
  if (!p || typeof p !== "object" || p.courseId !== courseId || !text(p.id) || typeof p.sentAt !== "number") return null;
  return { id: p.id, courseId, sentAt: p.sentAt };
}

/** Ids already shown, so a redelivered message is shown once. */
function once<T extends { id: string }>(handler: (value: T) => void, limit = 256): (value: T) => void {
  const seen = new Set<string>();
  return (value) => {
    if (seen.has(value.id)) return;
    seen.add(value.id);
    if (seen.size > limit) seen.delete(seen.values().next().value as string);
    handler(value);
  };
}

/** Calls the handler once for each educator notice on the course; returns a function that stops listening. */
export function listenForNotices(gateway: RealtimeGateway, courseId: string, handler: (notice: CourseNotice) => void): () => void {
  const show = once(handler);
  const subscription = gateway.subscribe(topics.courseNotices(courseId), {
    events: [NOTICE_EVENT],
    onMessage: (_event, payload) => {
      const notice = readNotice(payload, courseId);
      if (notice) show(notice);
    }
  });
  return () => void subscription.close();
}

/** Calls the handler once for each snippet shared with the course; returns a function that stops listening. */
export function listenForSnippets(gateway: RealtimeGateway, courseId: string, handler: (ping: SnippetShared) => void): () => void {
  const show = once(handler);
  const subscription = gateway.subscribe(topics.courseSnippets(courseId), {
    events: [SNIPPET_EVENT],
    onMessage: (_event, payload) => {
      const ping = readSnippetShared(payload, courseId);
      if (ping) show(ping);
    }
  });
  return () => void subscription.close();
}
