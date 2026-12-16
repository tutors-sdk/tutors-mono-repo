import { describe, expect, it } from "vitest";
import {
  businessHoursBetween,
  firstResponse,
  isOutside,
  median,
  publishedReviewComments,
  renderReport,
  summarise,
  TARGET_BUSINESS_HOURS,
  type PullRequest,
  type Response,
  type Wait
} from "../../../tools/scripts/community-first-response.ts";

const pr = (over: Partial<PullRequest> = {}): PullRequest => ({
  number: 1,
  title: "fix: a typo",
  created_at: "2026-11-02T09:00:00Z",
  user: { login: "newcomer", type: "User" },
  author_association: "FIRST_TIME_CONTRIBUTOR",
  ...over
});
const by = (login: string, association: string, at: string, review = false, type = "User"): Response =>
  review ? { user: { login, type }, author_association: association, submitted_at: at } : { user: { login, type }, author_association: association, created_at: at };
const NOW = new Date("2026-11-10T09:00:00Z");
/** 2026-11-02 is a Monday, so the fixtures above sit on weekdays unless a test says otherwise. */
const wait = (over: Partial<Wait> = {}): Wait => ({ number: 1, title: "", author: "a", hours: 0, businessHours: 0, answered: true, closed: false, ...over });

describe("isOutside", () => {
  it("counts first-time and returning contributors as outside", () => {
    expect(isOutside(pr())).toBe(true);
    expect(isOutside(pr({ author_association: "CONTRIBUTOR" }))).toBe(true);
    expect(isOutside(pr({ author_association: "NONE" }))).toBe(true);
  });
  it("leaves out maintainers and bots", () => {
    expect(isOutside(pr({ author_association: "MEMBER" }))).toBe(false);
    expect(isOutside(pr({ author_association: "COLLABORATOR" }))).toBe(false);
    expect(isOutside(pr({ user: { login: "dependabot[bot]", type: "Bot" }, author_association: "NONE" }))).toBe(false);
  });
});

describe("firstResponse", () => {
  it("takes the earliest maintainer review or comment", () => {
    const wait = firstResponse(pr(), [by("lgriffin", "MEMBER", "2026-11-03T09:00:00Z", true), by("edeleastar", "OWNER", "2026-11-02T15:00:00Z")], NOW);
    expect(wait).toMatchObject({ answered: true, hours: 6 });
  });
  it("ignores bots, the author and other outside contributors", () => {
    const wait = firstResponse(
      pr(),
      [
        by("chatgpt-codex-connector[bot]", "NONE", "2026-11-02T09:05:00Z", true, "Bot"),
        by("newcomer", "FIRST_TIME_CONTRIBUTOR", "2026-11-02T10:00:00Z"),
        by("passer-by", "NONE", "2026-11-02T11:00:00Z"),
        by("lgriffin", "MEMBER", "2026-11-04T09:00:00Z")
      ],
      NOW
    );
    expect(wait.hours).toBe(48);
  });
  it("reports a pull request nobody has answered as waiting until now", () => {
    expect(firstResponse(pr(), [], NOW)).toMatchObject({ answered: false, closed: false, hours: 192 });
  });
  it("stops the clock when a pull request is closed without a reply", () => {
    expect(firstResponse(pr({ closed_at: "2026-11-03T09:00:00Z" }), [], NOW)).toMatchObject({ answered: false, closed: true, hours: 24 });
  });
});

describe("businessHoursBetween", () => {
  const at = (iso: string) => Date.parse(iso);

  it("counts a span inside one weekday exactly", () => {
    expect(businessHoursBetween(at("2026-11-02T09:00:00Z"), at("2026-11-02T15:00:00Z"))).toBe(6);
  });
  it("gives a whole weekend no weight at all", () => {
    expect(businessHoursBetween(at("2026-11-07T00:00:00Z"), at("2026-11-09T00:00:00Z"))).toBe(0);
  });
  it("skips the weekend between a Friday evening and a Monday morning", () => {
    // 64 calendar hours, but only Friday's last 7 and Monday's first 9 are business time.
    const friday = at("2026-11-06T17:00:00Z");
    const monday = at("2026-11-09T09:00:00Z");
    expect((monday - friday) / 3_600_000).toBe(64);
    expect(businessHoursBetween(friday, monday)).toBe(16);
  });
  it("is zero for a reversed or empty span", () => {
    expect(businessHoursBetween(at("2026-11-03T09:00:00Z"), at("2026-11-02T09:00:00Z"))).toBe(0);
    expect(businessHoursBetween(at("2026-11-02T09:00:00Z"), at("2026-11-02T09:00:00Z"))).toBe(0);
  });
});

describe("the 5-business-day promise", () => {
  it("keeps the promise for a Friday pull request answered on Monday, though 64 calendar hours passed", () => {
    const w = firstResponse(pr({ created_at: "2026-11-06T17:00:00Z" }), [by("lgriffin", "MEMBER", "2026-11-09T09:00:00Z", true)], NOW);
    expect(w.hours).toBe(64);
    expect(w.businessHours).toBe(16);
    expect(summarise([w]).withinTarget).toBe(1);
  });
  it("counts four working days as kept, where the old 48-hour target would have failed it", () => {
    const w = firstResponse(pr(), [by("lgriffin", "MEMBER", "2026-11-06T09:00:00Z", true)], NOW);
    expect(w.hours).toBe(96);
    expect(w.businessHours).toBe(96);
    expect(w.businessHours).toBeLessThanOrEqual(TARGET_BUSINESS_HOURS);
    expect(summarise([w]).withinTarget).toBe(1);
  });
  it("breaks the promise once six working days have passed", () => {
    const w = firstResponse(pr(), [by("lgriffin", "MEMBER", "2026-11-10T10:00:00Z", true)], NOW);
    expect(w.businessHours).toBeGreaterThan(TARGET_BUSINESS_HOURS);
    expect(summarise([w]).withinTarget).toBe(0);
  });
});

describe("summarise", () => {
  it("takes the median over answered pull requests and the maximum over all", () => {
    const summary = summarise([
      wait({ number: 1, hours: 2, businessHours: 2 }),
      wait({ number: 2, hours: 10, businessHours: 10 }),
      wait({ number: 3, hours: 60, businessHours: 60 }),
      wait({ number: 4, hours: 100, businessHours: 100, answered: false })
    ]);
    expect(summary).toEqual({ count: 4, answered: 3, waiting: 1, closedUnanswered: 0, medianHours: 10, maxHours: 100, withinTarget: 3 });
  });
  it("has no median or maximum when there is nothing to measure", () => {
    expect(summarise([])).toMatchObject({ count: 0, medianHours: null, maxHours: null });
    expect(median([1, 3])).toBe(2);
  });
});

describe("renderReport", () => {
  it("prints the headline numbers and each pull request, longest first", () => {
    const waits = [wait({ number: 7, author: "a", hours: 5, businessHours: 5 }), wait({ number: 9, author: "b", hours: 72, businessHours: 24, answered: false })];
    const text = renderReport(summarise(waits), waits, 90, "tutors-sdk/tutors-mono-repo");
    expect(text).toContain("| Median first response | 5.0 h |");
    expect(text).toContain("| Answered within 5 business days | 1 of 1 |");
    expect(text).toContain("| Longest wait | 3.0 days |");
    expect(text.indexOf("#9")).toBeLessThan(text.indexOf("#7"));
    expect(text).toContain("| #9 | b | waiting 3.0 days |");
  });
});

describe("publishedReviewComments", () => {
  const review = (id: number, state: string, submitted_at: string | null): Response => ({
    id,
    state,
    submitted_at,
    user: { login: "lgriffin", type: "User" },
    author_association: "MEMBER"
  });
  const inline = (reviewId: number | null, at: string): Response => ({
    pull_request_review_id: reviewId,
    created_at: at,
    user: { login: "lgriffin", type: "User" },
    author_association: "MEMBER"
  });

  it("times an inline comment by its review's submission", () => {
    const [c] = publishedReviewComments([review(7, "COMMENTED", "2026-11-04T09:00:00Z")], [inline(7, "2026-11-02T10:00:00Z")]);
    expect(firstResponse(pr(), [c!], NOW).hours).toBe(48);
  });
  it("drops comments on a pending review, and the pending review itself counts for nothing", () => {
    const reviews = [review(8, "PENDING", null)];
    const comments = publishedReviewComments(reviews, [inline(8, "2026-11-02T10:00:00Z")]);
    expect(comments).toEqual([]);
    expect(firstResponse(pr(), [...reviews, ...comments], NOW)).toMatchObject({ answered: false });
  });
  it("keeps a comment with no review as it is", () => {
    expect(publishedReviewComments([], [inline(null, "2026-11-02T10:00:00Z")])).toHaveLength(1);
  });
});
