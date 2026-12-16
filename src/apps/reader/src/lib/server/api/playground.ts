/**
 * Playground snapshots: a student's workspace, handed to the lecturers of the course (docs/guides/WASM-RUNTIME.md).
 * The route decides who may read what; this module only reads and writes rows.
 */
import type { requireDb } from "./http.ts";
import type { PlaygroundFile, PlaygroundSnapshot } from "@tutors/data-api";
import { now } from "@tutors/runtime";

/** The service-role client the route hands in (http.ts requireDb). */
type Db = ReturnType<typeof requireDb>;

export const PLAYGROUND_RUNTIMES = ["python", "javascript", "typescript"] as const;
/** A workspace of more files than this is not an exercise. */
const MAX_PLAYGROUND_FILES = 50;
/** The last run's output, as kept. */
const MAX_PLAYGROUND_OUTPUT = 20_000;
/** Snapshots one student may keep across every course, so a script cannot fill the table. */
export const MAX_SNAPSHOTS_PER_STUDENT = 500;
/** The largest hand-in accepted; the generator inlines at most 256 KiB per file. */
export const MAX_PLAYGROUND_BYTES = 1024 * 1024;

interface SnapshotRow {
  student_id: string;
  student_name: string | null;
  course_id: string;
  lo_id: string;
  runtime: string;
  entry: string;
  files: PlaygroundFile[] | null;
  last_output: string | null;
  last_ok: boolean | null;
  live: boolean | null;
  updated_at: string;
}

const COLUMNS = "student_id, student_name, course_id, lo_id, runtime, entry, files, last_output, last_ok, live, updated_at";

class PlaygroundStoreError extends Error {}

function fail(what: string, error: { message?: string }): never {
  throw new PlaygroundStoreError(`${what}: ${error.message ?? "unknown error"}`);
}

function toSnapshot(row: SnapshotRow): PlaygroundSnapshot {
  return {
    studentId: row.student_id,
    studentName: row.student_name ?? row.student_id,
    courseId: row.course_id,
    loRoute: row.lo_id,
    runtime: row.runtime,
    entry: row.entry,
    files: row.files ?? [],
    lastOutput: row.last_output ?? "",
    lastOk: row.last_ok,
    live: row.live === true,
    updatedAt: row.updated_at
  };
}

/** The files of a hand-in, or null when they are not a list of {path, content} under the limits. */
export function playgroundFiles(value: unknown): PlaygroundFile[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PLAYGROUND_FILES) return null;
  const files: PlaygroundFile[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { path, content, readOnly } = item as Record<string, unknown>;
    if (typeof path !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(path) || typeof content !== "string") return null;
    files.push(readOnly === true ? { path, content, readOnly: true } : { path, content });
  }
  return files;
}

export interface PlaygroundHandInRow {
  courseId: string;
  loRoute: string;
  runtime: (typeof PLAYGROUND_RUNTIMES)[number];
  entry: string;
  files: PlaygroundFile[];
  lastOutput: string;
  lastOk: boolean | null;
  live: boolean;
}

export async function countSnapshots(db: Db, login: string): Promise<number> {
  const { count, error } = await db.from("playground_snapshots").select("student_id", { count: "exact", head: true }).eq("student_id", login);
  if (error) fail("playground_snapshots count", error);
  return count ?? 0;
}

export async function saveSnapshot(db: Db, student: { login: string; name: string | null }, handIn: PlaygroundHandInRow): Promise<void> {
  const { error } = await db.from("playground_snapshots").upsert(
    {
      student_id: student.login,
      student_name: student.name ?? student.login,
      course_id: handIn.courseId,
      lo_id: handIn.loRoute,
      runtime: handIn.runtime,
      entry: handIn.entry,
      files: handIn.files,
      last_output: handIn.lastOutput.slice(0, MAX_PLAYGROUND_OUTPUT),
      last_ok: handIn.lastOk,
      live: handIn.live,
      updated_at: now().toISOString()
    },
    { onConflict: "student_id,course_id,lo_id" }
  );
  if (error) fail("playground_snapshots upsert", error);
}

export async function readSnapshot(db: Db, login: string, courseId: string, loRoute: string): Promise<PlaygroundSnapshot | null> {
  const { data, error } = await db.from("playground_snapshots").select(COLUMNS).eq("student_id", login).eq("course_id", courseId).eq("lo_id", loRoute).maybeSingle();
  if (error) fail("playground_snapshots read", error);
  return data ? toSnapshot(data as SnapshotRow) : null;
}

/** Every snapshot handed in for one exercise, newest first: for the course's educators only. */
export async function listSnapshots(db: Db, courseId: string, loRoute: string): Promise<PlaygroundSnapshot[]> {
  const { data, error } = await db.from("playground_snapshots").select(COLUMNS).eq("course_id", courseId).eq("lo_id", loRoute).order("updated_at", { ascending: false }).limit(1000);
  if (error) fail("playground_snapshots list", error);
  return ((data ?? []) as SnapshotRow[]).map(toSnapshot);
}

export async function removeSnapshot(db: Db, login: string, courseId: string, loRoute: string): Promise<void> {
  const { error } = await db.from("playground_snapshots").delete().eq("student_id", login).eq("course_id", courseId).eq("lo_id", loRoute);
  if (error) fail("playground_snapshots delete", error);
}
