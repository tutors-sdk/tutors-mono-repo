import * as fs from "node:fs";
import * as path from "node:path";
import * as yaml from "js-yaml";
import { ZipArchive } from "archiver";

export function removeFirstLine(str: string): string {
  return str.split("\n").slice(1).join("\n");
}

export function writeFile(
  folder: string,
  filename: string,
  contents: string,
): void {
  if (!fs.existsSync(folder)) {
    //sh.mkdir(folder);
    fs.mkdirSync(folder, { recursive: true });
  }
  return fs.writeFileSync(folder + "/" + filename, contents);
}

export function findFirstMatchingString(
  strings: string[],
  search: string,
  courseRoot: string,
): string {
  search = search.replace(courseRoot, "");
  for (const str of strings) {
    if (search.includes(str)) {
      if (str === "/topic" && search.slice(1).includes("/")) {
        return "unknown";
      } else {
        return str.slice(1);
      }
    }
  }
  return "unknown";
}

export function findLastMatchingString(
  loTypes: string[],
  path: string,
  courseRoot: string,
): string {
  path = path.replace(courseRoot, "");
  const segments = path.split("/");
  const sortedTypes = [...loTypes].sort((a, b) => b.length - a.length);
  for (let i = segments.length - 1; i >= 0; i--) {
    for (let j = 0; j < sortedTypes.length; j++) {
      const loType = sortedTypes[j].slice(1);
      if (segments[i].startsWith(loType)) {
        return loType;
      }
    }
  }
  return "unknown";
}

export function getFileName(filePath: string) {
  const fileName = filePath.replace(/^.*[\\\/]/, "");
  return fileName;
}

export function getFileType(fileName: string): string {
  if (fileName.includes(".")) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return fileName.split(".").pop()!;
  } else {
    return "";
  }
}

export function readWholeFile(path: string): string {
  if (fs.existsSync(path)) {
    const array = fs.readFileSync(path).toString();
    return array;
  } else {
    process.stderr.write(`unable to locate ${path}\n`);
  }
  return "";
}

export function readFirstLineFromFile(path: string): string {
  if (fs.existsSync(path)) {
    const array = fs.readFileSync(path).toString().split("\n");
    return array[0].replaceAll("\r", "");
  } else {
    process.stderr.write(`unable to locate ${path}\n`);
  }
  return "";
}

export function getHeaderFromBody(body: string): string {
  let header = "";
  const array = body.split("\n");
  if (array[0][0] === "#") {
    header = array[0].substring(1);
  } else {
    header = array[0];
  }
  // "# Title\r\n" is the title "Title", not " Title\r"
  return header.trim();
}

export function withoutHeaderFromBody(body: string): string {
  let content = body;
  const line1 = content.indexOf("\n");
  content = content.substring(line1 + 1, content.length);
  content = content.trim();
  const line2 = content.indexOf("\n");
  if (line2 > -1) {
    content = content.substring(0, line2);
  }
  return content;
}

/**
 * Copy a folder recursively.
 *
 * An optional filter selects which source paths are copied, receiving each file and
 * directory in turn; returning false for a directory skips the whole subtree.
 */
export function copyFolder(src: string, dest: string, filter?: (src: string) => boolean): void {
  try {
    // Delete destination if it exists to ensure clean overwrite
    if (fs.existsSync(dest)) {
      fs.rmSync(dest, { recursive: true, force: true }); // NOSONAR tssecurity:S8707 the course author's own build names its output folder
    }

    const stats = fs.statSync(src);
    if (stats.isDirectory()) {
      // Create destination directory and copy contents
      fs.mkdirSync(dest, { recursive: true }); // NOSONAR tssecurity:S8707 the course author's own build names its output folder
      fs.cpSync(src, dest, { recursive: true, filter: filter ? (source) => filter(source) : undefined });
    } else {
      // For single file, ensure parent directory exists
      fs.mkdirSync(path.dirname(dest), { recursive: true }); // NOSONAR tssecurity:S8707 the course author's own build names its output folder
      fs.copyFileSync(src, dest); // NOSONAR tssecurity:S8707 the course author's own build names its output folder
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Error copying folder from ${src} to ${dest}: ${message}\n`);
    throw error;
  }
}

export function copyFile(src: string, dest: string): void {
  try {
    fs.cpSync(src, dest, { force: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Error copying file from ${src} to ${dest}: ${message}\n`);
    throw error;
  }
}

/**
 * True when `dest` already holds a copy of `src` from an earlier build: the same size and the same modified
 * time, which copyFileToFolder keeps on every copy (Rule 0766). Reads only the two files' metadata.
 */
export function isSameCopy(src: string, dest: string): boolean {
  try {
    const [from, to] = [fs.statSync(src), fs.statSync(dest)];
    return from.isFile() && to.isFile() && from.size === to.size && Math.trunc(from.mtimeMs) === Math.trunc(to.mtimeMs);
  } catch {
    return false;
  }
}

export function copyFileToFolder(src: string, dest: string): void {
  try {
    if (fs.existsSync(src)) {
      const target = path.join(dest, path.basename(src));
      // Rule 0766: a file copied by an earlier build and unchanged since is left as it is, so a rebuild
      // copies only what changed. The copy keeps the source's modified time, which is how the next build knows.
      if (isSameCopy(src, target)) return;
      fs.mkdirSync(dest, { recursive: true });
      fs.cpSync(src, target, {
        recursive: true,
        force: true,
        preserveTimestamps: true,
      });
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Error copying file from ${src} to folder ${dest}: ${message}\n`);
    throw error;
  }
}

export function readYamlFile(yamlFilePath: string): any {
  let yamlData = null;
  try {
    yamlData = yaml.load(fs.readFileSync(yamlFilePath, "utf8"));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Tutors encountered an error reading ${yamlFilePath}: ${message}. Review this file and try again.`,
      { cause: error },
    );
  }
  return yamlData;
}

/**
 * Compress a whole directory tree, preserving its internal structure.
 *
 * Distinct from compressToZip, which flattens to numbered basenames. A SCORM
 * package requires imsmanifest.xml at the archive root with the content laid
 * out beneath it, so directory entries have to survive. Unlike compressToZip
 * this also awaits finalisation, so callers can rely on the file being complete
 * when the promise resolves.
 */
export function compressFolderToZip(srcFolder: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const output = fs.createWriteStream(outputPath);
    const archive = new ZipArchive({
      zlib: { level: 9 }, // Maximum compression level
    });
    output.on("close", () => resolve());
    output.on("error", reject);
    archive.on("error", reject);
    archive.pipe(output);
    // false => contents are placed at the archive root, not under a folder
    archive.directory(srcFolder, false);
    archive.finalize();
  });
}

/**
 * The entries in a zip file, by name with their uncompressed sizes, read from its central directory; null when
 * it isn't there or isn't a zip Tutors can read. Reads only the end of the file and the directory, never the
 * compressed files.
 */
export function zipEntries(zipPath: string): Map<string, number> | null {
  let fd: number | undefined;
  try {
    fd = fs.openSync(zipPath, "r");
    const size = fs.fstatSync(fd).size;
    // The end of central directory record: signature 0x06054b50, in the last 22 bytes plus any comment.
    const tailLength = Math.min(size, 22 + 0xffff);
    const tail = Buffer.alloc(tailLength);
    fs.readSync(fd, tail, 0, tailLength, size - tailLength);
    for (let end = tailLength - 22; end >= 0; end--) {
      if (tail.readUInt32LE(end) !== 0x06054b50) continue;
      const count = tail.readUInt16LE(end + 10);
      const directoryLength = tail.readUInt32LE(end + 12);
      const directoryAt = tail.readUInt32LE(end + 16);
      if (directoryAt + directoryLength > size) return null;
      const directory = Buffer.alloc(directoryLength);
      fs.readSync(fd, directory, 0, directoryLength, directoryAt);
      const entries = new Map<string, number>();
      let at = 0;
      for (let i = 0; i < count; i++) {
        if (at + 46 > directoryLength || directory.readUInt32LE(at) !== 0x02014b50) return null;
        const nameLength = directory.readUInt16LE(at + 28);
        const extraLength = directory.readUInt16LE(at + 30);
        const commentLength = directory.readUInt16LE(at + 32);
        entries.set(directory.toString("utf8", at + 46, at + 46 + nameLength), directory.readUInt32LE(at + 24));
        at += 46 + nameLength + extraLength + commentLength;
      }
      return entries;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** The names of the entries in a zip file; null when it isn't there or isn't a zip Tutors can read. */
export function zipEntryNames(zipPath: string): string[] | null {
  const entries = zipEntries(zipPath);
  return entries === null ? null : [...entries.keys()];
}

/** The name each file has inside a PDF zip: its place in the list, then its own name ("03-week-3.pdf"). */
export const zipEntryName = (file: string, index: number) => `${index.toString().padStart(2, "0")}-${path.basename(file)}`;

/**
 * True when the zip at `outputPath` already holds exactly these files, under the names compressToZip gives
 * them and at their sizes, and was written after the newest of them changed (Rule 0767). Then building it again
 * would write the same zip.
 */
export function isZipUpToDate(files: string[], outputPath: string): boolean {
  try {
    const entries = zipEntries(outputPath);
    if (entries === null) return false;
    const present = files.flatMap((file, index) => (fs.existsSync(file) ? [{ file, name: zipEntryName(file, index) }] : []));
    if (entries.size !== present.length) return false;
    const written = fs.statSync(outputPath).mtimeMs;
    // Match by name: a zip written before Rule 0833 lists its entries in any order. The size tells two
    // PDFs with the same name apart when their talks swap places (02-slides.pdf, 03-slides.pdf).
    return present.every(({ file, name }) => {
      const stat = fs.statSync(file);
      return entries.get(name) === stat.size && stat.mtimeMs <= written;
    });
  } catch {
    return false;
  }
}

/** The date every entry in a PDF zip carries, so a zip does not change with when its PDFs were copied (Rule 0833). */
const ZIP_ENTRY_DATE = new Date("1980-01-01T00:00:00Z");

export async function compressToZip(files: string[], outputPath: string) {
  // Rule 0767: zipping every PDF again at the highest compression is most of a rebuild; skip it when nothing in it changed.
  if (isZipUpToDate(files, outputPath)) return;
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const output = fs.createWriteStream(outputPath);
  const archive = new ZipArchive({
    zlib: { level: 9 }, // Maximum compression level
  });
  const written = new Promise<void>((done, fail) => {
    output.once("close", () => done());
    output.once("error", fail);
  });
  archive.pipe(output);
  // Rule 0833: the same PDFs give the same zip. Each entry is added when the one before it is written, so the zip
  // lists them in the order given (archive.file adds each file when its stat returns, which varies) and one PDF is
  // open at a time. Every entry carries one date and one mode, not the file's own.
  const add = (source: fs.ReadStream | Buffer, data: { name: string; mode: number; type?: "directory" }) =>
    new Promise<void>((done, fail) => {
      const entered = () => (archive.off("error", errored), done());
      const errored = (error: Error) => (archive.off("entry", entered), fail(error));
      archive.once("entry", entered);
      archive.once("error", errored);
      archive.append(source, { ...data, date: ZIP_ENTRY_DATE });
    });
  for (const [index, file] of files.entries()) {
    if (!fs.existsSync(file)) continue;
    const name = zipEntryName(file, index);
    // A talk with no PDF (a Marp talk) gives its folder, which the zip has always listed as an empty folder.
    if (fs.statSync(file).isDirectory()) await add(Buffer.alloc(0), { name: `${name}/`, type: "directory", mode: 0o755 });
    else await add(fs.createReadStream(file), { name, mode: 0o644 });
  }
  await archive.finalize();
  await written;
}
