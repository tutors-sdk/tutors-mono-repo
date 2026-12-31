import { describe, expect, it } from "vitest";
import { boundedText } from "../../../src/apps/reader/src/lib/server/bounded-text.ts";

/** A response whose body arrives in these chunks, with no declared length. */
function chunked(...chunks: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(encoder.encode(chunk)); c.close(); } }));
}

describe("boundedText", () => {
  it("joins the chunks of a body that is exactly the limit", async () => {
    expect(await boundedText(chunked("ab", "cd"), 4)).toBe("abcd");
  });
  it("counts bytes, not characters", async () => {
    expect(await boundedText(chunked("é"), 2)).toBe("é");
    expect(await boundedText(chunked("éa"), 2)).toBeNull();
  });
  it("answers null once the bytes read pass the limit", async () => {
    expect(await boundedText(chunked("ab", "cde"), 4)).toBeNull();
  });
  it("answers null for a declared length over the limit without reading the body", async () => {
    let pulled = 0;
    const body = new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(1)); } }, { highWaterMark: 0 });
    expect(await boundedText(new Response(body, { headers: { "content-length": "5" } }), 4)).toBeNull();
    expect(pulled).toBe(0);
  });
  it("reads a message without a body as empty text", async () => {
    expect(await boundedText(new Response(null), 4)).toBe("");
  });
});
