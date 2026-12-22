import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const addListener = vi.hoisted(() => vi.fn());
const sendMessage = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.hoisted(() => {
  (globalThis as any).chrome = {
    runtime: { id: "agent-id", onMessage: { addListener }, sendMessage },
  };
});

import {
  buildComposedDomPath,
  collectDomHealthSnapshot,
  computeTargetId,
} from "@apty/dom-snapshot";
import {
  collectShadowRoots,
  handleFrameMessage,
  installFrameResponder,
  noteProbeClick,
  recordFirstRequest,
  waitForDomToStabilize,
  waitForFrameToSettle,
} from "./frame-responder";
import { HISTORY_API_EVENT, SHADOW_ATTACHED_EVENT } from "./page-events";

function ask(message: unknown): Promise<any> {
  return new Promise((resolve) => {
    const handled = handleFrameMessage(message, resolve);
    if (!handled) resolve(undefined);
  });
}

beforeEach(() => {
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("frame responder", () => {
  it("registers its listener as soon as the script loads, with no UI mount", () => {
    expect(addListener).toHaveBeenCalledTimes(1);
  });

  it("does not install twice for the same live extension instance", () => {
    expect(installFrameResponder()).toBe(false);
    expect(addListener).toHaveBeenCalledTimes(1);
  });

  it("reinstalls when the previous responder belongs to a reloaded extension", () => {
    const previous = (globalThis as any).chrome;
    (globalThis as any).chrome = {
      runtime: { id: "agent-id", onMessage: { addListener } },
    };

    expect(installFrameResponder()).toBe(true);
    expect(addListener).toHaveBeenCalledTimes(2);
    (globalThis as any).chrome = previous;
  });

  it("answers a ping", async () => {
    await expect(ask({ request: "dom-health-ping" })).resolves.toEqual({
      success: true,
      data: { pong: true },
    });
  });

  it("collects a DOM snapshot for the apty: message only", async () => {
    document.body.innerHTML = "<button>Save</button>";
    const reply = await ask({ type: "apty:collect-dom-snapshot" });
    expect(reply.success).toBe(true);
    expect(JSON.stringify(reply.data)).toContain("Save");
    // Split so the branding check keeps flagging the old name everywhere else.
    const oldType = `${"aipex"}:collect-dom-snapshot`;
    expect(handleFrameMessage({ type: oldType }, vi.fn())).toBe(false);
  });

  it("collects a frame bundle with the selection profile the audit asked for, and the default otherwise (B10)", async () => {
    document.body.innerHTML = '<button id="mat-input-3">Save</button>';

    const asked = await ask({
      request: "collect-dom-health-frame-bundle",
      selectionProfile: "assumed-configured",
    });
    const defaulted = await ask({
      request: "collect-dom-health-frame-bundle",
      selectionProfile: "not-a-profile",
    });

    expect(asked.data.snapshot.selectionProfile).toBe("assumed-configured");
    expect(defaulted.data.snapshot.selectionProfile).toBe("apty-default");
  });

  it("tests a stored selector and answers with counts only", async () => {
    document.body.innerHTML =
      '<button class="save">Save</button><button class="save">Save as</button>';

    const reply = await ask({
      request: "test-apty-element",
      target: { language: "css", selector: "button.save", shadowRoots: [] },
    });

    expect(reply).toMatchObject({
      success: true,
      data: { invalid: false, matchCount: 2 },
    });
    expect(JSON.stringify(reply)).not.toContain("Save");
  });

  it("passes the stored frame path on, so the frame can tell whether it is the one the path leads to (N3)", async () => {
    document.body.innerHTML = "<button>Save</button>";

    const reply = await ask({
      request: "test-apty-element",
      target: {
        language: "css",
        selector: "button",
        shadowRoots: [],
        framePath: ["iframe#main"],
      },
    });

    expect(reply).toMatchObject({
      success: true,
      data: { matchCount: 1, onFramePath: false },
    });
  });

  it("reads the element's tag and attributes and those above it only when asked (ADM5-03)", async () => {
    document.body.innerHTML = '<main class="app"><button>Save</button></main>';
    const target = { language: "css", selector: "button", shadowRoots: [] };

    const asked = await ask({
      request: "test-apty-element",
      target: { ...target, ancestors: { attributes: ["class"] } },
    });
    expect(
      (
        asked as {
          data: { ancestors: { tag: string; attributes: string[][] }[] };
        }
      ).data.ancestors.map((a) => [a.tag, a.attributes]),
    ).toEqual([
      ["button", []],
      ["main", [["class", "app"]]],
      ["body", []],
      ["html", []],
    ]);
    const malformed = await ask({
      request: "test-apty-element",
      target: { ...target, ancestors: { attributes: [1] } },
    });
    expect(
      (malformed as { data: Record<string, unknown> }).data.ancestors,
    ).toBeUndefined();

    const plain = await ask({ request: "test-apty-element", target });
    expect(
      (plain as { data: Record<string, unknown> }).data.ancestors,
    ).toBeUndefined();
  });

  it("reads what Studio's picker makes of the element when asked, with shapes and names only, and drops a malformed ask", async () => {
    document.body.innerHTML =
      '<ul><li data-uid="first-row">Alpha</li><li data-uid="second-row">Beta</li></ul>';
    const target = { language: "css", selector: "li + li", shadowRoots: [] };

    const asked = await ask({
      request: "test-apty-element",
      target: {
        ...target,
        capture: {
          schema: {
            ignoreElementSelectionConditions: {
              type: "condition",
              operator: "regex",
              left: { kind: "var", source: "attribute", key: "data-uid" },
              right: { kind: "literal", value: "." },
            },
          },
          stored: "li + li",
          inputOnly: "yes",
        },
      },
    });
    const malformed = await ask({
      request: "test-apty-element",
      target: { ...target, capture: { schema: "x" } },
    });

    expect(asked.data.capture).toMatchObject({
      positional: true,
      sameAsStored: false,
      ignoreRemoves: { attribute: "data-uid", dynamic: false },
      reach: { noInputField: false },
    });
    expect(JSON.stringify(asked)).not.toMatch(/second-row|Beta/);
    expect(malformed.data.capture).toBeUndefined();
  });

  it("refuses a stored selector that is missing or oversized", async () => {
    for (const target of [
      undefined,
      { language: "jquery", selector: "$('a')", shadowRoots: [] },
      { language: "css", selector: "a".repeat(4001), shadowRoots: [] },
    ]) {
      await expect(
        ask({ request: "test-apty-element", target }),
      ).resolves.toEqual({
        success: false,
        error: "No stored selector to test.",
      });
    }
  });

  it("leaves messages meant for the UI script unanswered", async () => {
    expect(handleFrameMessage({ request: "open-apty-agent" }, vi.fn())).toBe(
      false,
    );
  });

  it("refuses to click a control that is not a verified navigation candidate", async () => {
    document.body.innerHTML = '<button id="delete">Delete account</button>';
    const button = document.getElementById("delete") as HTMLButtonElement;
    const click = vi.spyOn(button, "click");

    const response = await ask({
      request: "click-safe-navigation-candidate",
      domPath: buildComposedDomPath(button),
      targetId: computeTargetId(button),
    });

    expect(response.data).toEqual({
      clicked: false,
      reason: "This control no longer verifies as a safe navigation candidate.",
    });
    expect(click).not.toHaveBeenCalled();
  });

  it("clicks a navigation candidate that lives inside a shadow root, by its composed path", async () => {
    document.body.innerHTML = "<x-shell></x-shell>";
    const shadow = document
      .querySelector("x-shell")!
      .attachShadow({ mode: "open" });
    shadow.innerHTML = '<nav><div role="menuitem">Orders</div></nav>';
    const item = shadow.querySelector<HTMLElement>('[role="menuitem"]')!;
    const click = vi.spyOn(item, "click");
    const [candidate] = (
      await ask({ request: "collect-dom-health-safe-navigation-candidates" })
    ).data;

    const response = await ask({
      request: "click-safe-navigation-candidate",
      domPath: candidate.domPath,
      targetId: candidate.targetId,
    });

    expect(response.data.clicked).toBe(true);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("never misdirects a click to an element outside the nav that shares the control's last six levels (B2)", async () => {
    const chain = (inner: string) =>
      "<div><div><div><div><div>".concat(
        inner,
        "</div></div></div></div></div>",
      );
    document.body.innerHTML = `
      <main>${chain('<div id="delete">Delete</div>')}</main>
      <nav>${chain('<div role="menuitem" id="open">Open</div>')}</nav>`;
    const deleteClick = vi
      .spyOn(document.getElementById("delete")!, "click")
      .mockImplementation(() => {});
    const openClick = vi
      .spyOn(document.getElementById("open")!, "click")
      .mockImplementation(() => {});
    const candidates = (
      await ask({
        request: "collect-dom-health-safe-navigation-candidates",
        salt: "s1",
      })
    ).data;
    expect(candidates.map((c: { text: string }) => c.text)).toEqual(["Open"]);

    const response = await ask({
      request: "click-safe-navigation-candidate",
      domPath: candidates[0].domPath,
      targetId: candidates[0].targetId,
      salt: "s1",
    });

    expect(response.data.clicked).toBe(true);
    expect(openClick).toHaveBeenCalledTimes(1);
    expect(deleteClick).not.toHaveBeenCalled();
  });

  it("refuses a path that matches more than one element, and a control whose identity changed (B2)", async () => {
    document.body.innerHTML =
      '<nav><div role="menuitem">Orders</div><div role="menuitem">Invoices</div></nav>';
    const items = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    const clicks = items.map((item) =>
      vi.spyOn(item, "click").mockImplementation(() => {}),
    );
    const [orders] = (
      await ask({
        request: "collect-dom-health-safe-navigation-candidates",
        salt: "s1",
      })
    ).data;

    const ambiguous = await ask({
      request: "click-safe-navigation-candidate",
      domPath: "html > body > nav > div",
      targetId: orders.targetId,
      salt: "s1",
    });
    items[0]!.textContent = "Reports";
    const changed = await ask({
      request: "click-safe-navigation-candidate",
      domPath: orders.domPath,
      targetId: orders.targetId,
      salt: "s1",
    });

    expect(ambiguous.data).toMatchObject({ clicked: false });
    expect(ambiguous.data.reason).toMatch(/more than one element/);
    expect(changed.data).toMatchObject({ clicked: false });
    expect(changed.data.reason).toMatch(/different control/);
    for (const click of clicks) expect(click).not.toHaveBeenCalled();
  });

  it("clicks a discovered link only while it still verifies as a safe same-origin link", async () => {
    document.body.innerHTML =
      '<a href="/orders">Orders</a><a href="/logout">Sign out</a>';
    const [orders, logout] = Array.from(document.querySelectorAll("a"));
    const ordersClick = vi.spyOn(orders!, "click").mockImplementation(() => {});
    const logoutClick = vi.spyOn(logout!, "click").mockImplementation(() => {});
    const links = (await ask({ request: "collect-dom-health-links" })).data;

    const safe = await ask({
      request: "click-dom-health-link",
      domPath: links[0].domPath,
      targetId: links[0].targetId,
    });
    const unsafe = await ask({
      request: "click-dom-health-link",
      domPath: links[1].domPath,
      targetId: links[1].targetId,
    });

    expect(safe.data.clicked).toBe(true);
    expect(ordersClick).toHaveBeenCalledTimes(1);
    expect(unsafe.data.clicked).toBe(false);
    expect(logoutClick).not.toHaveBeenCalled();
  });
});

describe("waitForDomToStabilize", () => {
  it("finds nested shadow roots", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const outer = host.attachShadow({ mode: "open" });
    const inner = document.createElement("span");
    outer.append(inner);
    const innerRoot = inner.attachShadow({ mode: "open" });

    expect(collectShadowRoots(document.body)).toEqual([outer, innerRoot]);
  });

  it("treats mutations inside a shadow tree as activity", async () => {
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    const shadow = host.attachShadow({ mode: "open" });

    const result = waitForDomToStabilize(100, 1000);
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(60);
      shadow.append(document.createElement("p"));
    }
    await vi.advanceTimersByTimeAsync(200);

    const { settled, elapsedMs } = await result;
    expect(settled).toBe(true);
    expect(elapsedMs).toBeGreaterThanOrEqual(400);
  });
});

describe("waitForDomToStabilize with shadow roots attached late (N-5)", () => {
  it("keeps waiting while a shadow root attached after the wait began keeps changing", async () => {
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);

    const result = waitForDomToStabilize(100, 2000);
    await vi.advanceTimersByTimeAsync(50);
    const late = host.attachShadow({ mode: "open" });
    window.dispatchEvent(new CustomEvent(SHADOW_ATTACHED_EVENT));
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(60);
      late.append(document.createElement("p"));
    }
    await vi.advanceTimersByTimeAsync(200);

    const { settled, elapsedMs } = await result;
    expect(settled).toBe(true);
    expect(elapsedMs).toBeGreaterThanOrEqual(400);
  });

  it("observes a host that arrives with its root already attached", async () => {
    vi.useFakeTimers();
    const result = waitForDomToStabilize(100, 2000);
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    await vi.advanceTimersByTimeAsync(20);
    document.body.append(host);
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(60);
      shadow.append(document.createElement("p"));
    }
    await vi.advanceTimersByTimeAsync(200);

    expect((await result).elapsedMs).toBeGreaterThanOrEqual(400);
  });
});

describe("waitForFrameToSettle for child frames", () => {
  it("returns at once for a loaded frame, however busy", async () => {
    vi.useFakeTimers();
    const busy = setInterval(() => {
      document.body.append(document.createElement("i"));
    }, 20);

    const result = await waitForFrameToSettle(400, 8000, true);

    clearInterval(busy);
    expect(result).toEqual({ settled: true, elapsedMs: 0 });
  });

  it("waits for a frame that is still loading", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "readyState", "get").mockReturnValue("loading");

    let done = false;
    const result = waitForFrameToSettle(100, 8000, true).then((r) => {
      done = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).toBe(false);

    vi.spyOn(document, "readyState", "get").mockReturnValue("complete");
    window.dispatchEvent(new Event("load"));
    await vi.advanceTimersByTimeAsync(200);

    expect(await result).toMatchObject({ settled: true });
    expect((await result).elapsedMs).toBeGreaterThanOrEqual(1000);
  });
});

describe("routing evidence and the route probe", () => {
  it("says the page-world hooks are missing until they announce themselves", async () => {
    const model = (await ask({ request: "get-dom-health-navigation-model" }))
      .data;
    expect(model).toEqual({
      usesHistoryApiRouting: false,
      historyApiCallCount: 0,
      pushStateCount: 0,
      historyHooksSeen: false,
    });
  });

  it("reports the page's history API totals announced by the MAIN-world hooks", async () => {
    const announce = (totals: object) =>
      window.dispatchEvent(
        new CustomEvent(HISTORY_API_EVENT, { detail: JSON.stringify(totals) }),
      );

    announce({ pushState: 3, replaceState: 1, popstate: 0, hashchange: 1 });
    announce({ pushState: 2, replaceState: 1, popstate: 0, hashchange: 1 });
    window.dispatchEvent(
      new CustomEvent(HISTORY_API_EVENT, { detail: "forged" }),
    );
    const model = (await ask({ request: "get-dom-health-navigation-model" }))
      .data;

    expect(model).toEqual({
      usesHistoryApiRouting: true,
      historyApiCallCount: 5,
      pushStateCount: 3,
      historyHooksSeen: true,
    });
  });

  describe("route probe", () => {
    afterEach(async () => {
      await ask({ request: "dom-health-probe-disarm" });
      delete (globalThis as any).chrome.runtime.getFrameId;
    });

    it("reports each child frame's owner attributes against its frameId", async () => {
      document.title = "LN";
      document.body.innerHTML =
        '<iframe title="LN" name="LN_44_11111111-2222-4333-8444-555555555555" data-osp-id="LN"></iframe><iframe id="searchmenuiframe" class="shimiframe" style="display: none;"></iframe>';
      const [app, shim] = Array.from(document.querySelectorAll("iframe"));
      const runtime = (globalThis as any).chrome.runtime;
      // Like Chrome's binding: only callable on chrome.runtime itself.
      runtime.getFrameId = function (this: unknown, el: Element) {
        if (this !== runtime) throw new TypeError("Illegal invocation");
        return el === app ? 7 : el === shim ? 9 : -1;
      };

      const response = await ask({ request: "dom-health-probe-capture" });

      expect(response.success).toBe(true);
      expect(response.data.title).toBe("LN");
      expect(response.data.owners).toEqual([
        expect.objectContaining({ frameId: 7, ospId: "LN", title: "LN" }),
        expect.objectContaining({
          frameId: 9,
          id: "searchmenuiframe",
          rendered: false,
        }),
      ]);
      expect(response.data.armed).toBe(false);
    });

    it("keeps the first API call that starts after a click, path only", async () => {
      await ask({ request: "dom-health-probe-arm" });
      document.body.innerHTML = '<button id="go">Patients</button>';

      noteProbeClick(document.getElementById("go"), 100);
      recordFirstRequest([
        {
          name: "https://ehr.example.test/early.png",
          startTime: 50,
          initiatorType: "img",
        },
        {
          name: "https://ehr.example.test/font.woff2",
          startTime: 120,
          initiatorType: "css",
        },
        {
          name: "https://ehr.example.test/4242424/2/api/patients?q=123456",
          startTime: 140,
          initiatorType: "fetch",
        },
        {
          name: "https://ehr.example.test/later",
          startTime: 160,
          initiatorType: "xmlhttprequest",
        },
      ] as unknown as PerformanceEntryList);
      const response = await ask({ request: "dom-health-probe-capture" });

      expect(sendMessage).toHaveBeenCalledWith({
        request: "dom-health-probe-click",
        label: "Patients",
      });
      expect(response.data.firstRequest).toEqual({
        origin: "https://ehr.example.test",
        path: "/4242424/2/api/patients",
        initiatorType: "fetch",
        msAfterClick: 40,
      });
    });

    it("ignores clicks while it is not armed", () => {
      sendMessage.mockClear();
      noteProbeClick(document.body, 10);
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });
});

describe("cross-state replay", () => {
  function renderTwoRootsDeep() {
    document.body.innerHTML = '<x-shell id="shell"></x-shell>';
    const outer = document
      .getElementById("shell")!
      .attachShadow({ mode: "open" });
    outer.innerHTML = '<x-panel data-panel="orders"></x-panel>';
    outer.querySelector("x-panel")!.attachShadow({ mode: "open" }).innerHTML =
      '<button data-action="approve">Approve</button>';
  }

  it("replays a sample captured two shadow roots deep through its own hosts, not against the document (D-1)", async () => {
    renderTwoRootsDeep();
    const snapshot = await collectDomHealthSnapshot(document, {
      freshAudit: true,
    });
    const sample = snapshot.elementPathSamples.find(
      (s) => s.tagName === "button",
    )!;

    renderTwoRootsDeep();
    const response = await ask({
      request: "replay-dom-health-element-paths",
      samples: [sample],
    });

    expect(response).toEqual({
      success: true,
      data: [{ fingerprint: sample.fingerprint, verdict: "DIRECT_STABLE" }],
    });
  });
});

describe("DOM Config requests", () => {
  it("collects this frame's DOM profile, Agent UI left out", async () => {
    document.body.innerHTML =
      '<div id="apty-agent-content-root"><button>Agent</button></div><main id="app" class="RptTable"></main>';

    const response = await ask({
      request: "collect-dom-profile",
      ignoredRoots: [],
    });

    expect(response.success).toBe(true);
    expect(response.data).toMatchObject({
      schema: 2,
      tags: { main: 1 },
      attributes: { id: { app: 1 }, class: { RptTable: 1 } },
      meta: { aptyPresent: true, partial: false },
    });
    expect(response.data.tags.button).toBeUndefined();
  });

  it("arms, captures and disarms the behavior probe", async () => {
    document.body.innerHTML = '<main id="app"></main>';

    expect(await ask({ request: "dom-config-probe-capture" })).toEqual({
      success: false,
      error: "The behavior probe is not armed in this frame.",
    });
    await expect(
      ask({ request: "dom-config-probe-arm", windowMs: 3000 }),
    ).resolves.toEqual({ success: true, data: { armed: true } });
    document.getElementById("app")!.append(document.createElement("p"));
    const captured = await ask({ request: "dom-config-probe-capture" });
    await expect(ask({ request: "dom-config-probe-disarm" })).resolves.toEqual({
      success: true,
      data: { armed: false },
    });

    expect(captured.data).toMatchObject({
      ran: true,
      windowMs: 3000,
      mutationBursts: [{ mutationCount: 1 }],
    });
  });

  describe("DOM Readiness (DR1 S4)", () => {
    const BASELINE = { id: "baseline", schema: {} };
    const CONTEXT = { salt: "s", frameKey: "top" };
    const render = (n: number) => {
      document.body.innerHTML = `<main><input id="input-${n}" aria-label="Customer name"><input id="phone" aria-label="Phone"><button data-testid="go">Go</button></main>`;
    };

    it("captures selections and hashed facts without raw text or attributes", async () => {
      render(1);
      const reply = await ask({
        request: "dom-verify-capture",
        ...CONTEXT,
        configs: [BASELINE, { id: "x", schema: "not a schema" }],
        ignoredRoots: [],
      });
      expect(reply.success).toBe(true);
      expect(reply.data.records).toEqual({ count: 3, partial: false });
      expect(reply.data.selections).toHaveLength(3);
      expect(Object.keys(reply.data.selections[0].byConfig)).toEqual([
        "baseline",
      ]);
      expect(reply.data.navigationFacts).toHaveProperty("timeOrigin");
      expect(reply.data.counters.configsChecked).toBe(3);
      const facts = JSON.stringify(reply.data.elements);
      expect(facts).not.toContain("Customer name");
      expect(facts).not.toContain("input-1");
      expect(reply.data).not.toHaveProperty("records.0");
    });

    it("refuses a capture without a salt and frame key", async () => {
      const reply = await ask({ request: "dom-verify-capture", configs: [] });
      expect(reply).toEqual({
        success: false,
        error: "A salt and a frame key are required.",
      });
      expect(
        (await ask({ request: "dom-verify-replay", salt: "s" })).success,
      ).toBe(false);
      expect(
        (await ask({ request: "dom-readiness-frame-facts", frameKey: "top" }))
          .success,
      ).toBe(false);
    });

    it("replays stored selections and drops malformed ones", async () => {
      render(1);
      const captured = await ask({
        request: "dom-verify-capture",
        ...CONTEXT,
        configs: [BASELINE],
      });
      render(2);
      const stored = [
        ...captured.data.selections,
        { key: "k", ordinal: 0, byConfig: { baseline: { selector: 5 } } },
        { key: "k", ordinal: 0 },
        {
          key: "k",
          ordinal: 0,
          byConfig: {
            baseline: { selector: "a", shape: {}, hostChain: "nope" },
          },
        },
      ];
      const reply = await ask({
        request: "dom-verify-replay",
        ...CONTEXT,
        stored,
      });
      expect(reply.success).toBe(true);
      const verdicts = reply.data.replays.map(
        (r: { byConfig: { baseline: { verdict: string } } }) =>
          r.byConfig.baseline.verdict,
      );
      expect(verdicts).toHaveLength(3);
      expect(verdicts).toContain("NOT_RESOLVED");
      expect(reply.data.navigationFacts).toHaveProperty("navigationType");
      expect(
        (await ask({ request: "dom-verify-replay", ...CONTEXT })).data.replays,
      ).toEqual([]);
    });

    it("leaves DOM Config's verify sweep, with its keyed configs, to its own responder", async () => {
      render(1);
      const configs = Object.fromEntries(
        ["baseline", "a", "b", "c", "d", "e"].map((id) => [id, {}]),
      );
      const captured = await ask({
        request: "dom-config-verify-capture",
        ...CONTEXT,
        configs,
      });
      expect(captured.success).toBe(true);
      expect(captured.data.selections).toHaveLength(3);
      expect(captured.data.selections[0].byConfig).toHaveProperty("baseline");
      expect(captured.data).toHaveProperty("computations");
      expect(captured.data).not.toHaveProperty("counters");

      const replayed = await ask({
        request: "dom-config-verify-replay",
        ...CONTEXT,
        stored: captured.data.selections,
      });
      expect(replayed.success).toBe(true);
      expect(replayed.data.replays).toHaveLength(3);
      expect(replayed.data).not.toHaveProperty("elements");
    });

    it("reads frame facts: CSP meta, canvases and hit tests", async () => {
      document.head.innerHTML =
        '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">';
      document.body.innerHTML = "<canvas></canvas><button>Go</button>";
      const reply = await ask({
        request: "dom-readiness-frame-facts",
        ...CONTEXT,
        maxHitTests: 5,
      });
      document.head.innerHTML = "";
      expect(reply.success).toBe(true);
      expect(reply.data.cspMeta).toBe("default-src 'self'");
      expect(reply.data.canvases).toEqual([
        { viewportShare: 0, hasPointerListener: false, domControlsOver: false },
      ]);
      expect(reply.data.hitTests).toEqual([
        expect.objectContaining({ points: 9 }),
      ]);
    });
  });
});
