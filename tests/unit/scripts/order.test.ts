import { describe, expect, it } from "vitest";
import { byCodeUnit } from "../../../tools/scripts/lib/order.mjs";

describe("byCodeUnit", () => {
  it("orders two strings by UTF-16 code unit and calls equal strings equal", () => {
    expect(byCodeUnit("a", "b")).toBe(-1);
    expect(byCodeUnit("b", "a")).toBe(1);
    expect(byCodeUnit("a", "a")).toBe(0);
    expect(byCodeUnit("", "")).toBe(0);
  });

  it("sorts as sort() with no compare function does: upper case before lower, accents last", () => {
    const words = ["é", "b", "B", "a", "z", "A", "a-b", "a b", "a", "10", "9", ""];
    expect([...words].sort(byCodeUnit)).toEqual(["", "10", "9", "A", "B", "a", "a", "a b", "a-b", "b", "z", "é"]);
  });
});
