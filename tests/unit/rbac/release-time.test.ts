import { describe, expect, it } from "vitest";
import { inUtc, inZone, ownTimeZone, releaseField, releaseInstant, suggestedRelease } from "../../../src/ui/navigation/src/buttons/release-time.ts";

describe("releaseInstant", () => {
  it("reads what was typed as UTC", () => {
    expect(releaseInstant("2027-07-05T09:00")).toBe("2027-07-05T09:00:00.000Z");
  });

  it.each(["", "2027-07-05", "2027-07-05T09", "x2027-07-05T09:00", "2027-07-05T09:00Z", "2027-13-05T09:00", "2027-02-30T09:00"])("refuses %j", (value) => {
    expect(releaseInstant(value)).toBeNull();
  });

  it("goes back into the field as it was typed", () => {
    expect(releaseField("2027-07-05T09:00:00.000Z")).toBe("2027-07-05T09:00");
  });
});

describe("suggestedRelease", () => {
  it.each([
    ["Friday", "2027-01-01T15:30:00Z", "2027-01-04T09:00:00.000Z"],
    ["Sunday", "2027-01-03T23:59:00Z", "2027-01-04T09:00:00.000Z"],
    ["Monday before 09:00", "2027-01-04T08:00:00Z", "2027-01-11T09:00:00.000Z"],
    ["Tuesday", "2027-01-05T00:00:00Z", "2027-01-11T09:00:00.000Z"]
  ])("starts on next Monday at 09:00 UTC from a %s", (_day, now, suggested) => {
    expect(suggestedRelease([], Date.parse(now))).toBe(suggested);
  });

  it("starts a week after the latest release still to come", () => {
    expect(suggestedRelease(["2027-01-18T10:15:00.000Z", "2027-01-11T09:00:00.000Z"], Date.parse("2027-01-04T08:00:00Z"))).toBe("2027-01-25T10:15:00.000Z");
  });

  it("does not follow on from a release that has passed", () => {
    expect(suggestedRelease(["2027-01-04T08:00:00.000Z"], Date.parse("2027-01-04T08:00:00Z"))).toBe("2027-01-11T09:00:00.000Z");
  });
});

describe("showing a release time", () => {
  it("names UTC", () => {
    expect(inUtc("2027-07-05T09:00:00.000Z", "en")).toBe("Mon, Jul 5, 2027, 09:00 UTC");
  });

  it.each([
    ["winter", "2027-01-11T09:00:00.000Z", "Mon, Jan 11, 2027, 09:00"],
    ["summer", "2027-07-05T09:00:00.000Z", "Mon, Jul 5, 2027, 10:00"]
  ])("follows Dublin's clock in %s", (_season, instant, shown) => {
    expect(inZone(instant, "en", "Europe/Dublin")).toBe(shown);
  });

  it("knows the computer's time zone", () => {
    expect(ownTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
