// Static server for the generated fixture course (runway tier G).
//
//   node tests/e2e-stack/fixture-course/serve.mjs [root] [port]
//
// The reader fetches `http://<courseid>/tutors.json` from the browser, so every
// response allows any origin, as Netlify does for published courses.
// FIXTURE_FAULT=500 answers 500 for tutors.json: the negative fixture the
// journeys must fail against. FIXTURE_FAULT=hang accepts the request for
// tutors.json and never answers: a course host that has stalled (Rule 0614).
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// This file runs on its own in the stack's course container, so it carries its own copy of
// tools/scripts/lib/confine.mjs: a path is used only when it is `base` or inside it.
function isInside(path, root) {
  const prefix = root.endsWith(sep) ? root : root + sep;
  return path === root || path.startsWith(prefix);
}
function inside(path, base) {
  const full = resolve(base, path);
  if (isInside(full, resolve(base))) return full;
  throw new Error(`${path} is outside ${base}`);
}

// The course folder is one the fixture builders write (tests/e2e-stack/work/), or the stack's mount of it (/srv/).
const COURSE_FOLDERS = [fileURLToPath(new URL("../work", import.meta.url)), resolve("/srv")];
function courseRoot(path) {
  const full = resolve(path);
  for (const folder of COURSE_FOLDERS) if (isInside(full, folder)) return full;
  throw new Error(`${path} is outside ${COURSE_FOLDERS.join(" and ")}`);
}
const root = courseRoot(process.argv[2] ?? process.env.COURSE_ROOT ?? "tests/e2e-stack/work/course");
const port = Number(process.argv[3] ?? process.env.PORT ?? 8080);
const fault = process.env.FIXTURE_FAULT ?? "";

const TYPES = {
  ".json": "application/json",
  ".html": "text/html; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".marp": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".zip": "application/zip"
};

createServer((req, res) => {
  const headers = { "access-control-allow-origin": "*", "cache-control": "no-store" };
  const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);

  if (pathname === "/healthz") return res.writeHead(200, headers).end("ok");
  if (fault === "500" && pathname === "/tutors.json") return res.writeHead(500, headers).end("fixture fault");
  if (fault === "hang" && pathname === "/tutors.json") return;

  let file;
  try {
    // root + sep, so a sibling folder whose name starts with root's (course-old beside course) is outside it too.
    file = inside(`.${pathname}`, root);
  } catch {
    return res.writeHead(403, headers).end();
  }
  try {
    const target = statSync(file).isDirectory() ? inside("index.html", file) : file;
    statSync(target);
    res.writeHead(200, { ...headers, "content-type": TYPES[extname(target)] ?? "application/octet-stream" });
    createReadStream(target).pipe(res);
  } catch {
    res.writeHead(404, headers).end("not found");
  }
}).listen(port, () => process.stdout.write(JSON.stringify({ level: "info", message: "fixture course server listening", port, root, fault }) + "\n"));
