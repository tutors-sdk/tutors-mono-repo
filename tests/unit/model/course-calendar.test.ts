import { afterEach, describe, expect, it, vi } from "vitest";
import { initCalendar, type Course } from "../../../packages/jsr/model/src/tutors.ts";

/** Three teaching weeks, one week apart, in the new calendar format. */
function courseWithCalendar(): Course {
  return {
    calendar: {
      title: "Semester 1",
      year: 2026,
      weeks: [
        { date: "2026-09-07", week: 1, topic: "Week One" },
        { date: "2026-09-14", week: 2, topic: "Week Two" },
        { date: "2026-09-21", week: 3, topic: "Week Three" },
        { date: "2026-09-28", week: 4, topic: "Week Four" }
      ]
    }
  } as unknown as Course;
}

describe("initCalendar: which week is current", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses the instant it is given, not the system clock", () => {
    const course = courseWithCalendar();
    initCalendar(course, Date.parse("2026-09-16T09:05:00.000Z"));
    expect(course.courseCalendar?.currentWeek?.title).toBe("Week Two");
  });

  it("gives the same answer however long ago or far ahead the system clock is", () => {
    const frozen = Date.parse("2026-09-16T09:05:00.000Z");
    for (const systemNow of ["2020-01-01T00:00:00Z", "2026-09-30T00:00:00Z", "2040-06-01T00:00:00Z"]) {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(systemNow));
      const course = courseWithCalendar();
      initCalendar(course, frozen);
      expect(course.courseCalendar?.currentWeek?.title).toBe("Week Two");
      vi.useRealTimers();
    }
  });

  it("reads the system clock when no instant is given, so callers that do not pass one are unchanged", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-22T12:00:00Z"));
    const course = courseWithCalendar();
    initCalendar(course);
    expect(course.courseCalendar?.currentWeek?.title).toBe("Week Three");
  });

  it("has no current week before the first or after the last dated week", () => {
    const before = courseWithCalendar();
    initCalendar(before, Date.parse("2026-01-01T00:00:00Z"));
    expect(before.courseCalendar?.currentWeek).toBeUndefined();

    const after = courseWithCalendar();
    initCalendar(after, Date.parse("2027-01-01T00:00:00Z"));
    expect(after.courseCalendar?.currentWeek).toBeUndefined();
  });
});

describe("initCalendar: the last week of the calendar", () => {
  const current = (instant: string) => {
    const course = courseWithCalendar();
    initCalendar(course, Date.parse(instant));
    return course.courseCalendar?.currentWeek?.title;
  };

  it("is current during the seven days after it starts, like every other week", () => {
    expect(current("2026-09-28T00:00:00.001Z")).toBe("Week Four");
    expect(current("2026-10-01T12:00:00Z")).toBe("Week Four");
  });

  it("ends seven days after its start, with the same boundaries as the weeks before it", () => {
    // Its start instant still belongs to the week before, as for any other week.
    expect(current("2026-09-28T00:00:00.000Z")).toBe("Week Three");
    expect(current("2026-10-05T00:00:00.000Z")).toBe("Week Four");
    expect(current("2026-10-05T00:00:00.001Z")).toBeUndefined();
  });

  it("reads a calendar date written as a full ISO instant the same way", () => {
    const course = {
      calendar: { title: "Semester 1", weeks: [{ date: "2026-12-14T00:00:00.000Z", week: 16, topic: "Last Week" }] }
    } as unknown as Course;
    initCalendar(course, Date.parse("2026-12-16T12:00:00Z"));
    expect(course.courseCalendar?.currentWeek?.title).toBe("Last Week");
  });
});
