import type { RunningApp } from "./machine.ts";
import { readPage, type Field, type Page } from "./page.ts";

export interface Visit {
  method: string;
  url: string;
  status: number;
}
export interface PageProblem extends Visit {
  text: string;
  /** What the app printed while it answered. */
  out: string;
}
export interface Walk {
  visits: Visit[];
  problems: PageProblem[];
}

interface Stop {
  method: string;
  url: string;
  from: string;
  rank: number;
  body?: string;
  link?: boolean;
}

const PERSON: Record<string, string> = {
  firstname: "Homer",
  lastname: "Simpson",
  email: "homer@simpson.com",
  password: "secret",
  duration: "120",
  year: "1987",
  url: "https://example.com"
};

const LEAVES = /log-?out|sign-?out/i;
const REMOVES = /delete|remove/i;
const ELSEWHERE = /^(?:[a-z][a-z+.-]*:|#|\/\/)/i;
const LONG_ID = /[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{24}/g;

function answer({ name, type, value }: Field): string {
  if (type === "hidden" && value) return value;
  const wanted = name.toLowerCase();
  const known = Object.keys(PERSON).find((key) => wanted.includes(key) || type === key);
  if (known) return PERSON[known];
  if (type === "number") return "3";
  return wanted.includes("name") ? "Homer Simpson" : `Test ${wanted}`;
}

/** Signing up comes before logging in, whichever the page shows first; deleting and logging out come last. */
function rankOfForm(action: string): number {
  if (/regist|signup/i.test(action)) return 1;
  return /auth|login/i.test(action) ? 2 : 3;
}
function rankOfLink(href: string): number {
  if (LEAVES.test(href)) return 9;
  // The deeper the address, the less goes with it.
  if (REMOVES.test(href)) return 8 - href.split("/").length / 100;
  return /signup|regist/i.test(href) ? 0 : 1;
}

function stopsOn({ links, forms }: Page, path: string): Stop[] {
  const stops: Stop[] = [];
  for (const { action, method, fields } of forms) {
    if (ELSEWHERE.test(action) || fields.some((field) => field.type === "file")) continue;
    const body = new URLSearchParams(fields.filter((field) => field.name).map((field) => [field.name, answer(field)])).toString();
    stops.push({ method, url: action || path, from: path, rank: rankOfForm(action), ...(method === "POST" ? { body } : {}) });
  }
  for (const href of links) if (!ELSEWHERE.test(href)) stops.push({ method: "GET", url: href, from: path, rank: rankOfLink(href), link: true });
  return stops;
}

const reason = (error: unknown) => {
  const cause = error instanceof Error ? (error.cause as { code?: string } | undefined) : undefined;
  return cause?.code ?? (error instanceof Error ? error.name : "unknown");
};

/** Goes through a running app as a curious student would: every link and form it can reach, noting each error. */
export async function walkThrough(app: RunningApp, limit = 60): Promise<Walk> {
  const base = app.url ?? "http://localhost";
  const jar = new Map<string, string>();
  const seen = new Set(["GET /"]);
  const queue: Stop[] = [{ method: "GET", url: "/", from: "/", rank: 0 }];
  const visits: Visit[] = [];
  const problems: PageProblem[] = [];

  const remember = (response: Response) => {
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split(";");
      const [name, ...value] = pair.split("=");
      if (attributes.some((attribute) => /max-age=0/i.test(attribute))) jar.delete(name);
      else jar.set(name, value.join("="));
    }
  };

  const visit = async (stop: Stop): Promise<{ path: string; text: string; status: number } | null> => {
    const printed = app.out().length;
    const wrong = async (problem: Omit<PageProblem, "out">) => {
      await app.settle();
      problems.push({ ...problem, out: app.out().slice(printed) });
    };
    let { method, body } = stop;
    let path = stop.url;
    for (let hop = 0; hop < 6; hop++) {
      const at = new URL(path, new URL(stop.from, base));
      const headers: Record<string, string> = { cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; ") };
      if (body !== undefined) headers["content-type"] = "application/x-www-form-urlencoded";
      let response: Response;
      try {
        response = await app.request(at, { method, body, headers, redirect: "manual", signal: AbortSignal.timeout(8_000) });
      } catch (error) {
        await wrong({ method, url: path, status: 0, text: `no answer (${reason(error)})` });
        return null;
      }
      remember(response);
      visits.push({ method, url: path, status: response.status });
      const next = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && next) {
        const to = new URL(next, at);
        if (to.host !== at.host) return null;
        path = to.pathname + to.search;
        method = "GET";
        body = undefined;
        continue;
      }
      const text = await response.text();
      if (response.status >= 500 || response.status === 404) await wrong({ method, url: path, status: response.status, text });
      return { path, text, status: response.status };
    }
    await wrong({ method, url: stop.url, status: 310, text: "sent round in circles" });
    return null;
  };

  while (queue.length && visits.length < limit) {
    const stop = queue.sort((a, b) => a.rank - b.rank).shift()!;
    if (stop.link && REMOVES.test(stop.url)) {
      // Deleting one thing can take others with it, so only what is still on the page is clicked.
      const again = await visit({ method: "GET", url: stop.from, from: stop.from, rank: 0 });
      if (!again || !readPage(again.text).links.includes(stop.url)) continue;
    }
    const page = await visit(stop);
    if (!page || page.status >= 400) continue;
    for (const found of stopsOn(readPage(page.text), page.path)) {
      const key = `${found.method} ${found.url.replace(LONG_ID, ":id")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push(found);
    }
  }
  return { visits, problems };
}
