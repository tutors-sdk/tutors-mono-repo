#!/usr/bin/env node
import process from "node:process";
import { runTutors } from "./src/run.ts";

// One program for every Tutors tool (Rule 0777). exitCode, not exit(): let stdout and stderr drain first.
process.exitCode = await runTutors(process.argv.slice(2));
