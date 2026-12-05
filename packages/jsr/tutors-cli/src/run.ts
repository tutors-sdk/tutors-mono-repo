import process from "node:process";
import { runValidate } from "@tutors/tutors-create/validate";
import { runImport } from "@tutors/tutors-create/import";
import { runRewire } from "@tutors/tutors-create/rewire";
import { runPatternCreate } from "@tutors/tutors-create/pattern";
import { runCli } from "@tutors/tutors-create/cli";
import { commandFor, usage } from "./commands.ts";
import config from "../package.json" with { type: "json" };

/**
 * Runs one tutors command and returns its exit status (Rule 0777). The generator and tutors-lite build the course in
 * the current folder when their main module is loaded, so they are imported only when asked for. The bin
 * (main.ts) passes the command line; the JSR forwarding packages (jsr-forward/) pass the command their old name
 * stood for, so `deno run jsr:@tutors/tutors` and `npx tutors build` run the same code (Rule 0807).
 */
export async function runTutors(args: readonly string[]): Promise<number> {
  const io = { out: (text: string) => process.stdout.write(text), err: (text: string) => process.stderr.write(text) };
  const command = commandFor(args);
  switch (command.kind) {
    case "build":
      await import("@tutors/tutors");
      return Number(process.exitCode ?? 0);
    case "website":
      await import("@tutors/tutors-lite");
      return Number(process.exitCode ?? 0);
    case "validate":
      return await runValidate(command.args, io);
    case "import":
      return await runImport(command.args, io);
    case "rewire":
      return await runRewire(command.args, io);
    case "create":
      if (command.args.some((arg) => arg === "--pattern" || arg.startsWith("--pattern="))) return runPatternCreate(command.args, io);
      runCli();
      return Number(process.exitCode ?? 0);
    case "version":
      process.stdout.write(`tutors ${config.version}\n`);
      return 0;
    case "help":
      if (command.unknown) process.stderr.write(`tutors: no command "${command.unknown}"\n\n`);
      (command.unknown ? process.stderr : process.stdout).write(usage);
      return command.unknown ? 2 : 0;
  }
}
