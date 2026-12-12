// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readPageInputsInPage } from "./page-inputs";

const page = window as unknown as Record<string, unknown>;
const none = {
  window: [],
  localStorage: [],
  sessionStorage: [],
  cookie: [],
  augmentation: [],
};

afterEach(() => {
  for (const key of ["crm", "aptyAugmentation", "secretGetter"])
    delete page[key];
  localStorage.clear();
  sessionStorage.clear();
  for (const c of document.cookie.split("; "))
    document.cookie = `${c.split("=")[0]}=; max-age=0`;
});

describe("readPageInputsInPage (MAIN world, D-WIN: properties only)", () => {
  it("reads window paths as the player String()s them, and nothing it was not asked for", () => {
    page.crm = {
      user: {
        role: "sales",
        id: 42,
        active: true,
        tags: ["a", "b"],
        profile: { x: 1 },
      },
      other: "not asked",
    };
    const facts = readPageInputsInPage({
      ...none,
      window: [
        "crm.user.role",
        "crm.user.id",
        "crm.user.active",
        "crm.user.tags",
        "crm.user.profile",
        "crm.missing",
      ],
    });
    expect(facts.window).toEqual({
      "crm.user.role": { known: true, value: "sales" },
      "crm.user.id": { known: true, value: "42" },
      "crm.user.active": { known: true, value: "true" },
      "crm.user.tags": { known: true, value: "a,b" },
      "crm.user.profile": { known: true, value: "[object Object]" },
      "crm.missing": { known: true, value: undefined },
    });
    expect(JSON.stringify(facts)).not.toContain("not asked");
  });

  it("calls no function, getter or page toString on the path", () => {
    const fn = vi.fn(() => "ran");
    const getter = vi.fn(() => "ran");
    const ownToString = vi.fn(() => "ran");
    page.crm = { getRole: fn, custom: { toString: ownToString } };
    Object.defineProperty(page, "secretGetter", {
      get: getter,
      configurable: true,
    });
    const facts = readPageInputsInPage({
      ...none,
      window: ["crm.getRole", "crm.getRole.name", "secretGetter", "crm.custom"],
    });
    expect(facts.window["crm.getRole"]).toMatchObject({
      known: false,
      why: expect.stringContaining("calls a function"),
    });
    expect(facts.window["crm.getRole.name"]).toMatchObject({ known: false });
    expect(facts.window.secretGetter).toMatchObject({
      known: false,
      why: expect.stringContaining("getter"),
    });
    expect(facts.window["crm.custom"]).toMatchObject({ known: false });
    expect(fn).not.toHaveBeenCalled();
    expect(getter).not.toHaveBeenCalled();
    expect(ownToString).not.toHaveBeenCalled();
  });

  it("reads storage keys (missing is null), the first matching cookie decoded, and caps every value at 2 KB", () => {
    localStorage.setItem("role", "admin");
    localStorage.setItem("big", "x".repeat(5000));
    sessionStorage.setItem("tab", "leads");
    document.cookie = "lang=en%20US";
    document.cookie = "language=fr";
    const facts = readPageInputsInPage({
      ...none,
      localStorage: ["role", "big", "missing"],
      sessionStorage: ["tab"],
      cookie: ["lang", "nope"],
    });
    expect(facts.localStorage).toEqual({
      role: "admin",
      big: "x".repeat(2048),
      missing: null,
    });
    expect(facts.sessionStorage).toEqual({ tab: "leads" });
    expect(facts.cookie).toEqual({ lang: "en US", nope: undefined });
  });

  it("reads window.aptyAugmentation's requested paths while the player runs, and says when it does not", () => {
    expect(
      readPageInputsInPage({ ...none, augmentation: ["tier"] }).augmentation,
    ).toBeNull();
    page.aptyAugmentation = { tier: "gold", profile: { age: 42 } };
    expect(
      readPageInputsInPage({
        ...none,
        augmentation: ["tier", "profile.age", "none"],
      }).augmentation,
    ).toEqual({
      tier: { known: true, value: "gold" },
      "profile.age": { known: true, value: 42 },
      none: { known: true, value: undefined },
    });
  });

  it("builds the page source as buildPageContextFromWindow does", () => {
    window.history.replaceState({}, "", "/leads/42?q=x&q=y&one=1#top");
    document.title = "Leads";
    const facts = readPageInputsInPage(none);
    expect(facts.page).toMatchObject({
      path: "/leads/42",
      search: "?q=x&q=y&one=1",
      hash: "#top",
      title: "Leads",
      params: { q: ["x", "y"], one: "1" },
    });
    expect(facts.userAgent).toContain("jsdom");
  });

  // CodeQL js/prototype-polluting-assignment: the names below are the page's
  // (its URL) or Apty content's (request keys), never ours.
  it("keeps page and request names such as __proto__ and constructor as own keys", () => {
    const prototypeKeys = Object.getOwnPropertyNames(Object.prototype);
    window.history.replaceState(
      {},
      "",
      "/leads?__proto__=x&__proto__=w&constructor=y&toString=z",
    );
    localStorage.setItem("__proto__", "stored");
    const names = ["__proto__", "constructor"];
    const facts = readPageInputsInPage({
      ...none,
      window: names,
      localStorage: names,
      sessionStorage: names,
      cookie: names,
    });

    expect(Object.entries(facts.page.params)).toEqual([
      ["__proto__", ["x", "w"]],
      ["constructor", "y"],
      ["toString", "z"],
    ]);
    for (const record of [
      facts.window,
      facts.localStorage,
      facts.sessionStorage,
      facts.cookie,
    ]) {
      expect(Object.keys(record)).toEqual(names);
    }
    expect(facts.localStorage.__proto__).toBe("stored");
    expect(Object.getOwnPropertyNames(Object.prototype)).toEqual(prototypeKeys);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});
