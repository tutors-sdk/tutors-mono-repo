// @vitest-environment happy-dom
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";
import { SUPPORTED_LOCALES, initLocaleFromCookie, locale, setLocale, t, type MessageKey, type SupportedLocale } from "../../../../src/platform/i18n/src/index.ts";
import de from "../../../../src/platform/i18n/src/messages/de.ts";
import en from "../../../../src/platform/i18n/src/messages/en.ts";
import es from "../../../../src/platform/i18n/src/messages/es.ts";
import fr from "../../../../src/platform/i18n/src/messages/fr.ts";
import ga from "../../../../src/platform/i18n/src/messages/ga.ts";
import hi from "../../../../src/platform/i18n/src/messages/hi.ts";
import it from "../../../../src/platform/i18n/src/messages/it.ts";

// `rune()` needs the Svelte compiler; see the stub for why a plain box is a faithful stand-in.
vi.mock("../../../../src/platform/runes/src/index.svelte.ts", () => import("../../support/runes-stub.ts"));

const feature = await loadFeature("tests/bdd/features/developer/i18n-localisation.feature");

describeFeature(feature, ({ BeforeEachScenario, AfterEachScenario, Rule }) => {
  let cookieHeader: string | undefined;
  let cookieWrites: string[];
  let removed: Record<string, string>;

  const translatesTo = (_ctx: unknown, key: string, expected: string) => {
    expect(t(key as MessageKey)).toBe(expected);
  };
  // What the reader does per request: hooks.server.ts resolves the locale and +layout.svelte stores it.
  const initialise = () => {
    locale.value = initLocaleFromCookie(cookieHeader);
  };
  const localeIs = (_ctx: unknown, expected: string) => {
    expect(locale.value).toBe(expected);
  };

  BeforeEachScenario(() => {
    locale.value = "en";
    cookieHeader = undefined;
    cookieWrites = [];
    removed = {};
    document.documentElement.lang = "";
    vi.spyOn(document, "cookie", "set").mockImplementation((value: string) => {
      cookieWrites.push(value);
    });
  });

  AfterEachScenario(() => {
    Object.assign(de, removed);
    vi.restoreAllMocks();
  });

  Rule("When a request carries no locale cookie, tutors shall show the interface in English.", ({ RuleScenario }) => {
    RuleScenario("Default language is English", ({ Given, When, Then, And }) => {
      Given("a request arrives with no cookie header", () => {
        cookieHeader = undefined;
      });
      When("the locale is initialised from the cookie header", initialise);
      Then("the locale shall be {string}", localeIs);
      And("the key {string} shall translate to {string}", translatesTo);
    });
  });

  Rule("When a user selects a language, tutors shall show the interface in that language and keep the choice in a cookie for a year.", ({ RuleScenario }) => {
    RuleScenario("Switch language", ({ When, Then, And }) => {
      When("a user selects the locale {string}", (_ctx, chosen: string) => {
        setLocale(chosen as SupportedLocale);
      });
      Then("the key {string} shall translate to {string}", translatesTo);
      And("the document language shall be {string}", (_ctx, expected: string) => {
        expect(document.documentElement.lang).toBe(expected);
      });
      And("the locale shall be persisted in the cookie {string}", (_ctx, expected: string) => {
        expect(cookieWrites).toEqual([expected]);
      });
    });
  });

  Rule("If the selected language has no translation for a message, then tutors shall show the English text for that message.", ({ RuleScenario }) => {
    RuleScenario("Fallback to English for missing translations", ({ Given, And, Then }) => {
      Given("the current locale is {string}", (_ctx, current: string) => {
        locale.value = current as SupportedLocale;
      });
      And("the {string} messages have no translation for {string}", (_ctx, _locale: string, key: string) => {
        // `de` is the very object the i18n module translates from, so removing the key is a real gap.
        removed[key] = de[key];
        delete de[key];
      });
      Then("the key {string} shall translate to {string}", translatesTo);
      And("the key {string} shall translate to {string}", translatesTo);
    });
  });

  Rule("Tutors shall offer the interface in English, French, German, Italian, Spanish, Irish and Hindi.", ({ RuleScenario }) => {
    RuleScenario("Support seven locales", ({ Given, Then, And }) => {
      Given("the i18n module is loaded", () => {
        expect(t).toBeTypeOf("function");
      });
      Then("the supported locales shall be {string}", (_ctx, expected: string) => {
        expect([...SUPPORTED_LOCALES]).toEqual(expected.split(", "));
      });
      And("every supported locale shall translate {string} into its own distinct text", (_ctx, key: string) => {
        const texts = SUPPORTED_LOCALES.map((supported) => {
          locale.value = supported;
          return t(key as MessageKey);
        });
        for (const text of texts) expect(text).not.toBe(key);
        expect(new Set(texts).size).toBe(SUPPORTED_LOCALES.length);
      });
    });
  });

  Rule("Tutors shall carry its own translation of every English message in French, German, Italian, Spanish, Irish and Hindi.", ({ RuleScenario }) => {
    RuleScenario("No supported locale falls back to English for a message", ({ Given, Then }) => {
      Given("the i18n module is loaded", () => {
        expect(t).toBeTypeOf("function");
      });
      Then("every supported locale shall have its own entry for every English message", () => {
        const translations: Record<Exclude<SupportedLocale, "en">, Record<string, string>> = { fr, de, it, es, ga, hi };
        const missing = Object.entries(translations).flatMap(([code, messages]) =>
          Object.keys(en)
            .filter((key) => !Object.hasOwn(messages, key))
            .map((key) => `${code}: ${key}`),
        );
        expect(missing).toEqual([]);
      });
    });
  });

  Rule("When a message names a value, tutors shall show the value where the selected language places it.", ({ RuleScenario, RuleScenarioOutline }) => {
    let shown: string;
    const localeIsNow = (_ctx: unknown, current: string) => {
      locale.value = current as SupportedLocale;
    };
    RuleScenarioOutline("A question's position reads in the language's own order", ({ Given, When, Then }, variables) => {
      Given('the current locale is "<locale>"', () => localeIsNow(undefined, variables.locale));
      When('the message "quiz.questionOf" is shown for question 2 of 5', () => {
        shown = t("quiz.questionOf", { current: 2, total: 5 });
      });
      Then('it shall read "<text>"', () => {
        expect(shown).toBe(variables.text);
      });
    });
    RuleScenario("A value the page does not give stays visible as a gap", ({ Given, When, Then }) => {
      Given("the current locale is {string}", localeIsNow);
      When("the message {string} is shown without its values", (_ctx, key: string) => {
        shown = t(key as MessageKey);
      });
      Then("it shall read {string}", (_ctx, expected: string) => {
        expect(shown).toBe(expected);
      });
    });
  });

  Rule("When a request carries a locale cookie, tutors shall use that locale if it is supported and English if it is not.", ({ RuleScenarioOutline }) => {
    RuleScenarioOutline("Locale initialised from cookie", ({ Given, When, Then, And }, variables) => {
      Given("a returning user sends the cookie header {string}", () => {
        cookieHeader = variables.cookie;
      });
      When("the locale is initialised from the cookie header", initialise);
      Then("the locale shall be {string}", () => localeIs(undefined, variables.locale));
      And("the key {string} shall translate to {string}", () => translatesTo(undefined, "nav.search", variables.search));
    });
  });
});
