import { describe, expect, it } from "vitest";
import { tutorsJsonUrl } from "../../../src/apps/reader/src/lib/server/feedback.ts";

describe("the course lecturer feedback names", () => {
  it("is read only from a Netlify site over https, never a loopback, private or internal host", () => {
    expect(tutorsJsonUrl("cs101")).toBe("https://cs101.netlify.app/tutors.json");
    expect(tutorsJsonUrl("CS101.netlify.app")).toBe("https://cs101.netlify.app/tutors.json");
    for (const id of ["localhost:3000", "192.168.1.10", "127.0.0.1", "internal.example.com", "a/b", "evil.netlify.app.example.com", "deep.site.netlify.app", "-bad", "", "x".repeat(64)]) {
      expect(tutorsJsonUrl(id), id).toBeNull();
    }
  });
});
