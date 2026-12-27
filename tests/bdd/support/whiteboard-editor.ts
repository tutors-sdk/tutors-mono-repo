import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { vi } from "vitest";

// Execute the iframe's actual script with React hooks and Supabase as the seams; no CDN or network.
export function mountWhiteboardEditor(options: boolean | { roomId?: string; initialScene?: unknown; personal?: boolean } = {}) {
  const { roomId = "shared-board", initialScene, personal = false } = typeof options === "boolean" ? { personal: options } : options;
  const html = readFileSync("src/apps/reader/static/excalidraw-editor.html", "utf8");
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)![1].replace(/(?:(?<![\s\S])|(?<=(?<!\s)[^\S\n\r\u2028\u2029]*[\n\r\u2028\u2029]))\s*import .*;$/gm, "");
  const effects: (() => void | (() => void))[] = [];
  const handlers = new Map<string, (message?: { payload: unknown }) => void>();
  const stateSetters: ReturnType<typeof vi.fn>[] = [];
  let subscription: (status: string) => void;
  const channel = {
    on: vi.fn(),
    subscribe: vi.fn((callback: (status: string) => void) => {
      subscription = callback;
      return channel;
    }),
    send: vi.fn<(message: { type: string; event: string; payload: Record<string, unknown> }) => Promise<string>>().mockResolvedValue("ok"),
    track: vi.fn(() => Promise.resolve("ok")),
    presenceState: vi.fn<() => Record<string, { userId: string }[]>>().mockReturnValue({}),
    unsubscribe: vi.fn(() => Promise.resolve("ok"))
  };
  channel.on.mockImplementation((type: string, filter: { event: string }, handler: (message?: { payload: unknown }) => void) => {
    handlers.set(`${type}:${filter.event}`, handler);
    return channel;
  });
  const supabase = {
    channel: vi.fn<(name: string, options: { config: { presence: { key: string } } }) => typeof channel>().mockReturnValue(channel),
    removeChannel: vi.fn(() => Promise.resolve("ok"))
  };
  const postMessage = vi.fn();
  let clientOptions: { realtime?: { reconnectAfterMs?: (tries: number) => number } } | undefined;
  // The repo's own editor script, from the file the reader ships, in a context holding only the seams below.
  const Editor = runInNewContext(`${script}\nExcalidrawEditor;`, { // NOSONAR typescript:S1523 runs the checked-in editor script, never outside input
    createElement: (_component: unknown, props: unknown) => props,
    Excalidraw: {},
    useRef: (current: unknown) => ({ current }),
    useState: (initial: unknown) => {
      const set = vi.fn();
      stateSetters.push(set);
      return [initial, set];
    },
    useCallback: (callback: unknown) => callback,
    useEffect: (effect: () => void | (() => void)) => effects.push(effect),
    createClient: (_url: string, _key: string, options: typeof clientOptions) => {
      clientOptions = options;
      return supabase;
    },
    // The editor's own Math, so a test can fix the jitter draw.
    Math,
    window: { addEventListener: vi.fn(), removeEventListener: vi.fn(), parent: { postMessage } },
    document: { getElementById: () => ({ classList: { add: vi.fn(), toggle: vi.fn() } }) },
    location: { origin: "https://reader.invalid" },
    crypto: { randomUUID: () => "session-alice" },
    setTimeout,
    clearTimeout,
    // The test's clock, so fake timers move the editor's Date.now() too.
    Date
  });
  const editor = Editor({ // NOSONAR typescript:S1523 the editor component the checked-in script defines
    config: {
      supabaseUrl: personal ? undefined : "https://supabase.invalid",
      supabaseAnonKey: personal ? undefined : "anon-key",
      roomId,
      user: { id: "alice", name: "Alice", avatar: "alice.png" },
      initialScene
    }
  });
  const cleanups = effects.map((effect) => effect());
  postMessage.mockClear();
  return {
    editor,
    channel,
    supabase,
    postMessage,
    status: (status: string) => subscription(status),
    /** A peer's broadcast of `event` arriving on the room's channel. */
    receive: (event: string, payload: unknown) => handlers.get(`broadcast:${event}`)!({ payload }),
    /** Every React state setter the editor took, in the order it took them. */
    stateSetters,
    clientOptions: () => clientOptions,
    participants: (count: number, sameUser = false) => {
      const ownKey = supabase.channel.mock.lastCall![1].config.presence.key || "session-alice";
      const state = Object.fromEntries(
        Array.from({ length: count }, (_, index) => [index === 0 ? ownKey : `session-peer-${index}`, [{ userId: index === 0 || sameUser ? "alice" : `peer-${index}` }]])
      );
      channel.presenceState.mockReturnValue(state);
      handlers.get("presence:sync")!();
    },
    unmount: () => {
      for (const cleanup of cleanups.splice(0).reverse()) cleanup?.();
    }
  };
}
