import { existsSync, readFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { hostname } from "node:os";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkLab } from "../../../src/course/lab-check/src/check.ts";
import { addressIn, cleanEnv, localMachine, toolFolders } from "../../../src/course/lab-check/src/machine.ts";
import { readCourse } from "../../../src/course/lab-check/src/read.ts";
import { folderOf } from "../../support/pretend-machine.ts";

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer();
    server.listen(0, "localhost", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

const node = (code: string) => `node -e '${code}'`;

describe("the environment a lab runs in", () => {
  it("is a new home and the way to the network, with nothing else of the person's", () => {
    const home = join(folderOf(), "home");
    const env = cleanEnv(home, {
      PATH: "/no/such/folder",
      HOME: "/home/me",
      GITHUB_TOKEN: "secret",
      npm_config_registry: "https://r.ie",
      HTTPS_PROXY: "http://p.ie",
      NODE_OPTIONS: "--x",
      no_proxy: undefined
    });
    expect(existsSync(home)).toBe(true);
    expect(env).toMatchObject({ HOME: home, npm_config_cache: join(home, ".npm"), npm_config_registry: "https://r.ie", HTTPS_PROXY: "http://p.ie" });
    expect(Object.keys(env).sort()).toEqual([
      "HOME",
      "HTTPS_PROXY",
      "LANG",
      "NO_COLOR",
      "PATH",
      "npm_config_audit",
      "npm_config_cache",
      "npm_config_fund",
      "npm_config_registry",
      "npm_config_update_notifier"
    ]);
  });

  it("finds Node, npm and git, and leaves out folders of installed programs", () => {
    const root = folderOf({ "one/npm": "", "two/other": "", "x/node_modules/.bin/node": "", "node/bin/node": "" });
    const path = [join(root, "x/node_modules/.bin"), join(root, "two"), join(root, "one"), "", join(root, "one")].join(delimiter);
    expect(toolFolders(path, join(root, "node/bin/node"))).toEqual([join(root, "node/bin"), join(root, "one"), "/usr/local/bin", "/usr/bin", "/bin"]);
    expect(toolFolders("", join(root, "two/tutors"))).toEqual(["/usr/local/bin", "/usr/bin", "/bin"]);
  });

  it("reads where an app says it is, on this computer only", () => {
    expect(addressIn("Docs at https://hapi.dev:443\nServer running on http://0.0.0.0:3000")).toBe("http://localhost:3000");
    expect(addressIn(`http://${hostname().toUpperCase()}:4000/`)).toBe("http://localhost:4000");
    expect(addressIn("on http://[::1]:5000")).toBe("http://localhost:5000");
    expect(addressIn("Example app listening on port 3000!")).toBe("http://localhost:3000");
    expect(addressIn("listening at localhost:8080")).toBe("http://localhost:8080");
    expect(addressIn("see http://example.com:80 and http://localhost, support 24")).toBeNull();
  });
});

describe("running a lab on this computer", () => {
  it("runs a command in its folder and says how it went", async () => {
    const cwd = folderOf({ "a.txt": "" });
    const machine = localMachine(join(cwd, "home"), { env: { PATH: process.env.PATH, SECRET: "x" } });
    expect(await machine.run("ls; echo $SECRET; echo oops >&2", cwd)).toEqual({ ok: true, out: expect.stringMatching(/a\.txt\nhome\n/) });
    expect(await machine.run("echo oops >&2; exit 3", cwd)).toEqual({ ok: false, out: "oops\n" });
    expect((await machine.run("echo $HOME", cwd)).out).toBe(`${join(cwd, "home")}\n`);
    expect((await machine.run("env", cwd)).out).not.toContain("SECRET");
  });

  it("stops a command that takes too long, and everything it started", async () => {
    const cwd = folderOf();
    const machine = localMachine(join(cwd, "home"), { commandLimit: 200 });
    const { ok, out } = await machine.run("(sleep 0.8; touch late) & echo waiting; sleep 30", cwd);
    expect(ok).toBe(false);
    expect(out).toBe("waiting\n\nIt was still running after 0.2 seconds.");
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(existsSync(join(cwd, "late"))).toBe(false);
  });

  it("starts an app, waits for it to answer, and stops it", async () => {
    const cwd = folderOf();
    const port = await freePort();
    const machine = localMachine(join(cwd, "home"));
    expect(await machine.portFree(port)).toBe(true);
    const app = await machine.start(
      node(`setTimeout(() => require("http").createServer((q, r) => { console.log("asked"); r.end("Hi"); }).listen(${port}), 200); console.log("http://localhost:${port}")`),
      cwd
    );
    expect(app.url).toBe(`http://localhost:${port}`);
    expect(app.exitCode()).toBeNull();
    expect(await machine.portFree(port)).toBe(false);
    expect(await (await app.request(new URL("/", app.url!), {})).text()).toBe("Hi");
    await app.settle();
    expect(app.out()).toContain("asked");
    await app.stop();
    expect(app.exitCode()).not.toBeNull();
    expect(await machine.portFree(port)).toBe(true);
  });

  it("says when an app fails to start, or never answers", async () => {
    const cwd = folderOf();
    const machine = localMachine(join(cwd, "home"), { startLimit: 400 });
    const broken = await machine.start(node("nothing.here()"), cwd);
    expect(broken).toMatchObject({ url: null });
    expect(broken.out()).toContain("ReferenceError: nothing is not defined");
    await broken.stop();
    expect(broken.exitCode()).toBe(1);
    expect(await machine.start("echo seeded", cwd)).toMatchObject({ url: null });
    expect((await machine.start("echo seeded", cwd)).exitCode()).toBe(0);
    const silent = await machine.start("echo http://localhost:1; sleep 30", cwd);
    expect(silent.url).toBeNull();
    expect(silent.exitCode()).toBeNull();
    await silent.stop();
    expect(silent.exitCode()).not.toBeNull();
  });

  it("follows a whole lab with real files, a real terminal and a real app", async () => {
    const port = await freePort();
    const server = `import http from "node:http";\nimport { readFileSync } from "node:fs";\n\nconst set = Object.fromEntries(readFileSync(".env", "utf8").split("\\n").map((line) => line.split("=")));\nif (!(set.SITE_NAME ?? process.env.SITE_NAME)) throw new Error("no site name");\nhttp\n  .createServer((request, response) => response.end(request.url === "/" ? '<a href="/about">About</a>' : "About us"))\n  .listen(${port}, () => console.log("Server running on http://localhost:${port}"));`;
    const root = folderOf({
      "book-1/01.md": `# Server\n\n### package.json\n\n~~~json\n{\n  "type": "module",\n  "scripts": { "start": "node server.js" },\n}\n~~~\n\n### .env\n\n~~~\nsite_name=tiny\n~~~\n\n### server.js\n\n~~~javascript\n${server}\n~~~\n\n~~~bash\nnpm start\n~~~\n`
    });
    const work = folderOf();
    const result = await checkLab(readCourse(root)[0], { root, work, machine: localMachine(join(work, "home")), port });
    expect(result.faults.map(({ title, line, solved }) => ({ title, line, solved }))).toEqual([
      { title: "package.json isn't valid", line: 8, solved: false },
      { title: "The settings file and the code use different names", line: 15, solved: true }
    ]);
    expect(result.steps[0].did.at(-1)).toMatchObject({ what: "started the app", pages: 2 });
    expect(readFileSync(join(root, "book-1/01.md"), "utf8")).toContain("site_name=tiny");
  }, 30_000);
});
