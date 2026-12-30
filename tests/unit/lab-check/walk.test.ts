import { describe, expect, it } from "vitest";
import { readPage } from "../../../src/course/lab-check/src/page.ts";
import { walkThrough } from "../../../src/course/lab-check/src/walk.ts";
import { pretendMachine, type Asked, type Reply } from "../../support/pretend-machine.ts";

describe("reading a page", () => {
  it("finds its links and forms", () => {
    expect(
      readPage(`<a class='x' href="/a?b=1&amp;c=2">A</a> <A HREF=/b>B</A> <a name="c">C</a> <a href=" ">D</a>
        <!-- <a href="/hidden">no</a> --><script>const a = '<a href="/script">no</a>';</script>
        <form action="/login" method="post"><input name="email" type=email required><input type="submit" value="Go"><textarea name="note"></textarea></form>
        <input name="outside"><form><select name='kind'></select></form>`)
    ).toEqual({
      links: ["/a?b=1&c=2", "/b"],
      forms: [
        {
          action: "/login",
          method: "POST",
          fields: [
            { name: "email", type: "email", value: "" },
            { name: "", type: "submit", value: "Go" },
            { name: "note", type: "text", value: "" }
          ]
        },
        { action: "", method: "GET", fields: [{ name: "kind", type: "text", value: "" }] }
      ]
    });
  });
});

describe("reading a page that is not tidy", () => {
  it("takes no link from a comment or a script, however it ends", () => {
    const links = (html: string) => readPage(html).links;
    expect(links('<!-- <a href="/1">x</a> --!><a href="/2">x</a>')).toEqual(["/2"]);
    expect(links('<!-- <a href="/1">x</a>')).toEqual([]);
    expect(links('<SCRIPT>"<a href=/1>"</script foo><a href="/2">x</a>')).toEqual(["/2"]);
    expect(links('<style>a{}<a href="/1">')).toEqual([]);
    expect(links('<scr<!-- x -->ipt><a href="/2">x</a>')).toEqual(["/2"]);
  });
});

describe("going through an app", () => {
  async function walk(pages: Record<string, Reply | string | ((asked: Asked) => Reply | string)>, limit?: number) {
    const asked: Asked[] = [];
    const answer = (request: Asked) => {
      asked.push(request);
      const reply = pages[`${request.method} ${request.path}`] ?? { status: 404, body: "" };
      return typeof reply === "function" ? reply(request) : reply;
    };
    const app = await pretendMachine({ app: () => answer }).start("npm start", "/tmp");
    const { visits, problems } = await walkThrough(app, limit);
    return { asked, visits, problems, order: asked.map(({ method, path }) => `${method} ${path}`) };
  }

  it("visits each link on this site once, and none elsewhere", async () => {
    const { order, problems, visits } = await walk({
      "GET /":
        '<a href="/a">A</a><a href="/a">A</a><a href="https://x.ie">X</a><a href="//y.ie">Y</a><a href="#top">T</a><a href="mailto:a@b.ie">M</a><a href="javascript:go()">J</a>',
      "GET /a": '<a href="/">Home</a><a href="b">B</a>',
      "GET /b": "B"
    });
    expect(order).toEqual(["GET /", "GET /a", "GET /b"]);
    expect(visits.at(-1)).toEqual({ method: "GET", url: "/b", status: 200 });
    expect(problems).toEqual([]);
  });

  it("follows a link from the page it is on, and tells pages of the same name apart", async () => {
    const { order, problems } = await walk({
      "GET /": '<a href="/a/">A</a><a href="/b/">B</a><a href="http://">broken</a>',
      "GET /a/": '<a href="next/">Next</a><a href="details">A</a>',
      "GET /a/next/": '<a href="details">Next</a>',
      "GET /b/": '<a href="details">B</a>',
      "GET /a/details": "A",
      "GET /a/next/details": "A next",
      "GET /b/details": { status: 500 }
    });
    expect(new Set(order)).toEqual(new Set(["GET /", "GET /a/", "GET /b/", "GET /a/next/", "GET /a/details", "GET /a/next/details", "GET /b/details"]));
    expect(problems.map((problem) => problem.url)).toEqual(["/b/details"]);
  });

  it("sends a search form's fields in the address, even back to the same page", async () => {
    const { order } = await walk({
      "GET /": '<form action="/search?old=1"><input name="q"><input name="year"></form><form><input name="page" type="number"></form>',
      "GET /search?q=Test+q&year=1987": "Found",
      "GET /?page=3": "Page 3"
    });
    expect(order).toEqual(["GET /", "GET /search?q=Test+q&year=1987", "GET /?page=3"]);
  });

  it("signs up before logging in, fills in each form as a person would, and keeps the cookie", async () => {
    const { asked, order } = await walk({
      "GET /": `<a href="/logout">Out</a><form action="/authenticate" method="POST"><input name="email"><input name="password"></form>
        <form action="/register" method="POST"><input name="firstName"><input name="lastName"><input name="username"><input name="age" type="number"><input name="site" type="url"><input name="token" type="hidden" value="t1"><input name="hobby"></form>
        <form action="/upload" method="POST"><input type="file" name="f"></form><form action="https://x.ie" method="POST"></form><form action="/search"><input name="q"></form>`,
      "POST /register": {
        status: 302,
        headers: [
          ["location", "/login"],
          ["set-cookie", "old=1; Path=/"]
        ]
      },
      "GET /login": "Log in",
      "POST /authenticate": {
        status: 302,
        headers: [
          ["location", "/"],
          ["set-cookie", "id=a=b; Path=/"],
          ["set-cookie", "old=; Max-Age=0"]
        ]
      },
      "GET /search?q=Test+q": "Found",
      "GET /logout": "Bye"
    });
    expect(order).toEqual(["GET /", "POST /register", "GET /login", "POST /authenticate", "GET /", "GET /search?q=Test+q", "GET /logout"]);
    expect(Object.fromEntries(new URLSearchParams(asked[1].body))).toEqual({
      firstName: "Homer",
      lastName: "Simpson",
      username: "Homer Simpson",
      age: "3",
      site: "https://example.com",
      token: "t1",
      hobby: "Test hobby"
    });
    expect(asked[3]).toMatchObject({ body: "email=homer%40simpson.com&password=secret", cookie: "old=1" });
    expect(asked[4]).toMatchObject({ body: "", cookie: "id=a=b" });
  });

  it("deletes last, the smallest thing first, and only what is still there", async () => {
    let lists = '<a href="/list/1/deletetrack/2">x</a>';
    const { order } = await walk({
      "GET /": () => `<a href="/deletelist/1">x</a>${lists}<a href="/about">About</a>`,
      "GET /about": "About",
      "GET /list/1/deletetrack/2": () => {
        lists = "";
        return "Gone";
      },
      "GET /deletelist/1": "Gone"
    });
    expect(order).toEqual(["GET /", "GET /about", "GET /", "GET /list/1/deletetrack/2", "GET /", "GET /deletelist/1"]);
    const gone = await walk({ "GET /": ({ cookie }) => (cookie ? "" : { body: '<a href="/remove/1">x</a>', headers: [["set-cookie", "seen=1"]] }) });
    expect(gone.order).toEqual(["GET /", "GET /"]);
  });

  it("follows one record of each kind, whatever its id", async () => {
    const id = (n: number) => `${n}`.repeat(8) + "-1111-2222-3333-444444444444";
    const { order } = await walk({ "GET /": `<a href="/list/${id(1)}">1</a><a href="/list/${id(2)}">2</a>`, [`GET /list/${id(1)}`]: "One" });
    expect(order).toEqual(["GET /", `GET /list/${id(1)}`]);
  });

  it("notes each error with what the app printed for it", async () => {
    const { problems } = await walk({
      "GET /": '<a href="/lost">1</a><a href="/broken">2</a><a href="/loop">3</a><a href="/away">4</a><a href="/dies">5</a>',
      "GET /broken": { status: 500, body: "Oops", prints: "TypeError: x is not a function" },
      "GET /loop": { status: 302, headers: [["location", "/loop"]] },
      "GET /away": { status: 302, headers: [["location", "https://x.ie/"]] },
      "GET /dies": { dies: true, prints: "Out of memory" }
    });
    expect(problems).toEqual([
      { method: "GET", url: "/lost", status: 404, text: "", out: "" },
      { method: "GET", url: "/broken", status: 500, text: "Oops", out: "\nTypeError: x is not a function" },
      { method: "GET", url: "/loop", status: 310, text: "sent round in circles", out: "" },
      { method: "GET", url: "/dies", status: 0, text: "no answer (ECONNRESET)", out: "\nOut of memory" }
    ]);
  });

  it("stops after a number of pages", async () => {
    const pages = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`GET /${i || ""}`, `<a href="/${i + 1}">next</a>`]));
    expect((await walk(pages, 4)).order).toHaveLength(4);
  });
});
