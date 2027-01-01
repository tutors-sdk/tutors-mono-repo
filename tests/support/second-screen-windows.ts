import { vi } from "vitest";
import { createSecondScreen, type SecondScreen, type SecondScreenBrowser } from "../../src/services/community/src/services/second-screen.svelte.ts";

/**
 * Two windows of one browser, for the second screen (issue #784): what the browser does between them, with a
 * second-screen service of the reader's in each. A window goes where its service sends it, as the reader's router would.
 */

type Port = { name: string; onmessage: ((event: MessageEvent) => void) | null; closed: boolean };
type ScreenArea = { availLeft: number; availTop: number; availWidth: number; availHeight: number };

export const LAPTOP: ScreenArea = { availLeft: 0, availTop: 0, availWidth: 1280, availHeight: 800 };
export const MONITOR: ScreenArea = { availLeft: 1280, availTop: 0, availWidth: 1920, availHeight: 1080 };

export class StudentBrowser {
  popupsBlocked = false;
  /** The monitors the student lets the reader see; null in a browser that cannot place windows. */
  screens: ScreenArea[] | null = null;
  placementRefused = false;
  readonly windows: ReaderWindow[] = [];
  private readonly ports = new Set<Port>();

  /** A window as the student opens one, with the course pages open in it. */
  openWindow(path: string, name = "", storage = new Map<string, string>()): ReaderWindow {
    const opened = new ReaderWindow(this, path, name, storage);
    this.windows.push(opened);
    opened.load();
    return opened;
  }

  named(name: string): ReaderWindow | undefined {
    return this.windows.find((candidate) => candidate.name === name && !candidate.closed);
  }

  openChannel(name: string) {
    const port: Port = { name, onmessage: null, closed: false };
    this.ports.add(port);
    return Object.assign(port, {
      postMessage: (data: unknown) => {
        if (port.closed) return;
        const copy: unknown = structuredClone(data);
        for (const other of this.ports) if (other !== port && other.name === name && !other.closed) other.onmessage?.({ data: copy } as MessageEvent);
      },
      close: () => {
        port.closed = true;
        this.ports.delete(port);
      }
    });
  }
}

export class ReaderWindow {
  hidden = false;
  closed = false;
  focused = false;
  bounds: ScreenArea | undefined;
  opener: ReaderWindow | undefined;
  visited: string[] = [];
  screen!: SecondScreen;
  private ports: { close(): void }[] = [];
  private listeners: Record<"visibility" | "hide" | "show", (() => void)[]> = { visibility: [], hide: [], show: [] };

  constructor(
    private readonly student: StudentBrowser,
    public path: string,
    public name: string,
    readonly storage: Map<string, string>
  ) {}

  /** What loading a page of the reader does: the service starts again, with only the window's name and storage kept. */
  load() {
    this.listeners = { visibility: [], hide: [], show: [] };
    this.screen = createSecondScreen(this.asBrowser());
    this.screen.start((route) => this.goTo(route));
    this.screen.arrived(this.path.split(/[?#]/)[0]);
  }

  goTo(route: string) {
    this.path = route;
    this.visited.push(route);
    this.screen.arrived(route.split(/[?#]/)[0]);
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.listeners.visibility.forEach((listener) => listener());
  }

  close() {
    this.leave();
    this.unplug();
    this.closed = true;
  }

  /** Gone without a goodbye. */
  crash() {
    this.unplug();
    this.closed = true;
  }

  reload() {
    this.leave();
    this.unplug();
    this.load();
  }

  private unplug() {
    this.ports.forEach((port) => port.close());
    this.ports = [];
  }

  /** Leaving a page: the browser says so, and then that the page is hidden. */
  leave() {
    this.listeners.hide.forEach((listener) => listener());
    this.setHidden(true);
    this.hidden = false;
  }

  /** The browser's back button bringing a page back as it was. */
  comeBack() {
    this.listeners.show.forEach((listener) => listener());
  }

  focus() {
    this.focused = true;
  }

  moveTo(availLeft: number, availTop: number) {
    this.bounds = { ...(this.bounds ?? LAPTOP), availLeft, availTop };
  }

  resizeTo(availWidth: number, availHeight: number) {
    this.bounds = { ...(this.bounds ?? LAPTOP), availWidth, availHeight };
  }

  private asBrowser(): SecondScreenBrowser {
    const { student, storage, listeners } = this;
    // oxlint-disable-next-line typescript/no-this-alias
    const self = this;
    return {
      get name() {
        return self.name;
      },
      set name(name) {
        self.name = name;
      },
      path: () => self.path,
      inView: () => !self.hidden,
      openerClosed: () => self.opener?.closed === true,
      storage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => void storage.set(key, value), removeItem: (key) => void storage.delete(key) },
      openChannel(name) {
        const port = student.openChannel(name);
        self.ports.push(port);
        return port;
      },
      open(route, name) {
        if (student.popupsBlocked) return null;
        const already = student.named(name);
        if (!already) {
          const opened = student.openWindow(route, name, new Map(storage));
          opened.opener = self;
          return opened as unknown as Window;
        }
        already.path = route;
        already.reload();
        return already as unknown as Window;
      },
      screens() {
        if (!student.screens) return null;
        return student.placementRefused ? Promise.reject(new Error("denied")) : Promise.resolve({ currentScreen: student.screens[0], screens: student.screens });
      },
      onVisibility: (listener) => void listeners.visibility.push(listener),
      onHide: (listener) => void listeners.hide.push(listener),
      onShow: (listener) => void listeners.show.push(listener)
    };
  }
}

/** Lets promises settle and then moves time on, for the pings and the wait after a goodbye. */
export async function pass(seconds: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(seconds * 1000);
}
