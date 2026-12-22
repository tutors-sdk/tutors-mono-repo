import { describe, expect, it } from "vitest";
import { byCodeUnit } from "../../../src/services/time/src/utils/code-unit-order";

describe("byCodeUnit", () => {
  it("compares two strings by UTF-16 code unit and calls equal strings equal", () => {
    expect(byCodeUnit("alice", "bob")).toBe(-1);
    expect(byCodeUnit("bob", "alice")).toBe(1);
    expect(byCodeUnit("alice", "alice")).toBe(0);
  });

  it("sorts as sort() with no compare function does: upper case first, accents last", () => {
    expect(["bob", "Zoe", "alice", "émile", "2024-01-08", "2023-12-25"].sort(byCodeUnit)).toEqual(["2023-12-25", "2024-01-08", "Zoe", "alice", "bob", "émile"]);
  });
});
