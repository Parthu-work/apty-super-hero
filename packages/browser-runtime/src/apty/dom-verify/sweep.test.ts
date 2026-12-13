// @vitest-environment jsdom
import {
  type CapturedElementSelections,
  captureSelections,
  collectElementRecords,
  compileDomConfig,
  type DomConfigSchema,
  domConfigSchema,
  replaySelections,
} from "@apty/dom-snapshot";
import { beforeEach, describe, expect, it } from "vitest";
import type { Rule } from "../dom-config/types";
import {
  driftBaseline,
  isCheckableSelector,
  keepableUrl,
  runDriftCheck,
  selectorValues,
} from "./drift";
import { withVerification } from "./report";
import {
  runVerifySweep,
  type SweepDeps,
  VERIFY_CAPTURE_REQUEST,
  VERIFY_REPLAY_REQUEST,
} from "./sweep";

function rule(id: string, attribute: string, value: string): Rule {
  return {
    id,
    target: attribute === "id" ? "id" : "attribute-value",
    conditions: [
      { category: "Attribute Value", attribute, operator: "Regex", value },
    ],
    evidence: "observed_change",
    confidence: "set-diff",
    reason: "",
    pages: ["orders"],
    coveredValueCount: 1,
    exampleValues: [],
    group: "main",
  };
}

const IGNORE_LOAD_IDS = rule("r-ids", "id", "^save-[a-z]+$");
const IGNORE_TEST_IDS = rule("r-testids", "data-testid", "^.*$");

interface World {
  deps: SweepDeps;
  visits: () => number;
  frameIds: number[];
}

/**
 * One frame whose document is rendered again on every visit: `fresh`
 * false keeps its timeOrigin, as a same-document navigation does.
 */
function world(
  render: (visit: number) => string,
  { fresh = true }: { fresh?: boolean } = {},
): World {
  let visit = 0;
  let timeOrigin = 1000;
  const frameIds: number[] = [];
  document.body.innerHTML = render(0);
  const facts = () => ({ timeOrigin, navigationType: "reload" });
  return {
    visits: () => visit,
    frameIds,
    deps: {
      async visit() {
        visit++;
        if (fresh) timeOrigin++;
        document.body.innerHTML = render(visit);
      },
      async frames() {
        return [{ frameId: 100 + visit, frameKey: "top" }];
      },
      async send<T>(
        frameId: number,
        request: string,
        payload: Record<string, unknown>,
      ) {
        frameIds.push(frameId);
        if (frameId !== 100 + visit) {
          return { success: false, error: "stale frameId" };
        }
        const salt = payload.salt as string;
        const frameKey = payload.frameKey as string;
        if (request === VERIFY_CAPTURE_REQUEST) {
          const configs = Object.entries(
            payload.configs as Record<string, DomConfigSchema>,
          ).map(([id, schema]) => ({
            id,
            config: compileDomConfig(schema).desConfig,
          }));
          const { records } = collectElementRecords(document, {
            salt,
            frameKey,
          });
          const result = captureSelections(document, configs, records, {
            salt,
            frameKey,
          });
          return {
            success: true,
            data: {
              ...result,
              closedShadowSuspects: 0,
              navigationFacts: facts(),
            } as T,
          };
        }
        if (request === VERIFY_REPLAY_REQUEST) {
          const result = replaySelections(
            document,
            payload.stored as CapturedElementSelections[],
            { salt, frameKey },
          );
          return {
            success: true,
            data: { ...result, navigationFacts: facts() } as T,
          };
        }
        return { success: false, error: "unknown request" };
      },
    },
  };
}

/** Ids 5.x's own default does not ignore: no digits. */
const LOAD_IDS = ["qx", "zk", "mw", "pt", "rb", "hn", "dv", "gc"];

const loadId = (visit: number, offset: number) =>
  LOAD_IDS[(visit + offset) % LOAD_IDS.length];

/**
 * Two buttons with per-load ids, so 5.x cannot select by `button[id]` alone
 * and writes the changing value into the baseline selector.
 */
const ordersPage = (visit: number) => `
  <main>
    <h1>Orders</h1>
    <button id="save-${loadId(visit, 0)}" name="save">Save</button>
    <button id="draft-${loadId(visit, 4)}" name="draft">Draft</button>
    <button data-testid="cancel-order">Cancel</button>
    <a href="#/orders/new" class="css-${visit}abc12">New order</a>
  </main>`;

const STATE = { stateKey: "orders", url: "https://app.test/#/orders" };

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("runVerifySweep", () => {
  it("accepts the rule that rescues the per-load id, rejects the one that only weakens the test id, and checks the accepted set together", async () => {
    const w = world(ordersPage);
    const result = await runVerifySweep(w.deps, {
      candidates: [IGNORE_LOAD_IDS, IGNORE_TEST_IDS],
      baseline: domConfigSchema(),
      states: [STATE],
      salt: "s1",
    });
    const byId = Object.fromEntries(
      result.selection.rules.map((r) => [r.ruleId, r]),
    );
    expect(byId["r-ids"]).toMatchObject({
      status: "accepted",
      harmed: 0,
      states: ["orders"],
    });
    expect(byId["r-ids"]!.rescued).toBeGreaterThan(0);
    expect(byId["r-testids"]).toMatchObject({ status: "rejected" });
    expect(result.selection.accepted).toEqual(["r-ids"]);
    expect(result.selection.combined.settled).toBe(true);
    // B, B+k ×2, B+K* in pass 1; B and B+{r-ids} in the combined pass.
    expect(result.counters.configsCheckedPerState).toEqual({ orders: 6 });
    expect(w.visits()).toBe(4);
    expect(result.states[0]).toMatchObject({
      status: "verified",
      partial: false,
    });
    expect(result.partial).toBe(false);
  });

  it("addresses every message to the frame that carries the key after the last visit", async () => {
    const w = world(ordersPage);
    await runVerifySweep(w.deps, {
      candidates: [IGNORE_LOAD_IDS],
      baseline: domConfigSchema(),
      states: [STATE],
      salt: "s1",
    });
    expect(w.frameIds).toEqual([100, 101, 102]);
  });

  it("takes no evidence from a visit that kept the document (repeat), and leaves every rule not verified", async () => {
    const w = world(ordersPage, { fresh: false });
    const result = await runVerifySweep(w.deps, {
      candidates: [IGNORE_LOAD_IDS],
      baseline: domConfigSchema(),
      states: [STATE],
      salt: "s1",
    });
    expect(result.states[0]).toMatchObject({
      status: "repeat",
      reason: "same-document",
    });
    expect(result.selection.rules).toEqual([
      expect.objectContaining({
        ruleId: "r-ids",
        status: "not-verified",
        reason: "no-fresh-state",
      }),
    ]);
  });

  it("does not visit a state only a click reaches, and labels candidates past the config budget", async () => {
    const w = world(ordersPage);
    const result = await runVerifySweep(w.deps, {
      candidates: [IGNORE_LOAD_IDS, IGNORE_TEST_IDS],
      baseline: domConfigSchema(),
      states: [STATE, { stateKey: "dialog", url: null }],
      salt: "s1",
      maxConfigsPerState: 3,
    });
    expect(result.states[1]).toMatchObject({
      stateKey: "dialog",
      status: "unreachable",
      configsChecked: 0,
    });
    expect(
      result.selection.rules.find((r) => r.ruleId === "r-testids"),
    ).toMatchObject({ status: "not-verified", reason: "budget" });
    expect(result.partial).toBe(true);
  });

  it("puts each rule's verification on the report", async () => {
    const w = world(ordersPage);
    const result = await runVerifySweep(w.deps, {
      candidates: [IGNORE_LOAD_IDS],
      baseline: domConfigSchema(),
      states: [STATE],
      salt: "s1",
    });
    const report = withVerification(
      {
        rules: [IGNORE_LOAD_IDS],
        partialSelectors: [],
      } as unknown as Parameters<typeof withVerification>[0],
      result,
    );
    expect(report.rules[0]!.verification).toMatchObject({
      status: "accepted",
      harmed: 0,
      states: ["orders"],
    });
    expect(report.verification).toMatchObject({
      status: "complete",
      accepted: 1,
      states: [{ stateKey: "orders", status: "verified", configsChecked: 3 }],
    });
  });
});

describe("drift", () => {
  it("lists the class-anchored selection a rebuilt CSS-in-JS class breaks, and replays nothing it may not keep", async () => {
    const release = (hash: string) => () =>
      `
      <main>
        <h1>Orders</h1>
        <a href="#/orders/new" class="${hash}">New order</a>
        <button data-testid="save-order">Save</button>
        <button aria-label="Open drawer" class="${hash}">Menu</button>
        <button aria-label="Close drawer" class="${hash}">Menu</button>
      </main>`;
    const a = world(release("css-1a0hx3v"));
    const sweep = await runVerifySweep(a.deps, {
      candidates: [],
      baseline: domConfigSchema(),
      states: [STATE],
      salt: "s1",
    });
    const baseline = driftBaseline(sweep.configured, [STATE], "s1");
    const elements = baseline.states[0]!.frames[0]!.elements;
    expect(elements.map((e) => [e.tag, e.checkable])).toEqual([
      ["a", true],
      ["button", true],
      ["button", false],
      ["button", false],
    ]);
    expect(elements[0]!.selector).toBe("a.css-1a0hx3v");
    expect(elements[2]!.selector).toMatch(/^#h:/);

    const b = world(release("css-1s8o3zb"));
    const drift = await runDriftCheck(b.deps, baseline);
    expect(drift.states[0]).toMatchObject({
      stateKey: "orders",
      status: "checked",
      checked: 2,
      notCheckable: 2,
      absent: 0,
      breaking: [
        {
          tag: "a",
          role: "",
          selector: "a.css-1a0hx3v",
          verdict: "NOT_RESOLVED",
        },
      ],
    });
    expect(drift.breaking).toBe(1);
  });

  it("keeps a state URL only when nothing in it would be withheld", () => {
    expect(
      keepableUrl("https://app.test/react-mui/a/index.html#/orders/new"),
    ).toBe("https://app.test/react-mui/a/index.html#/orders/new");
    expect(keepableUrl("https://app.test/patients/1234567/chart")).toBeNull();
    expect(keepableUrl("https://app.test/visits?date=10/22/2026")).toBeNull();
    expect(keepableUrl("https://app.test/#/mail/jane@example.com")).toBeNull();
  });

  it("finds every value of a selector, quoted, id and class", () => {
    expect(
      selectorValues(
        'div#main > a.css-1a0hx3v[aria-label="Open drawer"]:nth-child(2)',
      ),
    ).toEqual(["Open drawer", "main", "css-1a0hx3v"]);
    expect(isCheckableSelector("button[data-testid]")).toBe(true);
    expect(isCheckableSelector('input[name="email"]')).toBe(true);
    expect(isCheckableSelector('a[href="/patients/1234567"]')).toBe(false);
  });
});
