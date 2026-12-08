/**
 * What a signed-in learner chose to let Tutors record (reimagined from PR #152). Both choices start
 * off: until the learner answers, nothing optional is recorded about them and they are not shown as
 * present. A choice belongs to one GitHub login, never to the browser it was made in.
 */

/** The learner's answer to the privacy dialog, and when they gave it. */
export interface ConsentChoice {
  /** Page loads and time active, kept for the learner and their lecturers in Tutors Time. */
  readonly analytics: boolean;
  /** Name, photo, mood and current page, shown to others in the course and in Tutors Live. */
  readonly presence: boolean;
  readonly decidedAt: string;
}

/** The two switches, without the date: what the dialog and the profile menu send. */
export type ConsentSwitches = Pick<ConsentChoice, "analytics" | "presence">;

/** Nothing optional: what a learner who has not answered gets. */
export const NOTHING_ALLOWED: ConsentSwitches = { analytics: false, presence: false };

/** A stored choice, or null when what was stored is not one (a learner who has not chosen). */
export function parseConsent(raw: unknown): ConsentChoice | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.analytics !== "boolean" || typeof r.presence !== "boolean") return null;
  return { analytics: r.analytics, presence: r.presence, decidedAt: typeof r.decidedAt === "string" ? r.decidedAt : "" };
}

/** The switches as a dated choice; the caller passes the clock's time. */
export function decide(switches: ConsentSwitches, now: Date): ConsentChoice {
  return { analytics: switches.analytics, presence: switches.presence, decidedAt: now.toISOString() };
}

/** Whether the learner's page loads and time active may be recorded. Undecided is no. */
export function allowsAnalytics(choice: ConsentChoice | null): boolean {
  return choice?.analytics === true;
}

/** Whether the learner may be broadcast and shown online. Undecided is no. */
export function allowsPresence(choice: ConsentChoice | null): boolean {
  return choice?.presence === true;
}

/** The download's file name for a login: `tutors-data-<login>.json`. */
export function personalDataFileName(login: string): string {
  return `tutors-data-${login}.json`;
}
