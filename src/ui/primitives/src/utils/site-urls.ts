import * as env from "$app/env/public";

// Read the public environment at runtime so one image can serve production and next.
export const siteUrls = {
  get reader() { return (env.PUBLIC_READER_ORIGIN || "https://tutors.dev").replace(/\/$/, ""); },
  get catalogue() { return (env.PUBLIC_CATALOGUE_ORIGIN || "https://catalogue.tutors.dev").replace(/\/$/, ""); },
  get live() { return (env.PUBLIC_LIVE_ORIGIN || "https://live.tutors.dev").replace(/\/$/, ""); },
  get time() { return (env.PUBLIC_TIME_ORIGIN || "https://time.tutors.dev").replace(/\/$/, ""); },
  get validator() { return (env.PUBLIC_VALIDATOR_ORIGIN || "https://validator.tutors.dev").replace(/\/$/, ""); }
};

/**
 * A page of the reader, whatever the route holds. A route can come from another person's browser, and one with no
 * slash in front would extend the reader's host name into another site's.
 */
export function readerUrl(route: string): string {
  return `${siteUrls.reader}${route.startsWith("/") ? "" : "/"}${route}`;
}

/** Where a student's activity card leads: a web resource's own address, and the reader for everything else. */
export function activityUrl(activity: { type: string; loRoute: string }): string {
  return activity.type === "web" && /^https?:\/\//i.test(activity.loRoute) ? activity.loRoute : readerUrl(activity.loRoute);
}
