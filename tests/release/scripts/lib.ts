/**
 * What the release scripts share: their --flag=value arguments, running a command, and stopping with a message.
 * Plain Node, run with tsx (`pnpm exec tsx tests/release/scripts/<script>.ts`).
 */
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { parseArgs } from "node:util";

/** `--name=value` or `--name value` for each name in `defaults`, else its default. */
export function flags<T extends Record<string, string>>(defaults: T): T {
  const options = Object.fromEntries(Object.keys(defaults).map((name) => [name, { type: "string" as const }]));
  const { values } = parseArgs({ args: process.argv.slice(2), options, strict: false, allowPositionals: true });
  const given = Object.fromEntries(Object.entries(values).filter(([, value]) => typeof value === "string"));
  return { ...defaults, ...given } as T;
}

export function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

/** Runs a command to completion, its output captured. On Windows a .cmd shim (pnpm) needs a shell. */
export function run(command: string, args: string[], cwd?: string): SpawnSyncReturns<string> {
  return spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, shell: process.platform === "win32" && command !== process.execPath });
}

/** The tsx command line for a script: `node <tsx cli> <script>`, so a script can run another without a shell. */
export const tsx = (repoRoot: string) => [process.execPath, `${repoRoot}/node_modules/tsx/dist/cli.mjs`] as const;
