import { afterEach, describe, expect, it, vi } from "vitest";
import { indexedDbStore, type Workspace } from "../../../packages/svelte/utils/code-runtime/src/workspace.ts";

/**
 * The default workspace store, against a small stand-in for IndexedDB: work survives a
 * reload, and a browser without storage still gets a working playground.
 */

type Handlers = { onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void; result?: unknown; error?: unknown };

function request(result: () => unknown, fail = false): Handlers {
  const r: Handlers = {};
  queueMicrotask(() => {
    if (fail) {
      r.error = new Error("quota");
      r.onerror?.();
    } else {
      r.result = result();
      r.onsuccess?.();
    }
  });
  return r;
}

function fakeIndexedDb(options: { failWrites?: boolean } = {}) {
  const stores = new Map<string, Map<string, unknown>>();
  const upgrades: string[] = [];
  const db = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => {
      upgrades.push(name);
      stores.set(name, new Map());
    },
    transaction: (name: string) => ({
      objectStore: () => {
        const store = stores.get(name)!;
        return {
          get: (key: string) => request(() => store.get(key)),
          put: (value: unknown, key: string) => request(() => store.set(key, value), options.failWrites),
          delete: (key: string) => request(() => store.delete(key))
        };
      }
    })
  };
  let opened = false;
  return {
    upgrades,
    stores,
    open: () => {
      const r: Handlers = {};
      queueMicrotask(() => {
        r.result = db;
        if (!opened) r.onupgradeneeded?.();
        opened = true;
        r.onsuccess?.();
      });
      return r;
    }
  };
}

const workspace: Workspace = { courseId: "c", loId: "/playground/c/p", files: [{ path: "main.py", content: "print(2)" }], entry: "main.py", updatedAt: "2026-12-10T00:00:00.000Z" };

afterEach(() => vi.unstubAllGlobals());

describe("the browser's own workspace store", () => {
  it("saves, reloads and forgets a workspace, creating its database once", async () => {
    const fake = fakeIndexedDb();
    vi.stubGlobal("indexedDB", fake);
    const store = indexedDbStore();
    expect(await store.load("c", "/playground/c/p")).toBeNull();
    await store.save(workspace);
    expect(await store.load("c", "/playground/c/p")).toEqual(workspace);
    expect(await store.load("c", "/playground/c/other")).toBeNull();
    await store.remove("c", "/playground/c/p");
    expect(await store.load("c", "/playground/c/p")).toBeNull();
    expect(fake.upgrades).toEqual(["workspaces"]);
  });

  it("keeps the playground working when storage refuses", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb({ failWrites: true }));
    const store = indexedDbStore();
    await expect(store.save(workspace)).resolves.toBeUndefined();
    expect(await store.load("c", "/playground/c/p")).toBeNull();
  });

  it("works without any storage at all, as in a private window", async () => {
    vi.stubGlobal("indexedDB", {
      open: () => {
        const r: Handlers = {};
        queueMicrotask(() => {
          r.error = new Error("blocked");
          r.onerror?.();
        });
        return r;
      }
    });
    const store = indexedDbStore();
    expect(await store.load("c", "/playground/c/p")).toBeNull();
    await expect(store.save(workspace)).resolves.toBeUndefined();
    await expect(store.remove("c", "/playground/c/p")).resolves.toBeUndefined();
  });
});
