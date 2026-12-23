// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startLaterSession, startWithNoStoredPreferences } from "../../bdd/support/theme.ts";

vi.mock("../../../src/platform/runes/src/index.svelte.ts", () => import("../../bdd/support/runes-stub.ts"));
const { themeService } = await import("../../../src/ui/themes/src/services/themes.svelte.ts");
const { default: log } = await import("../../../src/platform/logger/src/index.ts");
const { FluentIconLib } = await import("../../../src/ui/themes/src/icons/fluent-icons.ts");
const { EasterIcons } = await import("../../../src/ui/themes/src/icons/easter-icons.ts");
const { loTypeColour } = await import("../../../src/ui/themes/src/styles/lo-colours.ts");

/** What the student sees: the theme and scheme on the document. */
const shown = () => {
  const root = document.documentElement;
  return { theme: root.getAttribute("data-theme"), dark: root.classList.contains("dark"), scheme: root.style.colorScheme };
};

beforeEach(() => startWithNoStoredPreferences(themeService));

describe("the stored theme", () => {
  it.each(["retired-theme", ""])("a student whose browser holds a theme Tutors does not offer (%j) gets Tutors, stored in its place", (stored) => {
    localStorage.theme = stored;
    startLaterSession(themeService);
    expect(shown().theme).toBe("tutors");
    expect(themeService.currentTheme.value).toBe("tutors");
    expect(localStorage.theme).toBe("tutors");
  });
});

describe("light and dark", () => {
  it("each press of the switch turns the page over, and back", () => {
    expect(shown()).toMatchObject({ dark: false, scheme: "light" });
    themeService.toggleDisplayMode();
    expect(shown()).toMatchObject({ dark: true, scheme: "dark" });
    themeService.toggleDisplayMode();
    expect(shown()).toMatchObject({ dark: false, scheme: "light" });
    expect(localStorage.modeCurrent).toBe("light");
  });
});

describe("reading preferences", () => {
  it("text fills the panel only for a student who asked for it, and still does next time", () => {
    const fills = () => document.documentElement.hasAttribute("data-full-width-reading");
    expect(themeService.fullWidthReading.value).toBe(false);
    expect(fills()).toBe(false);
    themeService.setFullWidthReading(true);
    expect(fills()).toBe(true);
    startLaterSession(themeService);
    expect(themeService.fullWidthReading.value).toBe(true);
    themeService.setFullWidthReading(false);
    expect(fills()).toBe(false);
    startLaterSession(themeService);
    expect(themeService.fullWidthReading.value).toBe(false);
  });

  it.each(["portrait", "landscape", "circular"])("%s cards are still %s next time", (style) => {
    themeService.setCardStyle(style);
    startLaterSession(themeService);
    expect(themeService.cardStyle.value).toBe(style);
  });
});

describe("icons and their colours", () => {
  it("follow the theme on the page, and go back with it", () => {
    expect(themeService.getTypeColour("course")).toBe(FluentIconLib.course.color);
    themeService.setTheme("easter");
    expect(themeService.getIcon("lab")).toEqual(EasterIcons.lab);
    expect(themeService.getTypeColour("lab")).toBe(EasterIcons.lab.color);
    themeService.setTheme("tutors");
    expect(themeService.getIcon("lab")).toEqual(FluentIconLib.lab);
  });

  it("a type no library knows is drawn as Tutors in the primary colour, and the log names it", () => {
    const warn = vi.spyOn(log, "warn").mockImplementation(() => undefined);
    expect(themeService.getIcon("hologram")).toEqual(FluentIconLib.tutors);
    expect(warn).toHaveBeenCalledWith(expect.any(String), "hologram");
    expect(themeService.getTypeColour("hologram")).toBe("primary");
    warn.mockRestore();
  });

  it("an icon a course brings for its companions shows in every theme", () => {
    const icon = { type: "logos:slack", color: "tertiary" };
    themeService.addIcon("team-chat", icon);
    for (const { name } of themeService.themes) {
      themeService.setTheme(name);
      expect(themeService.getIcon("team-chat"), name).toEqual(icon);
      expect(themeService.getTypeColour("team-chat"), name).toBe("tertiary");
    }
    delete FluentIconLib["team-chat"];
  });
});

describe("the colour a card is drawn in", () => {
  it("tells the kinds of resource apart, with a fill that darkens in dark mode", () => {
    expect(loTypeColour("lab")).toEqual({ border: "#d00034", background: "light-dark(#fcd6d8, color-mix(in srgb, #fcd6d8 35%, black))" });
    expect(new Set(["course", "topic", "talk", "lab", "video", "web", "notebook", "quiz"].map((type) => loTypeColour(type).border)).size).toBe(8);
  });

  it.each([undefined, "hologram"])("draws a card with no colour of its own (%s) as a course", (type) => {
    expect(loTypeColour(type)).toEqual(loTypeColour("course"));
  });
});
