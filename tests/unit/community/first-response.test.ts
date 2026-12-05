import { describe, expect, it } from "vitest";
import { firstResponse, isOutside, median, publishedReviewComments, renderReport, summarise, type PullRequest, type Response } from "../../../scripts/community-first-response.ts";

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

describe("summarise", () => {
  it("takes the median over answered pull requests and the maximum over all", () => {
    const summary = summarise([
      { number: 1, title: "", author: "a", hours: 2, answered: true, closed: false },
      { number: 2, title: "", author: "b", hours: 10, answered: true, closed: false },
      { number: 3, title: "", author: "c", hours: 60, answered: true, closed: false },
      { number: 4, title: "", author: "d", hours: 100, answered: false, closed: false }
    ]);
    expect(summary).toEqual({ count: 4, answered: 3, waiting: 1, closedUnanswered: 0, medianHours: 10, maxHours: 100, withinTarget: 2 });
  });
  it("has no median or maximum when there is nothing to measure", () => {
    expect(summarise([])).toMatchObject({ count: 0, medianHours: null, maxHours: null });
    expect(median([1, 3])).toBe(2);
  });
});

describe("renderReport", () => {
  it("prints the headline numbers and each pull request, longest first", () => {
    const waits = [
      { number: 7, title: "", author: "a", hours: 5, answered: true, closed: false },
      { number: 9, title: "", author: "b", hours: 72, answered: false, closed: false }
    ];
    const text = renderReport(summarise(waits), waits, 90, "tutors-sdk/tutors-mono-repo");
    expect(text).toContain("| Median first response | 5.0 h |");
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
