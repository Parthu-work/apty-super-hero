// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { type WorldRead, worldReadsInPage } from "./world-reads";

const win = window as unknown as Record<string, unknown>;
const read = (reads: WorldRead[], isolated = false) =>
  worldReadsInPage(reads, isolated).map((p) => p.state);

afterEach(() => {
  for (const k of ["app", "flag", "user", "profile", "tier", "count"]) {
    delete win[k];
  }
  localStorage.clear();
});

describe("worldReadsInPage (SCR-09)", () => {
  it("5.x getWindowVar: walks the path; a function or a getter on it is not run", () => {
    const pageCode = vi.fn(() => "x");
    win.app = { user: { tier: "gold" }, name: pageCode };
    Object.defineProperty(win.app as object, "secret", { get: pageCode });
    expect(
      worldReadsInPage(
        [
          { kind: "path5x", path: "app.user.tier" },
          { kind: "path5x", path: "app.user.region" },
          { kind: "path5x", path: "app.name" },
          { kind: "path5x", path: "app.secret" },
          { kind: "path5x", path: "nothing.here" },
        ],
        false,
      ),
    ).toEqual([
      { state: "present" },
      { state: "absent" },
      { state: "unread", why: "function" },
      { state: "unread", why: "getter" },
      { state: "absent" },
    ]);
    expect(pageCode).not.toHaveBeenCalled();
  });

  it("SCR-22/5x text5x: the path5x walk, and only text counts", () => {
    win.app = { tenant: "acme-zq8", count: 3, nested: { language: "en_US" } };
    expect(
      read([
        { kind: "text5x", path: "app.tenant" },
        { kind: "text5x", path: "app.nested.language" },
        { kind: "text5x", path: "app.count" },
        { kind: "text5x", path: "app.none" },
      ]),
    ).toEqual(["present", "present", "absent", "absent"]);
  });

  it("4.x window.var.js: only a truthy value counts, and a falsy step restarts at window.top", () => {
    win.count = 0;
    win.flag = true;
    expect(
      read([
        { kind: "windowVar4x", path: "count" },
        { kind: "windowVar4x", path: "flag" },
        // window.missing is undefined, so the walk reads window.top.flag next.
        { kind: "windowVar4x", path: "missing.flag" },
      ]),
    ).toEqual(["absent", "present", "present"]);
  });

  it("4.x segment variable (D6.8): text steps are JSON-parsed, text that is not JSON throws, and a falsy step restarts", () => {
    win.user = { profile: JSON.stringify({ role: "approver" }), bad: "{oops" };
    localStorage.setItem("cart", JSON.stringify({ items: 2 }));
    win.tier = '"gold"';
    expect(
      read([
        { kind: "segment4x", path: "user.profile.role" },
        { kind: "segment4x", path: "user.bad.role" },
        { kind: "segment4x", path: "user.profile.region" },
        { kind: "segment4x", path: "missing.tier" },
      ]),
    ).toEqual(["present", "throws", "absent", "present"]);
    expect(
      read(
        [
          { kind: "segment4x", path: "localStorage.cart.items" },
          { kind: "segment4x", path: "localStorage.none" },
        ],
        true,
      ),
    ).toEqual(["present", "absent"]);
  });

  it("reads storage keys, and in the isolated world reads plainly", () => {
    localStorage.setItem("seen", "1");
    expect(
      read([
        { kind: "localStorage", path: "seen" },
        { kind: "localStorage", path: "other" },
        { kind: "sessionStorage", path: "seen" },
      ]),
    ).toEqual(["present", "absent", "absent"]);
    // window.localStorage is an accessor: the page's world does not call it, the isolated world may.
    expect(read([{ kind: "segment4x", path: "localStorage.seen" }])).toEqual([
      "unread",
    ]);
    expect(
      read([{ kind: "segment4x", path: "localStorage.seen" }], true),
    ).toEqual(["present"]);
  });
});
