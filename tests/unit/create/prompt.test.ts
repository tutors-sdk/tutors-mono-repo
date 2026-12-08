import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What stdin holds: each entry is what one readSync call finds, a byte, an error code, or the end of input.
let stdin: (number | "EAGAIN" | "EOF" | "EIO" | "end")[] = [];

vi.mock("node:fs", async (original) => ({
  ...(await original<typeof import("node:fs")>()),
  readSync: (_fd: number, buffer: Uint8Array) => {
    const next = stdin.shift() ?? "end";
    if (next === "end") return 0;
    if (typeof next === "string") throw Object.assign(new Error(next), { code: next });
    buffer[0] = next;
    return 1;
  }
}));

const { prompt } = await import("../../../packages/jsr/create/src/prompt.ts");

const bytes = (text: string) => [...Buffer.from(text, "utf8")];

// tutors create asks its questions with this prompt(), as it did with the browser's and Deno's global one.
describe("prompt", () => {
  let out = "";

  beforeEach(() => {
    out = "";
    vi.spyOn(process.stdout, "write").mockImplementation((text) => ((out += String(text)), true));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    stdin = [];
  });

  it("writes the message and a space, then answers with one line without its line ending", () => {
    stdin = [...bytes("Web Development\nnext line\n")];
    expect(prompt("Course title?")).toBe("Web Development");
    expect(out).toBe("Course title? ");
    expect(prompt()).toBe("next line");
  });

  it("drops a Windows line ending and keeps the rest of the line as UTF-8", () => {
    stdin = [...bytes("Gaeilge é\r\n")];
    expect(prompt("Language?")).toBe("Gaeilge é");
  });

  it("answers with what it has when input ends mid-line, and null when input has ended", () => {
    stdin = [...bytes("last")];
    expect(prompt("?")).toBe("last");
    expect(prompt("?")).toBeNull();
    stdin = ["EOF"];
    expect(prompt("?")).toBeNull();
  });

  it("waits when a non-blocking stdin has nothing yet, then reads the line", () => {
    stdin = ["EAGAIN", ...bytes("y\n")];
    expect(prompt("Continue?")).toBe("y");
  });

  it("lets any other read error through", () => {
    stdin = ["EIO"];
    expect(() => prompt("?")).toThrow("EIO");
  });
});
