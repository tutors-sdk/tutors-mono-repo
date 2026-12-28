import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { hostname } from "node:os";
import { delimiter, dirname, join } from "node:path";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";

export interface Outcome {
  ok: boolean;
  out: string;
}

export interface RunningApp {
  /** Where the app answers, or null when it is not running. */
  url: string | null;
  /** The status it ended with, or null while it runs. */
  exitCode: () => number | null;
  /** Everything it has printed so far. */
  out: () => string;
  request: (url: URL, init: RequestInit) => Promise<Response>;
  /** Waits for what the app is still printing. */
  settle: () => Promise<void>;
  stop: () => Promise<void>;
}

/** What a lab is carried out on: this computer, or a pretend one in the tests. */
export interface Machine {
  run: (command: string, cwd: string) => Promise<Outcome>;
  start: (command: string, cwd: string) => Promise<RunningApp>;
  portFree: (port: number) => Promise<boolean>;
}

type Env = Record<string, string | undefined>;

/** What a command needs to reach the network from behind a proxy or a private registry. Nothing else is passed on. */
const PASS_ON = /^(?:https?_proxy|no_proxy|node_extra_ca_certs|ssl_cert_file|npm_config_registry)$/i;

/** The folders holding Node, npm and git. A folder of installed programs, such as npx adds, is left out. */
export function toolFolders(path: string, node: string = process.execPath): string[] {
  const holdsTool = (dir: string) => ["node", "npm", "git"].some((tool) => existsSync(join(dir, tool)));
  const own = path.split(delimiter).filter((dir) => dir && !/node_modules[\\/]\.bin$/.test(dir));
  return [...new Set([...[dirname(node), ...own].filter(holdsTool), "/usr/local/bin", "/usr/bin", "/bin"])];
}

/** A student's new computer: an empty home folder, and no settings or keys of the person running the check. */
export function cleanEnv(home: string, from: Env = process.env): Record<string, string> {
  mkdirSync(home, { recursive: true });
  const env: Record<string, string> = {
    PATH: toolFolders(from.PATH ?? "").join(delimiter),
    HOME: home,
    LANG: "en_IE.UTF-8",
    NO_COLOR: "1",
    npm_config_cache: join(home, ".npm"),
    npm_config_audit: "false",
    npm_config_fund: "false",
    npm_config_update_notifier: "false"
  };
  for (const [name, value] of Object.entries(from)) if (value !== undefined && PASS_ON.test(name)) env[name] = value;
  return env;
}

const HERE = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::]", "[::1]", hostname().toLowerCase()]);

/** The address an app says it is on. Some print the computer's own name instead of localhost, and some only a port. */
export function addressIn(text: string): string | null {
  for (const [, host, port] of text.matchAll(/https?:\/\/(\[[:\d]+\]|[\w.-]+):(\d+)/g)) if (HERE.has(host.toLowerCase())) return `http://localhost:${port}`;
  const port = /\b(?:port |localhost:)(\d{2,5})\b/i.exec(text)?.[1];
  return port ? `http://localhost:${port}` : null;
}

/** How much of a program's output is kept, in characters, and how long to wait for one to stop, in milliseconds. */
const KEEP = 60_000;
const GRACE = 2_000;

/** Runs a command in a process group of its own, so that everything it started can be stopped with it. */
function launch(command: string, cwd: string, env: Record<string, string>) {
  const child = spawn("/bin/sh", ["-c", command], { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  let text = "";
  let code: number | null = null;
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (data: Buffer) => (text = (text + data.toString()).slice(-KEEP)));
  const done = new Promise<void>((resolve) => {
    child.on("error", (error) => (text += error.message));
    child.on("close", (status) => {
      code = status ?? 1;
      resolve();
    });
  });
  const kill = () => {
    try {
      if (child.pid) process.kill(-child.pid, "SIGKILL");
    } catch {
      // It has stopped already.
    }
  };
  const stop = async () => {
    kill();
    await Promise.race([done, sleep(GRACE, undefined, { ref: false })]);
  };
  return { done, stop, out: () => text, code: () => code };
}

export interface LocalMachineOptions {
  env?: Env;
  /** Longest a command may take, in milliseconds. */
  commandLimit?: number;
  /** Longest an app may take to answer, in milliseconds. */
  startLimit?: number;
}

export function localMachine(home: string, { env: from, commandLimit = 240_000, startLimit = 20_000 }: LocalMachineOptions = {}): Machine {
  const env = cleanEnv(home, from);

  const answers = async (url: string) => {
    try {
      await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(2_000) });
      return true;
    } catch {
      return false;
    }
  };

  return {
    async run(command, cwd) {
      const task = launch(command, cwd, env);
      const finished = await Promise.race([task.done.then(() => true), sleep(commandLimit, false, { ref: false })]);
      if (finished) return { ok: task.code() === 0, out: task.out() };
      await task.stop();
      return { ok: false, out: `${task.out()}\nIt was still running after ${commandLimit / 1000} seconds.` };
    },
    async start(command, cwd) {
      const task = launch(command, cwd, env);
      const giveUp = Date.now() + startLimit;
      let url: string | null = null;
      while (!url && task.code() === null && Date.now() < giveUp) {
        const said = addressIn(task.out());
        if (said && (await answers(said))) url = said;
        else await sleep(60);
      }
      // An app that prints its address and then fails is a failure to start.
      await sleep(100);
      return {
        url: task.code() === null ? url : null,
        exitCode: task.code,
        out: task.out,
        request: (at, init) => fetch(at, init),
        settle: () => sleep(60),
        stop: task.stop
      };
    },
    portFree: (port) =>
      new Promise((resolve) => {
        const server = createServer();
        server.once("error", () => resolve(false));
        server.listen(port, "localhost", () => server.close(() => resolve(true)));
      })
  };
}
