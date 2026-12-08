import type { ConsentChoice } from "@tutors/domain/privacy";

/**
 * Where a learner's privacy choices are kept (reimagined from PR #152): one choice per GitHub login,
 * so a second person signing in on the same browser starts with nothing allowed. Reads never throw;
 * a store that cannot be read answers null, which every caller treats as "nothing allowed".
 */
export interface ConsentStore {
  read(login: string): ConsentChoice | null;
  save(login: string, choice: ConsentChoice): void;
}
