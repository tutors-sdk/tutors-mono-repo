/**
 * A signed-in student's choice to share their presence, kept in this browser per GitHub login. Sharing is off
 * until the student turns it on: an absent or unreadable choice means no.
 *
 * The key and shape are those of the privacy choices in PR #152 (`tutors-consent:<login>`, with `analytics`,
 * `presence` and `decidedAt`), so a choice made here carries over to that dialog and back. Only `presence` is
 * read here; `analytics` is kept as it was.
 */
const key = (login: string) => `tutors-consent:${login}`;

function read(login: string): Record<string, unknown> | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key(login)) ?? "null");
    return saved && typeof saved === "object" ? (saved as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The student's choice in this browser to share their presence, or null when they have made none here. */
export function choiceToShare(login: string): boolean | null {
  const presence = read(login)?.presence;
  return typeof presence === "boolean" ? presence : null;
}

/** Records the student's choice in this browser. */
export function recordPresenceChoice(login: string, presence: boolean): void {
  const analytics = read(login)?.analytics === true;
  try {
    localStorage.setItem(key(login), JSON.stringify({ analytics, presence, decidedAt: new Date().toISOString() }));
  } catch {
    // Storage full or blocked: the choice holds for this page only.
  }
}
