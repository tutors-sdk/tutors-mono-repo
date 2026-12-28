import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll } from "vitest";
import type { Machine } from "../../src/course/lab-check/src/machine.ts";
import { Project } from "../../src/course/lab-check/src/project.ts";

export interface Asked {
  method: string;
  path: string;
  body: string;
  cookie: string;
}
export interface Reply {
  status?: number;
  body?: string;
  headers?: [string, string][];
  /** What the app prints in the terminal as it answers. */
  prints?: string;
  /** The app stops instead of answering. */
  dies?: boolean;
}

/** An app is its answers. One that cannot start is what it prints, and a script that does its work and ends is `ends`. */
export type PretendApp = string | { ends: string } | ((asked: Asked) => Reply | string);

export interface Pretend {
  /** What a command prints and changes. A thrown error is a failed command; a command not listed prints nothing. */
  commands?: Record<string, (project: Project) => string | void>;
  app?: (project: Project, command: string) => PretendApp;
  busyPorts?: number[];
}

/** A computer for a lab to run on that starts no process, so a whole lab takes milliseconds. */
export function pretendMachine({ commands = {}, app = () => "nothing to start", busyPorts = [] }: Pretend = {}) {
  const ran: string[] = [];
  const machine: Machine = {
    run: async (command, cwd) => {
      ran.push(command);
      try {
        return { ok: true, out: commands[command]?.(new Project(cwd)) ?? "" };
      } catch (error) {
        return { ok: false, out: (error as Error).message };
      }
    },
    start: async (command, cwd) => {
      ran.push(command);
      const running = app(new Project(cwd), command);
      const answers = typeof running === "function" ? running : null;
      let printed = "Server running on http://localhost:3000";
      if (typeof running === "string") printed = running;
      else if (typeof running === "object") printed = running.ends;
      let code: number | null = answers ? null : Number(typeof running === "string");
      return {
        url: answers ? "http://localhost:3000" : null,
        exitCode: () => code,
        out: () => printed,
        settle: async () => {},
        stop: async () => {},
        request: async (url, init) => {
          if (!answers || code !== null) throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
          const headers = new Headers(init.headers);
          const answer = answers({
            method: init.method ?? "GET",
            path: url.pathname + url.search,
            body: typeof init.body === "string" ? init.body : "",
            cookie: headers.get("cookie") ?? ""
          });
          const reply = typeof answer === "string" ? { body: answer } : answer;
          printed += reply.prints ? `\n${reply.prints}` : "";
          if (reply.dies) {
            code = 1;
            throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
          }
          return new Response(reply.body ?? "", { status: reply.status ?? 200, headers: reply.headers });
        }
      };
    },
    portFree: async (port) => !busyPorts.includes(port)
  };
  return { ...machine, ran };
}

/** Writes files into a new folder under the system's temporary folder, removed after the test file. */
export function folderOf(files: Record<string, string | Uint8Array> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "tutors-lab-check-test-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
}
