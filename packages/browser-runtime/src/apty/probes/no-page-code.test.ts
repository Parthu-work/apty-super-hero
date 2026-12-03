// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readMainWorldInPage } from "./page-readers";
import { readUserValueInPage } from "./tab-page";

const win = window as unknown as Record<string, unknown>;

afterEach(() => {
  delete win.__APTY_PLAYER_CONFIG__;
  delete win.aptyAugmentation;
  delete win.app;
});

describe("the main-world readers run no page code (D-2, WP14)", () => {
  it("does not call a getter on the 5.x player config or its fields", () => {
    const pageCode = vi.fn(() => "https://cdn.apty.ai");
    Object.defineProperty(win, "__APTY_PLAYER_CONFIG__", {
      get: pageCode,
      configurable: true,
    });
    expect(readMainWorldInPage().five).toBeNull();
    delete win.__APTY_PLAYER_CONFIG__;
    const config: Record<string, unknown> = { tenantId: "t" };
    Object.defineProperty(config, "contentURL", {
      get: pageCode,
      enumerable: true,
    });
    win.__APTY_PLAYER_CONFIG__ = config;
    expect(readMainWorldInPage().five).toMatchObject({ tenantId: "t" });
    expect(readMainWorldInPage().five?.contentURL).toBeUndefined();
    expect(pageCode).not.toHaveBeenCalled();
  });

  it("reads the user's ID from data properties only, never through a getter", () => {
    const pageCode = vi.fn(() => "u-0001");
    win.app = { session: {} };
    Object.defineProperty((win.app as { session: object }).session, "user", {
      get: pageCode,
    });
    expect(
      readUserValueInPage("WindowStorage", "app.session.user"),
    ).toBeUndefined();
    const augmentation = {};
    Object.defineProperty(augmentation, "userId", { get: pageCode });
    win.aptyAugmentation = augmentation;
    expect(readUserValueInPage("Augmentation", "userId")).toBeUndefined();
    expect(pageCode).not.toHaveBeenCalled();

    win.app = { session: { user: "u-0002" } };
    expect(readUserValueInPage("WindowStorage", "app.session.user")).toBe(
      "u-0002",
    );
    win.aptyAugmentation = { userId: "u-0003" };
    expect(readUserValueInPage("Augmentation", "userId")).toBe("u-0003");
  });
});

describe("the user value's world (D-2, WP14)", () => {
  it("reads storage in the isolated world and window paths in the main world", async () => {
    const { tabAptyPage } = await import("./tab-page");
    const executeScript = vi.fn(async () => [{ result: "u-0001" }]);
    vi.stubGlobal("chrome", { scripting: { executeScript } });
    const page = tabAptyPage(7);
    await page.userValue("LocalStorage", "uid");
    await page.userValue("SessionStorage", "uid");
    await page.userValue("WindowStorage", "app.uid");
    await page.userValue("Augmentation", "uid");
    expect(
      executeScript.mock.calls.map(
        (call) => (call as unknown as [{ world: string }])[0].world,
      ),
    ).toEqual(["ISOLATED", "ISOLATED", "MAIN", "MAIN"]);
    vi.unstubAllGlobals();
  });
});
