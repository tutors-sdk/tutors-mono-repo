// Exercise the built reader behind a proxy that owns its origin headers.
import { spawn } from "node:child_process";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const reader = spawn(process.execPath, ["build/index.js"], {
  cwd: fileURLToPath(new URL("../../../src/apps/reader/", import.meta.url)),
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PROTOCOL_HEADER: "x-forwarded-proto", HOST_HEADER: "x-forwarded-host" },
  stdio: "inherit"
});
const PROXY_ORIGIN = "http://localhost:5173";
const READER_ORIGIN = `http://127.0.0.1:${port}`;
// Where the reader may send the browser: back to itself, or to the GitHub sign-in the tests intercept.
const REDIRECT_ORIGINS = new Set([PROXY_ORIGIN, "http://127.0.0.1:5173", "https://github.com"]);
const allowedRedirect = (location) => {
  try {
    return REDIRECT_ORIGINS.has(new URL(location, PROXY_ORIGIN).origin);
  } catch {
    return false;
  }
};
const proxy = createServer((incoming, outgoing) => {
  // Only the path and query go upstream, always to the reader this script started.
  const { pathname, search } = new URL(incoming.url ?? "/", PROXY_ORIGIN);
  const target = new URL(`${pathname}${search}`, READER_ORIGIN);
  if (target.origin !== READER_ORIGIN) {
    outgoing.writeHead(400).end();
    return;
  }
  const upstream = request({ host: "127.0.0.1", port, path: `${target.pathname}${target.search}`, method: incoming.method,
    headers: { ...incoming.headers, "x-forwarded-proto": "http", "x-forwarded-host": incoming.headers.host }
  }, (response) => {
    // The reader's headers, one by one from the raw list: no object keyed by a header name, and no redirect elsewhere.
    const raw = response.rawHeaders;
    const location = response.headers.location;
    if (location !== undefined && !allowedRedirect(location)) {
      response.resume();
      outgoing.writeHead(502).end();
      return;
    }
    for (let i = 0; i < raw.length; i += 2) outgoing.appendHeader(raw[i], raw[i + 1]);
    outgoing.writeHead(response.statusCode ?? 502);
    response.pipe(outgoing);
  });
  upstream.on("error", () => { outgoing.writeHead(502); outgoing.end(); });
  incoming.pipe(upstream);
});
proxy.listen(5173, "127.0.0.1");
function stop() { proxy.close(); reader.kill("SIGTERM"); }
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
reader.on("exit", (code) => { proxy.close(); process.exitCode = code ?? 1; });
