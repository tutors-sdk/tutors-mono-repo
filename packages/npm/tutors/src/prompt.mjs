// tutors create (packages/jsr/create/src/cli.ts) asks its questions with the global prompt() that Deno and browsers
// have and Node does not. The npm bundle injects this one in its place (esbuild `inject`): the same contract, the
// message, a space, then one line read synchronously from stdin, without its line ending; null at end of input.
import { readSync } from "node:fs";

const wait = new Int32Array(new SharedArrayBuffer(4));

export function prompt(message = "") {
  process.stdout.write(`${message} `);
  const byte = Buffer.alloc(1);
  const bytes = [];
  for (;;) {
    let read;
    try {
      read = readSync(0, byte, 0, 1, null);
    } catch (error) {
      // A non-blocking stdin has nothing yet: wait a moment rather than spin.
      if (error.code === "EAGAIN") {
        Atomics.wait(wait, 0, 0, 10);
        continue;
      }
      if (error.code === "EOF") read = 0;
      else throw error;
    }
    if (read === 0) {
      if (bytes.length === 0) return null;
      break;
    }
    if (byte[0] === 0x0a) break;
    bytes.push(byte[0]);
  }
  return Buffer.from(bytes).toString("utf8").replace(/\r$/, "");
}
