// The four @std/assert calls the scaffolder and tutors-lite tests were written with under Deno, over Vitest's expect,
// so the ported tests read as they did.
import { expect } from "vitest";

export function assert(condition: unknown, message?: string): asserts condition {
  expect(condition, message).toBeTruthy();
}

export function assertEquals<T>(actual: T, expected: T, message?: string): void {
  expect(actual, message).toEqual(expected);
}

export function assertStringIncludes(actual: string, expected: string, message?: string): void {
  expect(actual, message).toContain(expected);
}

export function assertThrows<E extends Error = Error>(fn: () => unknown, ErrorClass?: new (...args: never[]) => E, includes?: string): E {
  let thrown: unknown;
  try {
    fn();
  } catch (error) {
    thrown = error;
  }
  expect(thrown, "expected the function to throw").toBeDefined();
  if (ErrorClass) expect(thrown).toBeInstanceOf(ErrorClass);
  if (includes) expect(String((thrown as Error).message)).toContain(includes);
  return thrown as E;
}
