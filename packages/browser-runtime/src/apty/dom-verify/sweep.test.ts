// @vitest-environment jsdom
import {
  type CapturedElementSelections,
  captureSelections,
  collectElementRecords,
  collectSafeNavigationCandidates,
  compileDomConfig,
  type DomConfigSchema,
  domConfigSchema,
  isSafeNavigationCandidate,
  locateDomPath,
  replaySelections,
  safeNavigationCandidateFor,
} from "@apty/dom-snapshot";
import { beforeEach, describe, expect, it } from "vitest";
import type { Rule } from "../dom-config/types";
import { driftBaseline, runDriftCheck } from "./drift";
import {
  isCheckableSelector,
  keepableClickPath,
  keepableUrl,
  selectorValues,
} from "./keepable";
import { withVerification } from "./report";
import {
  type ClickPath,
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
  /** The URL each visit loaded. */
  urls: string[];
  /** The DOM path of every element a replayed click reached. */
  clicks: string[];
  requests: string[];
}

/**
 * One frame whose document is rendered again on every visit: `fresh`
 * false keeps its timeOrigin, as a same-document navigation does. `wire`
 * runs after each render, as the page's own scripts would. A click goes
 * through the frame's own checks (one element at the path, still a safe
 * control with the same identity); the fingerprint is the heading.
 */
function world(
  render: (visit: number) => string,
  {
    fresh = true,
    wire,
  }: { fresh?: boolean; wire?: (visit: number) => void } = {},
): World {
  let visit = 0;
  let timeOrigin = 1000;
  const frameIds: number[] = [];
  const urls: string[] = [];
  const clicks: string[] = [];
  const requests: string[] = [];
  document.body.innerHTML = render(0);
  wire?.(0);
  const facts = () => ({ timeOrigin, navigationType: "reload" });
  return {
    visits: () => visit,
    frameIds,
    urls,
    clicks,
    requests,
    deps: {
      async visit(state) {
        visit++;
        urls.push(state.url ?? "");
        if (fresh) timeOrigin++;
        document.body.innerHTML = render(visit);
        wire?.(visit);
      },
      async frames() {
        return [{ frameId: 100 + visit, frameKey: "top" }];
      },
      async click(step, salt) {
        if (step.frameKey !== "top") {
          return { clicked: false, reason: "frame-not-found" };
        }
        const located = locateDomPath(document, step.domPath);
        if (!located.element) return { clicked: false, reason: located.reason };
        const candidate = safeNavigationCandidateFor(
          located.element,
          document,
          { salt },
        );
        if (!candidate || !isSafeNavigationCandidate(candidate)) {
          return { clicked: false, reason: "unsafe" };
        }
        if (candidate.targetId !== step.targetId) {
          return { clicked: false, reason: "different control" };
        }
        (located.element as HTMLElement).click();
        clicks.push(step.domPath);
        return { clicked: true };
      },
      async fingerprint() {
        return document.querySelector("h1")?.textContent ?? null;
      },
      async send<T>(
        frameId: number,
        request: string,
        payload: Record<string, unknown>,
      ) {
        frameIds.push(frameId);
        requests.push(request);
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

  it("does not visit a state with neither a URL nor a click path, and labels candidates past the config budget", async () => {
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
      reason: "no-path",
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

/** Home with a Reports menu item; only clicking it shows the reports screen. */
const homeWithMenu =
  (menuClass: (visit: number) => string = () => "") =>
  (visit: number) =>
    `
  <nav role="menu" aria-label="Sections">
    <div role="menuitem" class="${menuClass(visit)}">Reports</div>
  </nav>
  <main id="view"><h1>Home</h1></main>`;

const reportsView = (visit: number) => `<h1>Reports</h1>
  <button id="save-${loadId(visit, 0)}" name="save">Save</button>
  <button id="draft-${loadId(visit, 4)}" name="draft">Draft</button>`;

function openReportsOnClick(view: (visit: number) => string = reportsView) {
  return (visit: number) => {
    document
      .querySelector('[role="menuitem"]')
      ?.addEventListener("click", () => {
        document.getElementById("view")!.innerHTML = view(visit);
      });
  };
}

const CRAWL_SALT = "crawl-salt";
const HOME_URL = "https://app.test/#/home";

/** The path the crawl would record to the reports screen, from the page as it is now. */
function reportsPath(): ClickPath {
  const [menu] = collectSafeNavigationCandidates(document, {
    salt: CRAWL_SALT,
  });
  return {
    startUrl: HOME_URL,
    startFingerprint: "Home",
    salt: CRAWL_SALT,
    steps: [
      {
        frameKey: "top",
        domPath: menu!.domPath,
        targetId: menu!.targetId,
        fingerprint: "Reports",
      },
    ],
  };
}

const forReports = (r: Rule): Rule => ({ ...r, pages: ["reports"] });

describe("states only a click reaches", () => {
  it("loads the path's start fresh, replays the click and confirms the state on both visits, then verifies the rules", async () => {
    const w = world(homeWithMenu(), { wire: openReportsOnClick() });
    const reports = {
      stateKey: "reports",
      url: null,
      clickPath: reportsPath(),
    };
    const result = await runVerifySweep(w.deps, {
      candidates: [forReports(IGNORE_LOAD_IDS)],
      baseline: domConfigSchema(),
      states: [reports],
      salt: "s1",
    });
    expect(result.states[0]).toMatchObject({
      stateKey: "reports",
      status: "verified",
      partial: false,
    });
    expect(result.states[0]!.elements).toBeGreaterThan(0);
    expect(result.selection.rules[0]).toMatchObject({
      ruleId: "r-ids",
      status: "accepted",
      states: ["reports"],
    });
    expect(w.urls).toEqual([HOME_URL, HOME_URL]);
    expect(w.clicks).toHaveLength(2);
    expect(result.configured.map((frame) => frame.stateKey)).toEqual([
      "reports",
    ]);
  });

  it("never clicks a control on the path that now looks destructive, and leaves the state not verified", async () => {
    const w = world(
      homeWithMenu((visit) => (visit === 0 ? "" : "delete-all")),
      { wire: openReportsOnClick() },
    );
    const result = await runVerifySweep(w.deps, {
      candidates: [forReports(IGNORE_LOAD_IDS)],
      baseline: domConfigSchema(),
      states: [{ stateKey: "reports", url: null, clickPath: reportsPath() }],
      salt: "s1",
    });
    expect(w.clicks).toEqual([]);
    expect(result.states[0]).toMatchObject({
      status: "unreachable",
      reason: "click-path-failed",
      detail: "step 1: unsafe",
      elements: 0,
    });
    expect(w.requests).not.toContain(VERIFY_CAPTURE_REQUEST);
    expect(result.selection.rules[0]).toMatchObject({
      status: "not-verified",
    });
    const report = withVerification(
      {
        rules: [forReports(IGNORE_LOAD_IDS)],
        partialSelectors: [],
      } as unknown as Parameters<typeof withVerification>[0],
      result,
    );
    expect(report.verification!.states).toEqual([
      expect.objectContaining({
        status: "unreachable",
        reason: "click-path-failed",
        detail: "step 1: unsafe",
      }),
    ]);
  });

  it("stops at a step whose control is gone, and does not click the steps after it", async () => {
    const w = world(
      (visit) =>
        visit === 0 ? homeWithMenu()(0) : "<main><h1>Home</h1></main>",
      { wire: openReportsOnClick() },
    );
    const path = reportsPath();
    const twoSteps: ClickPath = {
      ...path,
      steps: [path.steps[0]!, { ...path.steps[0]!, fingerprint: "Detail" }],
    };
    const result = await runVerifySweep(w.deps, {
      candidates: [],
      baseline: domConfigSchema(),
      states: [{ stateKey: "detail", url: null, clickPath: twoSteps }],
      salt: "s1",
    });
    expect(result.states[0]).toMatchObject({
      status: "unreachable",
      reason: "click-path-failed",
      detail: "step 1: not-found",
    });
    expect(w.clicks).toEqual([]);
  });

  it("says the state was not confirmed when the click leads to another screen", async () => {
    const w = world(homeWithMenu(), {
      wire: openReportsOnClick(() => "<h1>Settings</h1>"),
    });
    const result = await runVerifySweep(w.deps, {
      candidates: [],
      baseline: domConfigSchema(),
      states: [{ stateKey: "reports", url: null, clickPath: reportsPath() }],
      salt: "s1",
    });
    expect(result.states[0]).toMatchObject({
      status: "unreachable",
      reason: "state-not-confirmed",
    });
    expect(w.requests).not.toContain(VERIFY_CAPTURE_REQUEST);
  });

  it("does not click when the start no longer shows the state the path starts from", async () => {
    const w = world(
      (visit) =>
        visit === 0
          ? homeWithMenu()(0)
          : homeWithMenu()(visit).replace("Home", "Sign in"),
      { wire: openReportsOnClick() },
    );
    const result = await runVerifySweep(w.deps, {
      candidates: [],
      baseline: domConfigSchema(),
      states: [{ stateKey: "reports", url: null, clickPath: reportsPath() }],
      salt: "s1",
    });
    expect(result.states[0]).toMatchObject({
      reason: "click-path-failed",
      detail: "start",
    });
    expect(w.clicks).toEqual([]);
  });

  it("keeps a rule that changed nothing not verified while none of its pages gave verdicts", async () => {
    const w = world(ordersPage);
    const noEffect = rule("r-none", "data-nothing", "^x$");
    const result = await runVerifySweep(w.deps, {
      candidates: [
        { ...noEffect, id: "r-none-orders" },
        { ...noEffect, id: "r-none-dialog", pages: ["dialog"] },
      ],
      baseline: domConfigSchema(),
      states: [STATE, { stateKey: "dialog", url: null }],
      salt: "s1",
    });
    const byId = Object.fromEntries(
      result.selection.rules.map((r) => [r.ruleId, [r.status, r.reason]]),
    );
    expect(byId).toEqual({
      "r-none-orders": ["rejected", "no-effect"],
      "r-none-dialog": ["not-verified", "states-not-verified"],
    });
    expect(result.states[1]).toMatchObject({
      status: "unreachable",
      reason: "no-path",
    });
  });
});

describe("pages added by hand", () => {
  const manual = (fingerprint: string, url: string | null = STATE.url) => ({
    stateKey: "dialog",
    url,
    fingerprint,
    origin: "manual" as const,
  });

  it("verifies a page whose URL, loaded fresh, shows the state captured", async () => {
    const w = world(ordersPage);
    const result = await runVerifySweep(w.deps, {
      candidates: [{ ...IGNORE_LOAD_IDS, pages: ["dialog"] }],
      baseline: domConfigSchema(),
      states: [manual("Orders")],
      salt: "s1",
    });
    expect(result.states[0]).toMatchObject({ status: "verified" });
    expect(result.selection.rules[0]).toMatchObject({ status: "accepted" });
  });

  it("needs the SE's steps when a fresh load shows another state, or there is no URL to load", async () => {
    const w = world(ordersPage);
    const result = await runVerifySweep(w.deps, {
      candidates: [IGNORE_LOAD_IDS],
      baseline: domConfigSchema(),
      states: [
        manual("Edit order"),
        { ...manual("Orders", null), stateKey: "record" },
      ],
      salt: "s1",
    });
    expect(result.states.map((s) => [s.status, s.reason])).toEqual([
      ["unreachable", "needs-se-steps"],
      ["unreachable", "needs-se-steps"],
    ]);
    expect(w.urls).toEqual([STATE.url]);
    expect(w.requests).not.toContain(VERIFY_CAPTURE_REQUEST);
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

  it("replays a click-only state's kept path on the release, and never clicks a control that now looks destructive", async () => {
    const a = world(homeWithMenu(), { wire: openReportsOnClick() });
    const reports = {
      stateKey: "reports",
      url: null,
      clickPath: reportsPath(),
    };
    const sweep = await runVerifySweep(a.deps, {
      candidates: [],
      baseline: domConfigSchema(),
      states: [reports],
      salt: "s1",
    });
    const baseline = driftBaseline(sweep.configured, [reports], "s1");
    expect(baseline.states[0]).toMatchObject({
      url: null,
      clickPath: reports.clickPath,
    });

    const same = world(homeWithMenu(), { wire: openReportsOnClick() });
    const unchanged = await runDriftCheck(same.deps, baseline);
    expect(unchanged.states[0]).toMatchObject({ status: "checked" });
    expect(unchanged.states[0]!.checked).toBeGreaterThan(0);
    expect(same.clicks).toHaveLength(1);

    const destructive = world(
      homeWithMenu(() => "remove-reports"),
      {
        wire: openReportsOnClick(),
      },
    );
    const refused = await runDriftCheck(destructive.deps, baseline);
    expect(refused.states[0]).toMatchObject({
      status: "failed",
      reason: "click-path-failed",
      checked: 0,
    });
    expect(destructive.clicks).toEqual([]);
  });

  it("keeps a click path only when its start URL and frame keys may be kept", () => {
    const path = (startUrl: string, frameKey = "top"): ClickPath => ({
      startUrl,
      startFingerprint: "Home",
      salt: CRAWL_SALT,
      steps: [
        {
          frameKey,
          domPath: "html:nth-of-type(1) > body:nth-of-type(1)",
          targetId: "t1",
          fingerprint: "Reports",
        },
      ],
    });
    expect(keepableClickPath(path(HOME_URL))).toEqual(path(HOME_URL));
    expect(
      keepableClickPath(path("https://app.test/patients/1234567/chart")),
    ).toBeNull();
    expect(
      keepableClickPath(path(HOME_URL, "frame:/patients/1234567")),
    ).toBeNull();
    const baseline = driftBaseline(
      [],
      [
        {
          stateKey: "record",
          url: null,
          clickPath: path("https://app.test/patients/1234567/chart"),
        },
      ],
      "s1",
    );
    expect(baseline.states[0]!.clickPath).toBeUndefined();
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
