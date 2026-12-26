// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readMainWorldInPage } from "./page-readers";
import { readDevModePanelInPage, readUserValueInPage } from "./tab-page";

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

describe("the 4.x player's own ID is read, never written (owner A2)", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("reads apty-user-id as it is and creates nothing when it is absent, unlike the player's getID", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const removeItem = vi.spyOn(Storage.prototype, "removeItem");
    expect(readUserValueInPage("LocalStorage", "apty-user-id")).toBeUndefined();
    expect(localStorage.getItem("apty-user-id")).toBeNull();
    expect(localStorage.length).toBe(0);
    setItem.mockRestore();
    localStorage.setItem("apty-user-id", JSON.stringify("ap-4x-0001"));
    const writes = vi.spyOn(Storage.prototype, "setItem");
    expect(readUserValueInPage("LocalStorage", "apty-user-id")).toBe(
      '"ap-4x-0001"',
    );
    expect(writes).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
    expect(localStorage.getItem("apty-user-id")).toBe('"ap-4x-0001"');
  });

  it("reads the top frame only, in the isolated world, for both 4.x modes", async () => {
    const { tabAptyPage } = await import("./tab-page");
    const executeScript = vi.fn(async () => [{ result: '"ap-4x-0001"' }]);
    vi.stubGlobal("chrome", { scripting: { executeScript } });
    await tabAptyPage(7).userValue("LocalStorage", "apty-user-id");
    expect(executeScript).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { tabId: 7, frameIds: [0] },
        world: "ISOLATED",
        args: ["LocalStorage", "apty-user-id"],
      }),
    );
    vi.unstubAllGlobals();
  });
});

describe("the 5.x dev-mode User Id (C-16)", () => {
  afterEach(() => {
    localStorage.clear();
    document.body.replaceChildren();
  });

  const widgetShowing = (text: string) => {
    const host = document.createElement("div");
    const inner = document.createElement("div");
    host.attachShadow({ mode: "open" }).append(inner);
    const userId = document.createElement("p");
    userId.setAttribute("data-qa", "apty-widget-dev-mode-user-id");
    userId.textContent = text;
    inner.attachShadow({ mode: "open" }).append(userId);
    document.body.append(host);
  };

  it("reads it from the widget's nested open shadow roots only with dev mode set to the literal 'true'", () => {
    widgetShowing("ap-0001");
    expect(readDevModePanelInPage()).toEqual({ devMode: false });
    localStorage.setItem("apty_player_dev_mode", "TRUE");
    expect(readDevModePanelInPage()).toEqual({ devMode: false });
    localStorage.setItem("apty_player_dev_mode", "true");
    expect(readDevModePanelInPage()).toEqual({
      devMode: true,
      userId: "ap-0001",
    });
  });

  const panelShowing = (html: string) => {
    const host = document.createElement("div");
    host.attachShadow({ mode: "open" }).innerHTML = html;
    document.body.append(host);
    localStorage.setItem("apty_player_dev_mode", "true");
    return readDevModePanelInPage();
  };

  it("reads the connected segments and rules as the older panel shows them, a line per name", () => {
    expect(
      panelShowing(
        `<div><p data-qa="apty-widget-dev-mode-user-id">ap-1</p></div>
        <div><p>Connected segments</p><p>Sales</p><p>EMEA</p></div>
        <div><p>Connected rules</p><p>No rules connected</p></div>`,
      ),
    ).toEqual({
      devMode: true,
      userId: "ap-1",
      segments: ["Sales", "EMEA"],
      rules: [],
    });
  });

  it("reads them as the newer panel shows them, a chip per name", () => {
    expect(
      panelShowing(
        `<div><span>Connected segments</span><p>None</p></div>
        <div><span>Connected rules</span><div>
          <div class="MuiChip-root"><span>On orders</span></div><div class="MuiChip-root"><span>Is admin</span></div>
        </div></div>`,
      ),
    ).toEqual({
      devMode: true,
      segments: [],
      rules: ["On orders", "Is admin"],
    });
  });

  it("gives no ID while the panel shows its placeholder or is closed", () => {
    localStorage.setItem("apty_player_dev_mode", "true");
    expect(readDevModePanelInPage()).toEqual({ devMode: true });
    widgetShowing("—");
    expect(readDevModePanelInPage()).toEqual({ devMode: true });
  });
});
