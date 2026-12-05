// gen imports archiver 7's default export, `archiver(format, options)`. archiver 8 exports the archive classes
// instead, and archiver 7's glob 10 carries advisories with no fixed 10.x, so the npm package bundles this
// adapter in its place: the same call over archiver 8, as tests/support/archiver-shim.ts does for the test suites.
import { TarArchive, ZipArchive } from "archiver";

export default function archiver(format, options) {
  if (format === "zip") return new ZipArchive(options);
  if (format === "tar") return new TarArchive(options);
  throw new Error(`Unknown archiver format: ${format}`);
}
