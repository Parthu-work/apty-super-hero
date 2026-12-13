import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  domConfigSchema,
  type RuleNode,
} from "./apty-engine/dom-config-schema.js";
import { mergeDomConfig } from "./apty-engine/merge.js";
import {
  captureReadinessFrame,
  countClosedShadowTargets,
  type ReadinessFrameConfig,
  readReadinessFrameFacts,
  replayReadinessFrame,
  toDomConfigSchema,
  toReadinessFrameConfigs,
} from "./readiness-frame.js";

const SALT = "salt-1";
const FRAME = "top";
const OPTIONS = { salt: SALT, frameKey: FRAME };

const IGNORE_INPUT_IDS: RuleNode = {
  type: "condition",
  operator: "regex",
  left: { kind: "var", source: "attribute", key: "id" },
  right: { kind: "literal", value: "^input-\\d+$" },
};

const BASELINE: ReadinessFrameConfig = {
  id: "baseline",
  schema: domConfigSchema(),
};

function proposal(): ReadinessFrameConfig {
  const overrides = domConfigSchema({
    ignoreElementSelectionConditions: IGNORE_INPUT_IDS,
  });
  return {
    id: "configured",
    schema: mergeDomConfig(BASELINE.schema, overrides),
    overrides,
  };
}

function renderForm(counter: number) {
  document.body.innerHTML = `
    <main>
      <h1>Accounts</h1>
      <input id="input-${counter}" aria-label="Account name">
      <input id="phone" aria-label="Phone">
      <button type="button" data-testid="save" id="save" name="save">Save</button>
      <a href="/help">Help with accounts</a>
    </main>`;
}

beforeEach(() => {
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (globalThis as { chrome?: unknown }).chrome;
});

describe("toDomConfigSchema", () => {
  it("rejects what is not an object", () => {
    expect(toDomConfigSchema(null)).toBeNull();
    expect(toDomConfigSchema([1])).toBeNull();
    expect(toDomConfigSchema("x")).toBeNull();
  });

  it("keeps fields of the right type and defaults the rest", () => {
    const schema = toDomConfigSchema({
      attributePriority: ["data-qa"],
      partialSelectorAttributes: "id",
      ignoreElementSelectionConditions: IGNORE_INPUT_IDS,
      ignoreDomChangeConditions: { type: "bogus" },
      partialSelectorsFunction: "fn",
      partialSelectorsConditions: [
        {
          type: "IF",
          category: "ATTRIBUTE",
          key: "id",
          relation: "pattern",
          value: ["^a"],
        },
      ],
      domDebounceTime: Number.NaN,
      maxZIndex: 10,
      enableShadowDOMSupport: true,
      frameSelectorTagOnly: true,
    });
    expect(schema).toMatchObject({
      attributePriority: ["data-qa"],
      partialSelectorAttributes: [],
      ignoreElementSelectionConditions: IGNORE_INPUT_IDS,
      ignoreDomChangeConditions: null,
      partialSelectorsFunction: "fn",
      domDebounceTime: null,
      maxZIndex: 10,
      enableShadowDOMSupport: true,
      frameSelectorTagOnly: true,
    });
    expect(schema?.partialSelectorsConditions).toHaveLength(1);
    expect(
      toDomConfigSchema({ enableShadowDOMSupport: null })
        ?.enableShadowDOMSupport,
    ).toBeNull();
    expect(
      toDomConfigSchema({ partialSelectorsConditions: [{ key: 1 }] })
        ?.partialSelectorsConditions,
    ).toEqual([]);
  });
});

describe("toReadinessFrameConfigs", () => {
  it("keeps valid configs in order, once per id, up to the cap", () => {
    const configs = toReadinessFrameConfigs(
      [
        { id: "baseline", schema: {} },
        { id: "", schema: {} },
        { id: "bad", schema: null },
        { id: "baseline", schema: { attributePriority: ["x"] } },
        {
          id: "configured",
          schema: {},
          overrides: { attributePriority: ["x"] },
        },
        { id: "third", schema: {} },
      ],
      2,
    );
    expect(configs.map((c) => c.id)).toEqual(["baseline", "configured"]);
    expect(configs[1]?.overrides?.attributePriority).toEqual(["x"]);
    expect(toReadinessFrameConfigs("nope")).toEqual([]);
  });
});

describe("captureReadinessFrame", () => {
  it("captures under each config without letting raw text or values out", () => {
    renderForm(7);
    const result = captureReadinessFrame(
      document,
      [BASELINE, proposal()],
      OPTIONS,
    );
    expect(result.records).toEqual({ count: 4, partial: false });
    expect(result.selections).toHaveLength(4);
    const input = result.selections.find((s) =>
      s.byConfig.baseline?.selector.includes("input-"),
    );
    expect(input?.byConfig.baseline?.selector).toContain("input-7");
    expect(input?.byConfig.configured?.selector).not.toContain("input-7");
    // The proposal only touches one input's id: the other three keep the Baseline's selection.
    expect(result.counters.configsChecked).toBe(5);
    expect(result.counters.selectorComputations).toBe(5);
    expect(result.counters.elementsWalked).toBeGreaterThan(3);
    expect(result.selfReplays.map((r) => r.byConfig.baseline?.verdict)).toEqual(
      Array(4).fill("DIRECT_STABLE"),
    );

    const save = result.elements.find((e) => e.testAttribute !== "");
    expect(save).toMatchObject({
      importance: "control",
      visible: true,
      qualityName: true,
      shadow: "none",
    });
    expect(save?.idHash).toMatch(/^[0-9a-z]+$/);
    expect(save?.nameHash).not.toBe(save?.idHash);
    const facts = JSON.stringify(result.elements);
    expect(facts).not.toContain("Account name");
    expect(facts).not.toContain("save");
    expect(result.navigationFacts.timeOrigin).toBeGreaterThan(0);
    expect(result.compileIssues).toEqual({});
  });

  it("reports a config the compiler cannot fully interpret", () => {
    renderForm(1);
    const result = captureReadinessFrame(
      document,
      [
        {
          id: "baseline",
          schema: domConfigSchema({ screenTokenFunction: "f" }),
        },
      ],
      OPTIONS,
    );
    expect(result.compileIssues.baseline).toEqual([
      "screenTokenFunction:uninterpretable-function",
    ]);
  });

  it("captures nothing without a config, and is partial past the element cap", () => {
    renderForm(1);
    expect(captureReadinessFrame(document, [], OPTIONS).selections).toEqual([]);
    const capped = captureReadinessFrame(document, [BASELINE], {
      ...OPTIONS,
      maxElements: 1,
    });
    expect(capped.partial).toBe(true);
    expect(capped.selections).toHaveLength(1);
  });
});

describe("replayReadinessFrame", () => {
  it("judges stored selections on a re-rendered document", () => {
    renderForm(7);
    const stored = captureReadinessFrame(
      document,
      [BASELINE, proposal()],
      OPTIONS,
    ).selections;
    renderForm(8);
    document.querySelector("a")?.remove();
    const result = replayReadinessFrame(document, stored, OPTIONS);
    const verdicts = result.replays.map((r) => ({
      baseline: r.byConfig.baseline?.verdict,
      configured: r.byConfig.configured?.verdict,
    }));
    expect(verdicts).toContainEqual({
      baseline: "NOT_RESOLVED",
      configured: "DIRECT_STABLE",
    });
    expect(verdicts).toContainEqual({
      baseline: "ABSENT",
      configured: undefined,
    });
    expect(result.elements).toHaveLength(3);
    expect(result.plays).toBeGreaterThan(0);
    expect(result.partial).toBe(false);
  });
});

describe("countClosedShadowTargets", () => {
  it("counts interactive elements inside closed roots the content script can open", () => {
    document.body.innerHTML = "<c-form></c-form><c-open></c-open>";
    const closedHost = document.querySelector("c-form")!;
    const closed = closedHost.attachShadow({ mode: "closed" });
    closed.innerHTML =
      "<input aria-label='Name'><button>Save</button><span></span>";
    const inner = document.createElement("c-inner");
    closed.append(inner);
    const nested = inner.attachShadow({ mode: "open" });
    nested.innerHTML = "<button>Inner</button>";
    document.querySelector("c-open")!.attachShadow({ mode: "open" }).innerHTML =
      "<button>Open</button>";

    expect(countClosedShadowTargets(document)).toBe(0);
    (globalThis as { chrome?: unknown }).chrome = {
      dom: {
        openOrClosedShadowRoot: (element: Element) =>
          element === closedHost ? closed : element.shadowRoot,
      },
    };
    expect(countClosedShadowTargets(document)).toBe(3);
  });
});

describe("readReadinessFrameFacts", () => {
  function rect(left: number, top: number, width: number, height: number) {
    return new DOMRect(left, top, width, height);
  }

  it("reads the CSP meta policy, canvases and bounded hit tests", () => {
    document.head.innerHTML =
      "<meta http-equiv='Content-Security-Policy' content=\"script-src 'self'\">";
    document.body.innerHTML = `
      <canvas id="board"></canvas>
      <canvas id="small"></canvas>
      <button id="a">One</button><button id="b">Two</button>`;
    const board = document.getElementById("board")!;
    const small = document.getElementById("small")!;
    const a = document.getElementById("a")!;
    const b = document.getElementById("b")!;
    vi.spyOn(board, "getBoundingClientRect").mockReturnValue(
      rect(0, 0, 1024, 384),
    );
    vi.spyOn(small, "getBoundingClientRect").mockReturnValue(
      rect(900, 700, 50, 50),
    );
    vi.spyOn(a, "getBoundingClientRect").mockReturnValue(rect(10, 10, 80, 20));
    vi.spyOn(b, "getBoundingClientRect").mockReturnValue(rect(10, 500, 80, 20));
    (board as HTMLCanvasElement).onclick = () => undefined;
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    document.elementsFromPoint = (x: number, y: number) =>
      y < 100 ? [a] : x > 0 ? [board] : [];

    const facts = readReadinessFrameFacts(document, {
      ...OPTIONS,
      maxHitTests: 1,
      clickListenerProbe: (element) => element === small,
    });
    expect(facts.cspMeta).toBe("script-src 'self'");
    expect(facts.canvases).toEqual([
      { viewportShare: 0.5, hasPointerListener: true, domControlsOver: true },
      {
        viewportShare: 0.003,
        hasPointerListener: true,
        domControlsOver: false,
      },
    ]);
    expect(facts.hitTests).toEqual([
      expect.objectContaining({ points: 9, reached: 9 }),
    ]);
    expect(facts.hitTestsPartial).toBe(true);
    expect(scroll).toHaveBeenCalledWith({ block: "center", inline: "nearest" });
    // @ts-expect-error jsdom has no scrollIntoView; the test added it.
    delete Element.prototype.scrollIntoView;
  });

  it("has no CSP without a meta policy", () => {
    document.head.innerHTML = "<meta http-equiv='refresh' content='5'>";
    expect(readReadinessFrameFacts(document, OPTIONS).cspMeta).toBeNull();
  });
});
