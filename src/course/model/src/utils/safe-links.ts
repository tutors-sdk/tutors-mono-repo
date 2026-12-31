import type { Course, Lo } from "../types/index.ts";

const RUNS_CODE = new Set(["javascript:", "vbscript:", "data:"]);

/**
 * Whether following this address would run code on the reader's own page. The address is parsed as a browser
 * parses it, which ignores tabs, line breaks, leading spaces and letter case.
 */
export function runsCode(address: unknown): boolean {
  if (address === undefined || address === null) return false;
  try {
    return RUNS_CODE.has(new URL(String(address), "https://course.invalid").protocol);
  } catch {
    return false;
  }
}

/** A course can come from any site, so its addresses are untrusted: those that would run code lead nowhere. */
export function disarmLinks(course: Course, los: Lo[]) {
  for (const lo of los as (Lo & { pdf?: string })[]) {
    if (runsCode(lo.route)) lo.route = "#";
    if (runsCode(lo.video)) lo.video = "";
    if (runsCode(lo.pdf)) lo.pdf = "";
  }
  if (runsCode(course.properties?.github)) course.properties.github = "";
}
