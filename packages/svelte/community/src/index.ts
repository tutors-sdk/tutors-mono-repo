/**
 * Re-exports community services and types for easier imports
 * @module
 */

// Service exports
export { catalogueService } from "./services/catalogue.ts";
export { arrangeCatalogue, isCatalogueSort, matchesCatalogueSearch, CATALOGUE_SORTS, type CatalogueSort, type CatalogueCourse } from "./services/catalogue-order.ts";
export { liveService } from "./services/live.svelte.ts";
export { presenceService } from "./services/presence.svelte.ts";
export { analyticsService } from "./services/analytics.svelte.ts";

// Course notices (educator to readers, issue #78) and snippet pings (issue #155); the reader's server publishes both
export { listenForNotices, listenForSnippets, readNotice, readSnippetShared } from "./services/course-signals.ts";
export type { CourseNotice, SnippetShared } from "./services/course-signals.ts";
export { realtime } from "./services/realtime.ts";

// Type exports
export type { LoUser, LoEvent, CatalogueService, CatalogueEntry, TutorsConnectLatestRow } from "./types.svelte.ts";
export { LoRecord } from "./types.svelte.ts";
export {
  supabase,
  getTutorsConnectLatestLosByCourseId,
  isReceivedAtOnLocalDay,
  isReceivedAtInLocalWeek,
  isReceivedAtInLocalMonth,
  isReceivedAtInLocalYear
} from "./utils/supabase-client.ts";

export { createSupabaseErrorTransport } from "./utils/error-transport.ts";
export { checkSupabase, getRecentErrorCounts } from "./utils/health-check.ts";
