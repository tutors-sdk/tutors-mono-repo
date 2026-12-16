// archiver 7's default export, `archiver(format, options)`, over archiver 8's classes: what a generator from before
// the npm move (#640) imports as `npm:archiver@^7`, for tools/scripts/release/tutors-at.mjs.
import { TarArchive, ZipArchive } from "archiver";

export default function archiver(format, options) {
  if (format === "zip") return new ZipArchive(options);
  if (format === "tar") return new TarArchive(options);
  throw new Error(`Unknown archiver format: ${format}`);
}
