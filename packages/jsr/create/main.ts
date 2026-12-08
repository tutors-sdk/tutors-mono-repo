#!/usr/bin/env node
import { realpathSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { useCliOutput } from "@tutors/logger-core";
import { runCli } from "./src/cli.ts";
import { runValidate } from "./src/validate-cli.ts";
import { runRewire } from "./src/rewire-cli.ts";
import { runPatternCreate } from "./src/pattern-cli.ts";
import { runImport } from "./src/import-cli.ts";

/** True when this module is the program entry point, so importing the package as a library never starts the prompts. */
function isMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

// `validate` checks a course folder, `--pattern` creates a course from a teaching pattern without prompts, `rewire`
// reorders, moves, retitles, hides and removes items, `import` proposes a course from a folder of existing material,
// and anything else starts the interactive creator. Lecturers reach these through `npx tutors <command>`.
if (isMain()) {
  useCliOutput("tutors-create");
  const args = process.argv.slice(2);
  const [command, ...rest] = args;
  const io = { out: (text: string) => process.stdout.write(text), err: (text: string) => process.stderr.write(text) };
  if (command === "validate") {
    process.exitCode = await runValidate(rest, io);
  } else if (command === "rewire") {
    process.exitCode = await runRewire(rest, io);
  } else if (command === "import") {
    process.exitCode = await runImport(rest, io);
  } else if (args.some((arg) => arg === "--pattern" || arg.startsWith("--pattern="))) {
    process.exitCode = runPatternCreate(args, io);
  } else {
    runCli();
  }
}
