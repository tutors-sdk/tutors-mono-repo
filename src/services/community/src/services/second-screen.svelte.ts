import { rune } from "@tutors/runes";

/**
 * Two reader windows in one browser, for a student with two monitors (issue #784). The main window is the one the
 * student works in; the second shows what goes with it and follows. They talk over a BroadcastChannel, so nothing
 * leaves the browser and it works signed out. The pair's id is in the channel's name, so two pairs never hear each other.
 */

/** The lab a main window is on, and what goes beside it. */
export type BesideLab = {
  lab: string;
  step: string;
  /** For the lab as a whole; absent when the student has to choose from `list`. */
  beside?: string;
  /** For this step, when the lecturer paired one. */
  besideStep?: string;
  /** The page that lists what the student can choose from. */
  list: string;
};

type Message =
  | { from: "main"; type: "lab"; lab: BesideLab }
  /** `counting`: whether this window is recording the student's time, which it does while a course page of it is in view. */
  | { from: "main"; type: "state"; counting: boolean }
  | { from: "main"; type: "bye" }
  /** A main window that starts with a stored pair asks whether another tab holds it: duplicating a tab copies its storage. */
  | { from: "main"; type: "claim" }
  | { from: "main"; type: "taken" }
  | { from: "second"; type: "hello" };

/** What the second window remembers across a reload. */
type View = { lab: string; step: string; pinned: boolean; choices: Record<string, string> };

/** The part of a window this needs, so tests can stand in for two of them. */
export interface SecondScreenBrowser {
  name: string;
  path(): string;
  inView(): boolean;
  /** Whether the window that opened this one is gone. A closing window's goodbye does not always get out. */
  openerClosed(): boolean;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  openChannel(name: string): Pick<BroadcastChannel, "postMessage" | "close" | "onmessage">;
  open(route: string, name: string): Pick<Window, "closed" | "focus" | "moveTo" | "resizeTo"> | null;
  /** Asks to place windows on every monitor; null where the browser cannot, or there is only one. */
  screens(): Promise<ScreenChoice> | null;
  onVisibility(listener: () => void): void;
  onHide(listener: () => void): void;
  onShow(listener: () => void): void;
}

type ScreenArea = { availLeft: number; availTop: number; availWidth: number; availHeight: number };
type ScreenChoice = { currentScreen: ScreenArea; screens: readonly ScreenArea[] };

const NAME = "tutors-second-screen:";
const PAIR_KEY = "tutors-second-screen-pair";
const VIEW_KEY = "tutors-second-screen-view:";
/** A window that reloads says goodbye and comes back; this long without it means it has gone. */
export const RELOAD_GRACE_MS = 5000;
const PING_MS = 30_000;
/** How often a second window checks that its main one is still there. */
const CHECK_MS = 5000;
/** A browser runs a hidden page's timers about once a minute, so a main window can be this quiet and still be there. */
const SILENCE_MS = 90_000;

/** Compared as the browser writes them: a folder with a space in its name is "%20" in the address and not in a route. */
const addressOf = (route: string) => new URL(route, "https://reader.invalid");
const pathOf = (route: string) => addressOf(route).pathname;

export function createSecondScreen(browser: SecondScreenBrowser) {
  let role: "none" | "main" | "second" = "none";
  let pair = "";
  let channel: ReturnType<SecondScreenBrowser["openChannel"]> | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  let started = false;
  let navigate: (route: string) => void = () => {};

  // The main window's side.
  let inCourse = false;
  /** Between a goodbye and coming back: a page is hidden after its goodbye, and saying so would take it back. */
  let leaving = false;
  let latest: BesideLab | null = null;
  let child: ReturnType<SecondScreenBrowser["open"]> = null;
  /** Whether this window is a main one, and not a copy of one that is still asking. */
  let established = false;
  /** Where the student can open what the browser would not let us open for them. */
  const blocked = rune("");

  // The second window's side.
  const following = rune(false);
  const pinned = rune(false);
  const lab = rune("");
  let step = "";
  let choices: Record<string, string> = {};
  let offered: BesideLab | null = null;
  let mainCounting = true;
  let lastHeard = 0;
  /** The page this window was sent to; empty once the student goes somewhere else in it. */
  let sentTo = "";
  let grace: ReturnType<typeof setTimeout> | undefined;

  const send = (message: Message) => channel?.postMessage(message);
  const sendState = () => established && !leaving && send({ from: "main", type: "state", counting: inCourse && browser.inView() });

  /** Tells the second window where this one is. A copy of this tab must not, so it waits until it knows it is not one. */
  function announce() {
    sendState();
    if (established && latest) send({ from: "main", type: "lab", lab: latest });
  }

  function connect(as: "main" | "second", id: string) {
    disconnect();
    role = as;
    pair = id;
    channel = browser.openChannel(NAME + id);
    channel.onmessage = (event) => (role === "main" ? atMain(event.data as Message) : atSecond(event.data as Message));
    ping =
      as === "main"
        ? setInterval(sendState, PING_MS)
        : setInterval(() => {
            if (browser.openerClosed() || Date.now() - lastHeard > SILENCE_MS) release();
          }, CHECK_MS);
  }

  function disconnect() {
    channel?.close();
    channel = undefined;
    clearInterval(ping);
    clearTimeout(grace);
    role = "none";
  }

  /** This tab is a copy of the main window, which copied its storage too: it is on its own. */
  function forgetPair() {
    browser.storage.removeItem(PAIR_KEY);
    disconnect();
  }

  function atMain(message: Message) {
    if (message.type === "claim" && established) send({ from: "main", type: "taken" });
    if (message.type === "taken" && !established) forgetPair();
    if (message.type === "hello") announce();
  }

  function atSecond(message: Message) {
    if (message.from !== "main" || message.type === "taken" || message.type === "claim") return;
    lastHeard = Date.now();
    clearTimeout(grace);
    if (message.type === "bye") {
      mainCounting = false;
      grace = setTimeout(release, RELOAD_GRACE_MS);
      return;
    }
    following.value = true;
    if (message.type === "state") mainCounting = message.counting;
    else follow(message.lab);
  }

  /** The main window has gone: this one is an ordinary reader window until it comes back. */
  function release() {
    following.value = false;
    mainCounting = false;
  }

  function saveView() {
    const view: View = { lab: lab.value, step, pinned: pinned.value, choices };
    browser.storage.setItem(VIEW_KEY + pair, JSON.stringify(view));
  }

  function restoreView() {
    try {
      const view = JSON.parse(browser.storage.getItem(VIEW_KEY + pair) ?? "{}") as Partial<View>;
      lab.value = view.lab ?? "";
      step = view.step ?? "";
      pinned.value = view.pinned === true;
      choices = view.choices ?? {};
    } catch {
      // A view that cannot be read is a window with nothing to remember.
    }
  }

  function follow(next: BesideLab) {
    offered = next;
    if (pinned.value) return;
    const target = next.lab !== lab.value ? (next.besideStep ?? next.beside ?? choices[next.lab] ?? next.list) : next.step !== step ? next.besideStep : undefined;
    lab.value = next.lab;
    step = next.step;
    saveView();
    if (target === undefined) return;
    sentTo = pathOf(target);
    if (addressOf(target).href !== addressOf(browser.path()).href) navigate(target);
  }

  function place(opened: NonNullable<typeof child>, screens: Promise<ScreenChoice> | null) {
    screens
      ?.then(({ currentScreen, screens }) => {
        const other = screens.find((screen) => screen !== currentScreen);
        if (!other) return;
        opened.moveTo(other.availLeft, other.availTop);
        opened.resizeTo(other.availWidth, other.availHeight);
      })
      // Refused: the student moves the window themselves, as in a browser that cannot place it.
      .catch(() => {});
  }

  return {
    /** The address the browser blocked the second window from opening, or "". */
    blocked,
    /** Whether this is a second window whose main window is there. */
    following,
    pinned,
    /** The lab this second window last followed to. */
    lab,

    /** Called when the course pages open. `go` moves this window to another page of the reader. */
    start(go: (route: string) => void) {
      navigate = go;
      inCourse = true;
      if (started) {
        sendState();
        return;
      }
      started = true;
      browser.onVisibility(() => sendState());
      browser.onHide(() => {
        if (established) send({ from: "main", type: "bye" });
        leaving = true;
      });
      browser.onShow(() => {
        leaving = false;
        sendState();
      });

      if (browser.name.startsWith(NAME)) {
        connect("second", browser.name.slice(NAME.length));
        restoreView();
        following.value = true;
        lastHeard = Date.now();
        sentTo = pathOf(browser.path());
        grace = setTimeout(release, RELOAD_GRACE_MS);
        send({ from: "second", type: "hello" });
        return;
      }
      const stored = browser.storage.getItem(PAIR_KEY);
      if (!stored) return;
      connect("main", stored);
      send({ from: "main", type: "claim" });
      setTimeout(() => {
        if (role !== "main") return;
        established = true;
        announce();
      }, 500);
    },

    /** Called when the course pages close: a main window on the home page no longer records time, so the second may. */
    leave() {
      inCourse = false;
      sendState();
    },

    /** The lab this window is on, or null on any other page. */
    besideLab(next: BesideLab | null) {
      if (JSON.stringify(next) === JSON.stringify(latest)) return;
      latest = next;
      if (established && next) send({ from: "main", type: "lab", lab: next });
    },

    /** Shows `route` in the second window, opening it if need be. Call it from a click, or the browser blocks it. */
    open(route: string): boolean {
      if (role !== "main") {
        if (role === "second") browser.name = "";
        connect("main", crypto.getRandomValues(new Uint32Array(2)).join("-"));
        browser.storage.setItem(PAIR_KEY, pair);
        established = true;
      }
      const alreadyOpen = child !== null && !child.closed;
      // Asked for before the window opens: opening it uses up the click that lets the browser show its question.
      const screens = alreadyOpen ? null : browser.screens();
      const opened = browser.open(route, NAME + pair);
      blocked.value = opened ? "" : route;
      if (!opened) {
        screens?.catch(() => {});
        return false;
      }
      child = opened;
      opened.focus();
      place(opened, screens);
      return true;
    },

    /** Keeps the second window on its page while the main one moves on; letting go catches up. */
    setPinned(pin: boolean) {
      pinned.value = pin;
      saveView();
      if (!pin && offered) follow(offered);
    },

    /** The student picked `route` for the lab this window follows, so coming back to that lab shows it again. */
    choose(route: string) {
      if (!lab.value) return;
      choices = { ...choices, [lab.value]: route };
      saveView();
    },

    /** The student arrived at a page of this window. */
    arrived(path: string) {
      if (pathOf(path) !== sentTo) sentTo = "";
    },

    /** Whether this window records the student's time: of two in view, only the main one does. */
    countsTime: () => !following.value || !mainCounting,
    /** Whether this page counts as one the student opened, rather than one the window followed to. */
    countsVisit: () => !following.value || sentTo === "",
    /** Whether this window reports where the student is. */
    reportsPresence: () => !following.value
  };
}

export type SecondScreen = ReturnType<typeof createSecondScreen>;

type PlacingWindow = Window & { getScreenDetails?: () => Promise<ScreenChoice> };

const browserWindow: SecondScreenBrowser = {
  get name() {
    return window.name;
  },
  set name(name) {
    window.name = name;
  },
  path: () => location.pathname + location.search + location.hash,
  inView: () => !document.hidden,
  openerClosed: () => (window.opener as Window | null)?.closed === true,
  get storage() {
    return sessionStorage;
  },
  openChannel: (name) => new BroadcastChannel(name),
  open: (route, name) => window.open(route, name, `popup,width=${Math.round(screen.availWidth / 2)},height=${screen.availHeight}`),
  screens() {
    const { getScreenDetails } = window as PlacingWindow;
    return getScreenDetails && (screen as Screen & { isExtended?: boolean }).isExtended ? getScreenDetails.call(window) : null;
  },
  onVisibility: (listener) => document.addEventListener("visibilitychange", listener),
  onHide: (listener) => window.addEventListener("pagehide", listener),
  onShow: (listener) => window.addEventListener("pageshow", listener)
};

export const secondScreen: SecondScreen = createSecondScreen(browserWindow);
