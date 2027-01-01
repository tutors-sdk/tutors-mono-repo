import { vi } from "vitest";
import type { TutorsId } from "../../../src/course/model/src/tutors.ts";


export const READER_ORIGIN = "https://reader.test";

type Handler = (event: unknown) => Response | Promise<Response>;
type RouteModule = Record<string, unknown>;

const routeModules = import.meta.glob<RouteModule>("../../../src/apps/reader/src/routes/api/**/+server.ts");

const routes = Object.entries(routeModules).map(([file, load]) => {
  const id = file.replace(/^.*\/apps\/reader\/src\/routes/, "").replace(/\/\+server\.ts$/, "");
  const names: string[] = [];
  // An unclosed "[" is consumed and kept, so the scan never starts again inside it.
  const pattern = id.replace(/\[([^\]]*)\]?/g, (whole, name: string) => {
    if (name === "" || !whole.endsWith("]")) return whole;
    names.push(name);
    return "([^/]+)";
  });
  return { id, load, names, regex: new RegExp(`^${pattern}$`) };
});

let session: TutorsId | null = null;

export function setReaderSession(user: TutorsId | null): void {
  session = user;
}

export type ApiRequest = { method: string; url: string; credentials?: RequestCredentials; origin: string | null; sessionLogin: string | null; status: number };

export const apiRequests: ApiRequest[] = [];

const inFlight = new Set<Promise<unknown>>();

export function readerBusy(): boolean {
  return inFlight.size > 0;
}

export async function readerIdle(): Promise<void> {
  while (inFlight.size > 0) await Promise.allSettled([...inFlight]);
}

const courseHost = new Map<string, unknown>();

/** Course hosts that answer in their own way, such as with a redirect or a very large body. */
const courseAnswers = new Map<string, () => Response>();

/** Every address fetched outside the reader's own API, in order. */
export const outsideRequests: string[] = [];

/** The course's host gives this answer to every fetch of its tutors.json. */
export function answerCourseWith(courseId: string, response: () => Response): void {
  courseAnswers.set(courseId, response);
}

/** Course hosts that fail every request, as an unreachable site does. */
const downHosts = new Set<string>();

export function serveCourseJson(courseId: string, json: unknown): void {
  courseHost.set(courseId, json);
}

/** The course's host stops answering: every fetch of its tutors.json fails as a network error. */
export function takeCourseHostDown(courseId: string): void {
  downHosts.add(courseId);
}

export function resetReaderApi(): void {
  session = null;
  inFlight.clear();
  apiRequests.length = 0;
  courseHost.clear();
  downHosts.clear();
  courseAnswers.clear();
  outsideRequests.length = 0;
}

function httpErrorResponse(thrown: unknown): Response | null {
  const e = thrown as { status?: unknown; body?: { message?: unknown } };
  if (typeof e?.status !== "number" || !e.body) return null;
  return new Response(JSON.stringify({ message: e.body.message }), { status: e.status, headers: { "content-type": "application/json" } });
}

/** The locals the reader's hooks give a request made with `user`'s session cookie, or with none. */
export function readerLocals(user: TutorsId | null = session) {
  return {
    locale: "en",
    actor: user ? { subject: `github:${user.login}`, login: user.login, name: user.name, email: user.email, image: user.image } : null
  };
}

async function callReader(request: Request, withSession: boolean): Promise<Response> {
  const url = new URL(request.url);
  const route = routes.find((r) => r.regex.test(url.pathname));
  if (!route) return new Response("Not Found", { status: 404 });
  const module = await route.load();
  const handler = module[request.method] as Handler | undefined;
  if (typeof handler !== "function") return new Response("Method Not Allowed", { status: 405 });
  const values = route.regex.exec(url.pathname)!.slice(1);
  const params = Object.fromEntries(route.names.map((name, i) => [name, decodeURIComponent(values[i])]));
  const locals = readerLocals(withSession ? session : null);
  try {
    return await handler({ request, url, params, locals, fetch: globalThis.fetch, route: { id: route.id }, setHeaders: () => {} });
  } catch (thrown) {
    const response = httpErrorResponse(thrown);
    if (response) return response;
    throw thrown;
  }
}

function courseJsonResponse(url: URL): Response | null {
  const match = /^([a-z0-9-]+)\.netlify\.app$/i.exec(url.hostname);
  if (!match || url.pathname !== "/tutors.json") return null;
  if (downHosts.has(match[1])) throw new TypeError("fetch failed");
  const own = courseAnswers.get(match[1]);
  if (own) return own();
  const json = courseHost.get(match[1]);
  return json === undefined ? new Response("Not Found", { status: 404 }) : new Response(JSON.stringify(json), { status: 200, headers: { "content-type": "application/json" } });
}

export function installReaderFetch(): void {
  const current = globalThis.fetch as typeof fetch & { fallback?: typeof fetch };
  const previous = current.fallback ?? current;
  const readerFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const sameOrigin = raw.startsWith("/");
    const url = new URL(raw, READER_ORIGIN);
    if (url.origin !== READER_ORIGIN) outsideRequests.push(url.href);
    const course = courseJsonResponse(url);
    if (course) return course;
    if (url.pathname === "/api/live/activity") return previous(input, init);
    if (url.origin !== READER_ORIGIN || !url.pathname.startsWith("/api/")) return previous(input, init);

    const origin = sameOrigin ? null : "https://time.test";
    const headers = new Headers(init?.headers);
    if (origin) headers.set("origin", origin);
    const request = new Request(url, { method: init?.method ?? "GET", headers, body: init?.body });
    const withSession = sameOrigin || init?.credentials === "include";
    const answering = callReader(request, withSession);
    inFlight.add(answering);
    const response = await answering.finally(() => inFlight.delete(answering));
    apiRequests.push({ method: request.method, url: url.pathname, credentials: init?.credentials, origin, sessionLogin: withSession ? (session?.login ?? null) : null, status: response.status });
    return response;
  };
  vi.stubGlobal("fetch", Object.assign(readerFetch, { fallback: previous }));
}

export function readerRequest(method: string, path: string, body?: unknown): Promise<Response> {
  return globalThis.fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}
