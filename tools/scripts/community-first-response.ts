/**
 * How long an outside contributor waits for a maintainer's first response on a pull request (#234).
 *
 *   pnpm community:first-response                 # PRs opened in the last 90 days, a Markdown report
 *   pnpm community:first-response --days 30 --json
 *
 * CONTRIBUTING.md promises initial review feedback within 5 business days; this measures it. Read only: it
 * lists pull requests with `gh api` and prints a report, and never comments, labels or replies.
 *
 * Two clocks, deliberately. The median and the longest wait are wall-clock hours, because that is what the
 * contributor actually experienced. The promise is kept against business hours, with Saturday and Sunday
 * removed, because that is what CONTRIBUTING.md commits to: a pull request opened on Friday evening and
 * answered on Monday morning has waited one business day, not three calendar ones.
 *
 * An outside pull request is one whose author is not a bot and whose `author_association` is not OWNER,
 * MEMBER or COLLABORATOR (so CODEOWNERS' @tutors-sdk/maintainers count as maintainers without reading the
 * team, which needs an org token). The first response is the earliest review, review comment or
 * conversation comment from a maintainer who is not the author and not a bot. A pull request still waiting
 * is reported with how long it has waited so far, and one closed without a reply with how long it was open;
 * both count towards the longest wait but not the median.
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const MAINTAINER_ASSOCIATIONS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
/** CONTRIBUTING.md: "We aim to provide initial review feedback within 5 business days". */
export const TARGET_BUSINESS_DAYS = 5;
export const TARGET_BUSINESS_HOURS = TARGET_BUSINESS_DAYS * 24;

export interface Actor {
  login: string;
  type?: string;
}
export interface PullRequest {
  number: number;
  title: string;
  created_at: string;
  closed_at?: string | null;
  user: Actor;
  author_association: string;
}
/** A review (submitted_at), a review comment or a conversation comment (created_at). */
export interface Response {
  user: Actor | null;
  author_association: string;
  submitted_at?: string | null;
  created_at?: string;
  /** Reviews only: PENDING is a draft review nobody else can see yet. */
  state?: string;
  /** Review comments only: the review the comment was submitted with. */
  pull_request_review_id?: number | null;
  /** Reviews only. */
  id?: number;
}
export interface Wait {
  number: number;
  title: string;
  author: string;
  /** Wall-clock hours, what the contributor experienced. Used for the median and the longest wait. */
  hours: number;
  /** The same span with Saturday and Sunday removed. Used to judge the 5-business-day promise. */
  businessHours: number;
  answered: boolean;
  /** Closed or merged without a maintainer's reply. */
  closed: boolean;
}
export interface Summary {
  count: number;
  answered: number;
  waiting: number;
  closedUnanswered: number;
  medianHours: number | null;
  maxHours: number | null;
  withinTarget: number;
}

const isBot = (actor: Actor | null) => !actor || actor.type === "Bot" || actor.login.endsWith("[bot]");

export function isOutside(pr: PullRequest): boolean {
  return !isBot(pr.user) && !MAINTAINER_ASSOCIATIONS.has(pr.author_association);
}

/**
 * Inline review comments are written while a review is pending and published when it is
 * submitted, so their own created_at can predate what the author saw. Time each one by its
 * review's submitted_at, and drop the ones that belong to a review still pending.
 */
export function publishedReviewComments(reviews: Response[], comments: Response[]): Response[] {
  const submitted = new Map(reviews.filter((r) => r.id !== undefined).map((r) => [r.id!, r.state === "PENDING" ? null : (r.submitted_at ?? null)]));
  return comments.flatMap((c) => {
    if (c.pull_request_review_id == null) return [c];
    const at = submitted.get(c.pull_request_review_id);
    return at ? [{ ...c, created_at: at }] : [];
  });
}

/**
 * Hours between two instants with whole weekend days removed, so Saturday and Sunday contribute nothing.
 * Partial days at each end are counted in full, which keeps a span inside one weekday exact.
 */
export function businessHoursBetween(start: number, end: number): number {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const DAY = 86_400_000;
  let total = 0;
  let cursor = start;
  while (cursor < end) {
    const at = new Date(cursor);
    const dayStart = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
    const sliceEnd = Math.min(dayStart + DAY, end);
    const weekday = new Date(dayStart).getUTCDay();
    if (weekday !== 0 && weekday !== 6) total += (sliceEnd - cursor) / 3_600_000;
    cursor = sliceEnd;
  }
  return total;
}

/** Hours from opening to the first maintainer response; to closing, or to `now`, when nobody answered. */
export function firstResponse(pr: PullRequest, responses: Response[], now: Date): Wait {
  const opened = Date.parse(pr.created_at);
  const times = responses
    .filter((r) => r.state !== "PENDING" && !isBot(r.user) && r.user!.login !== pr.user.login && MAINTAINER_ASSOCIATIONS.has(r.author_association))
    .map((r) => Date.parse(r.submitted_at ?? r.created_at ?? ""))
    .filter((t) => Number.isFinite(t) && t >= opened);
  const answered = times.length > 0;
  const closedAt = pr.closed_at ? Date.parse(pr.closed_at) : Number.NaN;
  const closed = !answered && Number.isFinite(closedAt);
  const until = answered ? Math.min(...times) : closed ? closedAt : now.getTime();
  return {
    number: pr.number,
    title: pr.title,
    author: pr.user.login,
    hours: (until - opened) / 3_600_000,
    businessHours: businessHoursBetween(opened, until),
    answered,
    closed
  };
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * The median is over answered pull requests; the maximum includes those still waiting. Both are wall-clock.
 * `withinTarget` is business hours, against the promise CONTRIBUTING.md actually makes.
 */
export function summarise(waits: Wait[]): Summary {
  const answered = waits.filter((w) => w.answered);
  return {
    count: waits.length,
    answered: answered.length,
    waiting: waits.filter((w) => !w.answered && !w.closed).length,
    closedUnanswered: waits.filter((w) => w.closed).length,
    medianHours: median(answered.map((w) => w.hours)),
    maxHours: waits.length ? Math.max(...waits.map((w) => w.hours)) : null,
    withinTarget: answered.filter((w) => w.businessHours <= TARGET_BUSINESS_HOURS).length
  };
}

const hours = (h: number | null) => (h === null ? "n/a" : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);

export function renderReport(summary: Summary, waits: Wait[], days: number, repo: string): string {
  const lines = [
    `## Time to first response on outside pull requests (${repo}, last ${days} days)`,
    "",
    "| Signal | Value |",
    "| --- | --- |",
    `| Outside pull requests | ${summary.count} (${summary.answered} answered, ${summary.waiting} waiting, ${summary.closedUnanswered} closed with no reply) |`,
    `| Median first response | ${hours(summary.medianHours)} |`,
    `| Longest wait | ${hours(summary.maxHours)} |`,
    `| Answered within ${TARGET_BUSINESS_DAYS} business days | ${summary.withinTarget} of ${summary.answered} |`
  ];
  if (waits.length) {
    lines.push("", "| PR | Author | First response |", "| --- | --- | --- |");
    for (const w of [...waits].sort((a, b) => b.hours - a.hours)) {
      lines.push(`| #${w.number} | ${w.author} | ${w.answered ? hours(w.hours) : w.closed ? `closed after ${hours(w.hours)}, no reply` : `waiting ${hours(w.hours)}`} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function ghPages<T>(path: string): T[] {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const out = execFileSync("gh", ["api", `${path}${sep}per_page=100&page=${page}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }); // NOSONAR typescript:S4036 repo tooling runs the developer's or CI runner's own gh
    const items = JSON.parse(out) as T[];
    all.push(...items);
    if (items.length < 100) return all;
  }
}

function main(args: string[]) {
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const days = Number(flag("--days") ?? 90);
  const repo = flag("--repo") ?? "tutors-sdk/tutors-mono-repo";
  const now = new Date();
  const since = now.getTime() - days * 86_400_000;
  const prs = ghPages<PullRequest>(`repos/${repo}/pulls?state=all&sort=created&direction=desc`).filter((pr) => Date.parse(pr.created_at) >= since && isOutside(pr));
  const waits = prs.map((pr) => {
    const reviews = ghPages<Response>(`repos/${repo}/pulls/${pr.number}/reviews`);
    const reviewComments = publishedReviewComments(reviews, ghPages<Response>(`repos/${repo}/pulls/${pr.number}/comments`));
    return firstResponse(pr, [...reviews, ...reviewComments, ...ghPages<Response>(`repos/${repo}/issues/${pr.number}/comments`)], now);
  });
  const summary = summarise(waits);
  process.stdout.write(args.includes("--json") ? `${JSON.stringify({ repo, days, summary, waits }, null, 2)}\n` : renderReport(summary, waits, days, repo));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2));
