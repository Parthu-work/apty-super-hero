// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  laterAndLangInPage,
  openDialogsInPage,
  routeMovedInPage,
} from "./page-5x";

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

  it("reads only the Later key's ids: no other session value leaves the page", () => {
    sessionStorage.setItem(
      "apty_player_session_storage_later_announcements",
      JSON.stringify(["a1"]),
    );
    sessionStorage.setItem("auth_token", "tok-zq81");
    sessionStorage.setItem(
      "apty_player_session_user",
      JSON.stringify({ email: "jane.doe@example.com" }),
    );
    const read = JSON.stringify(laterAndLangInPage());
    expect(read).not.toContain("tok-zq81");
    expect(read).not.toContain("jane.doe@example.com");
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

describe("openDialogsInPage (A5-07)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const toolItems = () => {
    const host = document.createElement("apty-content-items");
    host.setAttribute("data-apty-root", "");
    document.body.appendChild(host);
    const root = host.attachShadow({ mode: "open" });
    const body = document.createElement("body");
    root.appendChild(body);
    return body;
  };

  it("finds each dialog's marker inside Apty's open shadow roots, nested ones included", () => {
    const body = toolItems();
    body.innerHTML =
      '<div data-qa="studio-extension-announcement-release-notes"></div>' +
      '<div role="dialog"><div id="success-message-body"></div></div>' +
      '<div data-apty-workflow-step="Step 1"></div>';
    const nested = document.createElement("div");
    body.appendChild(nested);
    nested.attachShadow({ mode: "open" }).innerHTML =
      '<div data-qa="studio-media-preview-expense-policy"></div>';
    expect(openDialogsInPage()).toEqual([
      { kind: "announcement", key: "release-notes" },
      { kind: "knowledgeContent" },
      { kind: "checklistSuccess" },
      { kind: "workflowStep" },
    ]);
  });

  it("ignores the same markers outside an Apty root, and finds none on a plain page", () => {
    document.body.innerHTML =
      '<div data-qa="studio-media-preview-x"></div><div data-apty-workflow-step="x"></div>';
    expect(openDialogsInPage()).toEqual([]);
    toolItems();
    expect(openDialogsInPage()).toEqual([]);
  });
});

describe("routeMovedInPage (SPA5-01)", () => {
  const loadedAt = (name: string | undefined) =>
    vi
      .spyOn(performance, "getEntriesByType")
      .mockReturnValue(
        name === undefined ? [] : ([{ name }] as unknown as PerformanceEntry[]),
      );

  afterEach(() => {
    vi.restoreAllMocks();
    history.replaceState(null, "", "/");
  });

  it("names the parts of the address that moved since the document loaded, never the address", () => {
    loadedAt(`${location.origin}/orders?tab=open#top`);
    history.replaceState(null, "", "/orders/42?tab=open#items");
    const moved = routeMovedInPage();
    expect(moved).toEqual(["path", "hash"]);
    expect(JSON.stringify(moved)).not.toContain("orders");
  });

  it("is empty when the address did not move, and unknown without a same-origin entry", () => {
    loadedAt(`${location.origin}/`);
    expect(routeMovedInPage()).toEqual([]);
    vi.restoreAllMocks();
    loadedAt(undefined);
    expect(routeMovedInPage()).toBeNull();
    vi.restoreAllMocks();
    loadedAt("https://elsewhere.example/");
    expect(routeMovedInPage()).toBeNull();
  });
});
