import { domConfigSchema, mergeDomConfig } from "@apty/dom-snapshot";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addedOverrides,
  DOM_VERIFY_CAPTURE,
  DOM_VERIFY_REPLAY,
  handleDomVerifyMessage,
} from "./dom-verify-responder";

interface VerifyReply {
  success: boolean;
  error?: string;
  data: {
    selections: { byConfig: Record<string, { selector: string }> }[];
    navigationFacts: unknown;
    replays: { byConfig: Record<string, unknown> }[];
  };
}

function ask(message: Record<string, unknown>): Promise<VerifyReply> {
  return new Promise((resolve) => {
    const reply = (response: unknown) => resolve(response as VerifyReply);
    if (!handleDomVerifyMessage(message, reply)) reply(undefined);
  });
}

const BASELINE = domConfigSchema();
const IGNORE_SAVE_IDS = mergeDomConfig(
  BASELINE,
  domConfigSchema({
    ignoreElementSelectionConditions: {
      type: "condition",
      operator: "regex",
      left: { kind: "var", source: "attribute", key: "id" },
      right: { kind: "literal", value: "^save-[a-z]+$" },
    },
  }),
);

const render = (saveId: string, draftId: string) => {
  document.body.innerHTML = `
    <main>
      <button id="save-${saveId}" name="save">Save</button>
      <button id="draft-${draftId}" name="draft">Draft</button>
      <a href="#/new">New</a>
    </main>`;
};

const request = { salt: "s", frameKey: "top" };

beforeEach(() => render("qx", "pt"));

describe("handleDomVerifyMessage", () => {
  it("captures per config, skipping configs that cannot affect an element, and replays after a reload", async () => {
    const capture = await ask({
      ...request,
      request: DOM_VERIFY_CAPTURE,
      configs: { B: BASELINE, K: IGNORE_SAVE_IDS },
    });
    expect(capture.success).toBe(true);
    const { selections, navigationFacts } = capture.data;
    expect(navigationFacts).toEqual({
      timeOrigin: expect.any(Number),
      navigationType: expect.any(String),
    });
    const byText = selections.map((s) =>
      Object.fromEntries(
        Object.entries(s.byConfig).map(([id, v]) => [id, v.selector]),
      ),
    );
    expect(byText[0]).toEqual({
      B: 'button[id="save-qx"]',
      K: 'button[name="save"]',
    });
    expect(byText[2]).not.toHaveProperty("K");

    render("zk", "mw");
    const replay = await ask({
      ...request,
      request: DOM_VERIFY_REPLAY,
      stored: selections,
    });
    expect(replay.success).toBe(true);
    expect(replay.data.replays[0]?.byConfig).toMatchObject({
      B: { verdict: "NOT_RESOLVED" },
      K: { verdict: "DIRECT_STABLE" },
    });
  });

  it("refuses a request without salt or frame key, and leaves other messages alone", async () => {
    expect(await ask({ request: DOM_VERIFY_REPLAY, stored: [] })).toMatchObject(
      { success: false, error: expect.stringMatching(/salt/) },
    );
    expect(handleDomVerifyMessage({ request: "other" }, () => {})).toBe(false);
  });
});

describe("addedOverrides", () => {
  it("keeps only the fields a config changes over the Baseline", () => {
    const overrides = addedOverrides(IGNORE_SAVE_IDS, BASELINE);
    expect(overrides.ignoreElementSelectionConditions).toEqual(
      IGNORE_SAVE_IDS.ignoreElementSelectionConditions,
    );
    expect(overrides.attributePriority).toEqual([]);
    expect(addedOverrides(BASELINE, BASELINE)).toEqual(domConfigSchema());
  });

  it("carries the partial function with changed partial rows", () => {
    const rows = domConfigSchema({
      partialSelectorsFunction: "rows",
      partialSelectorsConditions: [
        {
          type: "IF",
          category: "ATTRIBUTE",
          key: "id",
          relation: "pattern",
          value: ["^w\\d+(.+)$"],
        },
      ],
    });
    const baseline = domConfigSchema({ partialSelectorsFunction: "rows" });
    expect(addedOverrides(rows, baseline).partialSelectorsFunction).toBe(
      "rows",
    );
  });
});
