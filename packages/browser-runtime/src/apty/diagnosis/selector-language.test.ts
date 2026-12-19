import { describe, expect, it } from "vitest";
import {
  boundText,
  contentLanguages4x,
  contentLanguages5x,
  languageBound,
} from "./selector-language";

describe("languageBound", () => {
  it.each([
    ['button:contains("Save")', "jquery", ["visible text"]],
    ['div.toolbar > span:contains("Enregistrer") a', "css", ["visible text"]],
    ['button[aria-label="Save"]', "css", ["aria-label"]],
    ["input[placeholder^='Search']", "css", ["placeholder"]],
    ['img[ALT*="logo"][title="Home"]', "css", ["alt", "title"]],
    ["//button[text()='Save']", "xpath", ["visible text"]],
    ["//a[contains(., 'Next')]", "xpath", ["visible text"]],
    ["//span[normalize-space()='OK']", "xpath", ["visible text"]],
    ["//td[.='Total']", "xpath", ["visible text"]],
    ["//input[@placeholder='Name']", "xpath", ["placeholder"]],
    ["//a[contains(@title, 'Help')]", "xpath", ["title"]],
  ] as const)("flags %s (%s)", (selector, format, expected) => {
    expect(languageBound(selector, format)).toEqual(expected);
  });

  it.each([
    ["button#save", "css"],
    ["img[alt]", "css"],
    ['div[data-label="[title=x]"]', "css"],
    ['a[data-x=":contains(y)"]', "jquery"],
    ["//div[@id='main']/button[2]", "xpath"],
    ["//img[@alt]", "xpath"],
    ["//a[contains(@class, 'title')]", "xpath"],
  ] as const)("leaves language-neutral %s (%s)", (selector, format) => {
    expect(languageBound(selector, format)).toEqual([]);
  });

  it("names each kind once, in reading order", () => {
    expect(
      languageBound(
        'a[title="x"]:contains("y") b[title="z"][aria-label="w"]',
        "jquery",
      ),
    ).toEqual(["visible text", "title", "aria-label"]);
  });
});

describe("boundText", () => {
  it("joins the last with and", () => {
    expect(boundText(["visible text"])).toBe("visible text");
    expect(boundText(["visible text", "title", "alt"])).toBe(
      "visible text, title and alt",
    );
  });
});

describe("content languages", () => {
  it("5.x: the item's rows and the enabled application languages", () => {
    expect(
      contentLanguages5x({ locales: [{ locale: "en" }, { locale: "fr" }] }),
    ).toEqual(["en", "fr"]);
    expect(
      contentLanguages5x({ locales: [{ locale: "en" }] }, [
        { localeCode: "en", enabled: true },
        { localeCode: "de", enabled: true },
        { localeCode: "es", enabled: false },
      ]),
    ).toEqual(["en", "de"]);
  });

  it("4.x: the locale IDs the flow's name has text in, and langs.json", () => {
    expect(contentLanguages4x({ name: { "1": "Create", "3": " " } })).toEqual([
      "1",
    ]);
    expect(
      contentLanguages4x({ name: { "1": "Create" } }, [{ id: 1 }, { id: 3 }]),
    ).toEqual(["1", "3"]);
    expect(contentLanguages4x({ name: "Create" })).toEqual([]);
  });
});
