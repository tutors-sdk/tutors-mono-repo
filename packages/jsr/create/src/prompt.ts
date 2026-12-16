// tutors create (cli.ts) asks its questions one line at a time, as the browser's and Deno's global prompt() did:
// the message, a space, then one line read synchronously from stdin, without its line ending; null at end of input.
// Node has no global prompt(), so the creator imports this one.
import { Buffer } from "node:buffer";
import { readSync } from "node:fs";
import process from "node:process";

const wait = new Int32Array(new SharedArrayBuffer(4));

export function prompt(message = ""): string | null {
  process.stdout.write(`${message} `);
  const byte = Buffer.alloc(1);
  const bytes: number[] = [];
  for (;;) {
    let read: number;
    try {
      read = readSync(0, byte, 0, 1, null);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // A non-blocking stdin has nothing yet: wait a moment rather than spin.
      if (code === "EAGAIN") {
        Atomics.wait(wait, 0, 0, 10);
        continue;
      }
      if (code === "EOF") read = 0;
      else throw error;
    }
    if (read === 0) {
      if (bytes.length === 0) return null;
      break;
    }
    if (byte[0] === 0x0a) break;
    bytes.push(byte[0]!);
  }
  return Buffer.from(bytes).toString("utf8").replace(/\r$/, "");
}
