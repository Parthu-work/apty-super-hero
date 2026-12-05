// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { laterAndLangInPage } from "./page-5x";

describe("laterAndLangInPage (A5-04, G5-13)", () => {
  afterEach(() => {
    sessionStorage.clear();
    document.documentElement.removeAttribute("lang");
  });

  it("reads the Later key's ids and the page's <html lang>", () => {
    sessionStorage.setItem(
      "apty_player_session_storage_later_announcements",
      JSON.stringify(["a1", "b2"]),
    );
    document.documentElement.setAttribute("lang", "fr-CA");
    expect(laterAndLangInPage()).toEqual({
      later: ["a1", "b2"],
      htmlLang: "fr-CA",
    });
  });

  it("no key, or a value the player's schema rejects, is no Later; text that is not JSON is not known", () => {
    expect(laterAndLangInPage()).toEqual({ later: [] });
    sessionStorage.setItem(
      "apty_player_session_storage_later_announcements",
      JSON.stringify([1, 2]),
    );
    expect(laterAndLangInPage().later).toEqual([]);
    sessionStorage.setItem(
      "apty_player_session_storage_later_announcements",
      "{not json",
    );
    expect(laterAndLangInPage().later).toBe("unknown");
  });
});
