import { z } from "zod";

export const LearningRecordSchema = z.object({
  id: z.string(),
  courseid: z.string(),
  studentid: z.string(),
  lo_id: z.string(),
  type: z.string(),
  timeactive: z.number(),
  pageloads: z.number(),
  date: z.string(),
});

export const CalendarEntrySchema = z.object({
  id: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  studentid: z.string(),
  courseid: z.string(),
  timeactive: z.number(),
  pageloads: z.number(),
  full_name: z.string().optional(),
});

export const IncrementCalendarParamsSchema = z.object({
  courseid: z.string(),
  studentid: z.string(),
  date: z.string(),
  timeactive: z.number(),
  pageloads: z.number(),
});

export const GetCountLearningRecordsParamsSchema = z.object({
  courseid: z.string(),
  studentid: z.string().optional(),
});

export const ConnectUserSchema = z.object({
  id: z.string(),
  github_id: z.string(),
  full_name: z.string(),
  avatar_url: z.string().url(),
  created_at: z.string(),
});

export const ConnectProfileSchema = z.object({
  id: z.string(),
  github_id: z.string(),
  full_name: z.string(),
  avatar_url: z.string().url(),
  bio: z.string().optional(),
  email: z.string().email().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const ConnectCourseSchema = z.object({
  id: z.string(),
  courseid: z.string(),
  github_id: z.string(),
  role: z.enum(["student", "instructor"]),
  enrolled_at: z.string(),
});

export const ConnectLatestSchema = z.object({
  id: z.string(),
  courseid: z.string(),
  github_id: z.string(),
  lo_title: z.string(),
  lo_route: z.string(),
  lo_img: z.string().optional(),
  timestamp: z.string(),
});

const LoRecordUserSchema = z.object({
  fullName: z.string(),
  avatar: z.string(),
  id: z.string(),
  sentiment: z.string().optional(),
});

export const LoRecordSchema = z.object({
  courseId: z.string(),
  courseUrl: z.string(),
  img: z.string().optional(),
  title: z.string(),
  courseTitle: z.string(),
  loRoute: z.string(),
  user: LoRecordUserSchema,
  type: z.string(),
  isPrivate: z.boolean(),
  icon: z.record(z.string()).optional(),
});

export const RealtimeChannelSchema = z.object({
  channelName: z.string(),
  type: z.enum(["global", "course"]),
});

/**
 * An educator's notice to everyone reading a course (issue #78), as the reader's server publishes it
 * (packages/svelte/community/src/services/course-signals.server.ts). Strict, so a new field is a
 * deliberate change to this contract.
 */
export const CourseNoticeSchema = z
  .object({
    id: z.string().min(1),
    courseId: z.string().min(1),
    title: z.string().min(1).max(80),
    description: z.string().min(1).max(280),
    actionUrl: z.string().optional(),
    actionLabel: z.string().max(24).optional(),
    senderName: z.string(),
    sentAt: z.number()
  })
  .strict();

// ---------------------------------------------------------------------------
// Snippet sharing (issue #155)
// ---------------------------------------------------------------------------

/**
 * A row in the `course_gists` table. The table is closed to the anon role: only the reader's
 * server (POST and GET /api/gists) reads and writes it, with the service key.
 */
export const CourseGistSchema = z.object({
  id: z.string().uuid(),
  created_at: z.string(),
  expires_at: z.string(),
  course_id: z.string().min(1),
  // GitHub login of the creator.
  student_id: z.string().min(1),
  student_name: z.string().nullish(),
  filename: z.string().nullish(),
  content: z.string().min(1),
  title: z.string().nullish(),
  lo_route: z.string().nullish(),
  lo_title: z.string().nullish(),
});

/**
 * The snippet ping. Anyone who joins the course's snippets topic can read it, so `.strict()` makes
 * re-adding an identifying field (a login, a title, the body) fail this contract rather than leak.
 */
export const SnippetSharedSchema = z
  .object({
    id: z.string().min(1),
    courseId: z.string().min(1),
    sentAt: z.number(),
  })
  .strict();

// tutors.json is not described here: its contract is TUTORS_JSON_SCHEMA in @tutors/tutors-types
// (packages/jsr/types/src/tutors-json.ts), checked against real generator output in
// tests/contract/course/course-json.contract.test.ts.

// ---------------------------------------------------------------------------
// Whiteboard collaboration schemas
// ---------------------------------------------------------------------------

// The broadcasts below are what apps/reader/static/excalidraw-editor.html sends on its `wb:<room id>` channel, as
// payloads (the broker carries the event name). Their versions are in tests/contract/messages/contracts.ts (Rules
// 0623-0625), which drives the editor's own script to prove it sends and accepts these shapes.

const WhiteboardPointerSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const WhiteboardElementSchema = z.object({
  id: z.string(),
  version: z.number(),
  type: z.string(),
}).passthrough();

/** `scene-update`: the elements that changed since this editor last sent them, at most four times a second. */
export const WhiteboardSceneUpdateSchema = z.object({
  elements: z.array(WhiteboardElementSchema),
});

/** `cursor-update`: one collaborator's pointer, coalesced to one broadcast per interval. */
export const WhiteboardCursorUpdateSchema = z.object({
  userId: z.string(),
  userName: z.string(),
  color: z.string(),
  pointer: WhiteboardPointerSchema,
  button: z.enum(["up", "down"]),
});

/** What each editor tracks in the channel's presence: who is in the room, and their cursor colour. */
export const WhiteboardPresenceSchema = z.object({
  userId: z.string(),
  userName: z.string(),
  avatar: z.string(),
  color: z.string(),
});

export const WhiteboardInitEditorSchema = z.object({
  type: z.literal("init-editor"),
  supabaseUrl: z.string().url(),
  supabaseAnonKey: z.string().min(1),
  roomId: z.string(),
  user: z.object({
    name: z.string(),
    id: z.string(),
    avatar: z.string(),
  }),
  initialScene: z.unknown().nullable(),
  /** The reader's appearance; Excalidraw opens in its matching theme. */
  theme: z.enum(["light", "dark"]).optional(),
});

/** Sent to the viewer or editor iframe when the reader's appearance changes. */
export const WhiteboardSetThemeSchema = z.object({
  type: z.literal("set-theme"),
  theme: z.enum(["light", "dark"]),
});
