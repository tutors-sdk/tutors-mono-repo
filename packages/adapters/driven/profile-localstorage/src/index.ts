/**
 * A learner's record in the browser's localStorage: the ProfilePort for a visitor who is not
 * signed in, and the anonymous reader. Keys are the ones the reader has always used
 * (`courseVisits`, `sentiment`, `share`), so nothing a learner stored is lost.
 */
import { parseSentiment, parseSharing, type CourseVisit } from "@tutors/domain/presence";
import { parseConsent } from "@tutors/domain/privacy";
import type { ConsentStore, ProfilePort } from "@tutors/application/ports";

/** The subset of Storage this adapter uses, so tests can pass a plain object. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** `storage` defaults to the browser's localStorage; on the server there is none and every read is empty. */
export function localStorageProfile(storage: () => KeyValueStorage | null = browserStorage): ProfilePort {
  return {
    async getCourseVisits() {
      const stored = storage()?.getItem("courseVisits");
      if (!stored) return [];
      try {
        return JSON.parse(stored) as CourseVisit[];
      } catch {
        return [];
      }
    },
    async saveCourseVisits(_learnerId, visits) {
      storage()?.setItem("courseVisits", JSON.stringify(visits));
    },
    async upsertLearner(profile) {
      if (profile.sharing !== null) storage()?.setItem("share", String(profile.sharing));
      if (profile.sentiment) storage()?.setItem("sentiment", profile.sentiment);
    },
    async getSentiment() {
      return parseSentiment(storage()?.getItem("sentiment"));
    },
    async setSentiment(_learnerId, sentiment) {
      storage()?.setItem("sentiment", sentiment);
    },
    async getSharing() {
      return parseSharing(storage()?.getItem("share"));
    },
    async setSharing(_learnerId, sharing) {
      storage()?.setItem("share", String(sharing));
    }
  };
}

/**
 * A learner's privacy choices in this browser, one key per GitHub login (`tutors-consent:<login>`), so a
 * second person signing in here starts with nothing allowed. A missing or unreadable entry reads as null.
 */
export function localStorageConsent(storage: () => KeyValueStorage | null = browserStorage): ConsentStore {
  const key = (login: string) => `tutors-consent:${login}`;
  return {
    read(login) {
      try {
        return parseConsent(JSON.parse(storage()?.getItem(key(login)) ?? "null"));
      } catch {
        return null;
      }
    },
    save(login, choice) {
      try {
        storage()?.setItem(key(login), JSON.stringify(choice));
      } catch {
        // A full or blocked store keeps the choice for this page only; the caller holds it in memory.
      }
    }
  };
}
