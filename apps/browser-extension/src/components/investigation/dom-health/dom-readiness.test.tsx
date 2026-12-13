import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUseChatContext = vi.hoisted(() => vi.fn());
const mockUseCurrentTarget = vi.hoisted(() => vi.fn());
const mockRunDomHealthAudit = vi.hoisted(() => vi.fn());
const mockRunApplicationDomHealthAudit = vi.hoisted(() => vi.fn());

vi.mock("@apty/ui/components/chatbot", () => ({
  useChatContext: mockUseChatContext,
}));

vi.mock("../use-current-target", () => ({
  useCurrentTarget: mockUseCurrentTarget,
}));

vi.mock("../../shell/tool-page-shell", () => ({
  ToolPageShell: ({
    title,
    trailing,
    children,
    footer,
  }: {
    title: string;
    trailing?: ReactNode;
    children: ReactNode;
    footer?: ReactNode;
  }) => (
    <section aria-label={title}>
      {trailing}
      {children}
      {footer}
    </section>
  ),
}));

vi.mock("@apty/browser-runtime", () => ({
  runDomHealthAudit: mockRunDomHealthAudit,
  runApplicationDomHealthAudit: mockRunApplicationDomHealthAudit,
  startRouteProbe: vi.fn(),
  toShareableRouteProbeReport: vi.fn(),
  buildValidationBundle: () => ({ schema: "apty-dom-health-validation/1" }),
  resolveThresholds: () => ({}),
  chromeVersionFrom: () => null,
}));

import type {
  DomHealthAuditOutcome,
  DomReadinessOutcome,
  ReadinessDimensions,
  ReadinessGateResult,
  ReadinessScoreResult,
  RunType,
} from "@apty/browser-runtime";
import type { DomConfigReport } from "@apty/browser-runtime/apty/dom-config/index";
import { domConfigSchema } from "@apty/dom-snapshot";
import { navigationStore } from "../../../state/navigation-store";
import type { DomConfigState } from "../dom-config/dom-config-store";
import { createDomHealthStore, type DomHealthStore } from "../dom-health-store";
import { DomHealthPage } from "./dom-health-page";
import type { DomConfigSource } from "./readiness-proposal";

let store: DomHealthStore;

function domConfigHolding(
  report: DomConfigReport | null,
  baseline: Partial<
    Pick<DomConfigState, "tenantConfig" | "applicationType">
  > = {},
): DomConfigSource {
  const state = {
    report,
    ruleChoices: {},
    includeReview: false,
    includeRecordSpecific: false,
    tenantConfig: null,
    applicationType: null,
    ...baseline,
  } as unknown as DomConfigState;
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    setTenantConfig: vi.fn(),
    setApplicationType: vi.fn(),
  };
}

const NO_PROPOSAL = domConfigHolding(null);

const REPORT = {
  attributePriority: { value: "data-testid, name" },
  rules: [],
  ignoreEvents: { value: [] },
  partialSelectors: [],
  shadowDom: { basis: "default", value: false },
  debounce: { basis: "default", value: 0 },
  maxZIndex: { value: null },
} as unknown as DomConfigReport;

const metric = (
  value: number | null,
  numerator: number,
  denominator: number,
) => ({
  value,
  numerator,
  denominator,
  exclusions: {},
});

function dimensions(): ReadinessDimensions {
  return {
    D1: {
      ...metric(null, 0, 0),
      notMeasured: "no-independent-run",
      measuredPairs: 0,
      wrongTargetPairs: 0,
      wrongTargetStates: [],
    },
    D2: metric(80, 8, 10),
    D3: metric(90, 9, 10),
    D4: metric(100, 1, 1),
    D5: metric(70, 7, 10),
    D6: metric(50, 5, 10),
  };
}

function gate(
  id: ReadinessGateResult["id"],
  status: ReadinessGateResult["status"],
  count = 0,
): ReadinessGateResult {
  return {
    id,
    triggered: status === "triggered",
    status,
    evidence: { count },
    affectedStates: [],
  };
}

const measured = (...runTypes: RunType[]) => ({
  initial: false,
  "fresh-document": false,
  "sibling-record": false,
  "new-session": false,
  "next-build": false,
  "second-locale": false,
  repeat: false,
  ...Object.fromEntries(runTypes.map((runType) => [runType, true])),
});

function scoreResult(
  patch: Partial<ReadinessScoreResult> = {},
): ReadinessScoreResult {
  return {
    scoreModel: "dr1",
    configId: "baseline",
    score: 62,
    grade: "Fair",
    quickScan: false,
    evidenceState: "HEALTHY_EVIDENCE",
    analysedElements: 10,
    chromeDuplicatesRemoved: 0,
    dimensions: dimensions(),
    gates: [gate("G1", "clear"), gate("G2", "clear"), gate("G3", "unverified")],
    confidence: { level: "MEDIUM", uncapped: "MEDIUM", unmet: [], caps: [] },
    effort: {
      hours: 1,
      residualElements: 4,
      gatedStates: 1,
      minutesPerElement: 10,
      minutesPerGate: 20,
      perState: [],
    },
    runTypesMeasured: [],
    ...patch,
  } as ReadinessScoreResult;
}

function readinessOutcome(
  patch: Record<string, unknown> = {},
): DomReadinessOutcome {
  const baseline = scoreResult();
  return {
    available: true,
    scoreModel: "dr1",
    score: baseline.score,
    grade: baseline.grade,
    baseline,
    uplift: null,
    quickScan: false,
    deploymentMode: "extension",
    allowReload: true,
    baselineSource: "apty-default",
    proposalScored: false,
    runTypesMeasured: [
      {
        stateKey: "/patients/:id",
        measured: measured("initial", "fresh-document"),
      },
    ],
    counters: [],
    timings: { captureMs: 1, reloadMs: 1, totalMs: 2 },
    frames: { captured: 1, failed: 0 },
    reload: {
      runType: "fresh-document",
      readyMs: 10,
      replayErrors: { frameNotFound: 0, frameAmbiguous: 0, failed: 0 },
    },
    csp: { status: "unverified" },
    thresholds: [],
    calibration: { source: "synthetic", corpusVersion: "dr1-corpus-1" },
    compileIssues: [],
    ...patch,
  } as unknown as DomReadinessOutcome;
}

function pageWith(readiness?: DomReadinessOutcome): DomHealthAuditOutcome {
  return {
    available: true,
    auditId: "p",
    timestamp: Date.now(),
    score: 88,
    grade: "GOOD",
    confidence: "HIGH",
    coverage: {
      analysis: {
        candidatesFound: 10,
        candidatesAnalyzed: 10,
        capped: false,
        capReason: null,
      },
    },
    ...(readiness ? { readiness } : {}),
  } as unknown as DomHealthAuditOutcome;
}

async function checkWith(
  readiness: DomReadinessOutcome,
  domConfig: DomConfigSource = NO_PROPOSAL,
) {
  mockRunDomHealthAudit.mockResolvedValue(pageWith(readiness));
  render(
    <DomHealthPage store={store} readinessEnabled domConfig={domConfig} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Check this page" }));
  return screen.findByRole("region", { name: "DOM Readiness" });
}

beforeEach(() => {
  vi.clearAllMocks();
  store = createDomHealthStore();
  act(() => navigationStore.openPage("dom-health"));
  mockUseChatContext.mockReturnValue({ sessionId: "session-1" });
  mockUseCurrentTarget.mockReturnValue({
    tabId: 5,
    title: "Test App",
    hostname: "example.com",
    inspectable: true,
    detail: "Ready to inspect example.com.",
    checking: false,
  });
});

describe("DOM Readiness on the DOM Health page (DR1 S5)", () => {
  it("shows no DOM Readiness choices or result with the flag off, and runs the legacy check unchanged", async () => {
    mockRunDomHealthAudit.mockResolvedValue(pageWith(readinessOutcome()));
    render(<DomHealthPage store={store} domConfig={NO_PROPOSAL} />);

    expect(
      screen.queryByRole("checkbox", { name: "Allow reload for a full check" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Check this page" }));

    expect(
      await screen.findByRole("img", { name: "Score 88 out of 100" }),
    ).toBeInTheDocument();
    expect(mockRunDomHealthAudit.mock.calls[0]?.[1]).toEqual({
      ignoredRoots: [],
      thresholdOverrides: undefined,
    });
    expect(screen.queryByRole("region", { name: "DOM Readiness" })).toBeNull();
  });

  it("runs a Quick scan without asking when reload is not allowed, and notes that DOM Config holds no proposal", async () => {
    mockRunDomHealthAudit.mockResolvedValue(pageWith());
    render(
      <DomHealthPage store={store} readinessEnabled domConfig={NO_PROPOSAL} />,
    );

    expect(
      screen.getByRole("checkbox", { name: "Allow reload for a full check" }),
    ).not.toBeChecked();
    expect(
      screen.queryByRole("checkbox", { name: "Use DOM Config's proposal" }),
    ).toBeNull();
    expect(
      screen.getByText(/No DOM Config proposal is held/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Check this page" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mockRunDomHealthAudit).toHaveBeenCalledWith(5, {
      ignoredRoots: [],
      domReadinessV2: true,
      readiness: { allowReload: false, deploymentMode: "extension" },
    });
  });

  it("asks before reloading the tab, and runs only once the SE confirms", async () => {
    mockRunDomHealthAudit.mockResolvedValue(pageWith());
    render(
      <DomHealthPage store={store} readinessEnabled domConfig={NO_PROPOSAL} />,
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Allow reload for a full check" }),
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "Deployment mode" }),
      {
        target: { value: "injected" },
      },
    );

    fireEvent.click(screen.getByRole("button", { name: "Check this page" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Reload this tab?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mockRunDomHealthAudit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Check this page" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Reload and check" }),
    );
    expect(mockRunDomHealthAudit).toHaveBeenCalledWith(5, {
      ignoredRoots: [],
      domReadinessV2: true,
      readiness: { allowReload: true, deploymentMode: "injected" },
    });
  });

  it("scores DOM Config's held proposal as Configured when the SE chooses it", () => {
    mockRunDomHealthAudit.mockResolvedValue(pageWith());
    render(
      <DomHealthPage
        store={store}
        readinessEnabled
        domConfig={domConfigHolding(REPORT)}
      />,
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Use DOM Config's proposal" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Check this page" }));

    const options = mockRunDomHealthAudit.mock.calls[0]?.[1];
    expect(options.readiness.proposal).toMatchObject({
      attributePriority: ["data-testid", "name"],
      ignoreElementSelectionConditions: null,
      partialSelectorsFunction: null,
    });
  });

  it("scores on DOM Config's Baseline: the application type's preset with the tenant config over it", () => {
    mockRunDomHealthAudit.mockResolvedValue(pageWith());
    render(
      <DomHealthPage
        store={store}
        readinessEnabled
        domConfig={domConfigHolding(null, {
          applicationType: "WORKDAY",
          tenantConfig: domConfigSchema({ attributePriority: ["data-qa"] }),
        })}
      />,
    );
    expect(
      screen.getByRole("combobox", { name: "Application type in Apty" }),
    ).toHaveValue("WORKDAY");
    expect(screen.getByTestId("baseline-source")).toHaveTextContent(
      "Baseline: imported tenant config over the Workday preset",
    );
    fireEvent.click(screen.getByRole("button", { name: "Check this page" }));

    const readiness = mockRunDomHealthAudit.mock.calls[0]?.[1]?.readiness;
    expect(readiness).toMatchObject({
      baselineSource: "preset+tenant",
      applicationType: "WORKDAY",
      baseline: { attributePriority: ["data-qa"] },
    });
    expect(
      JSON.stringify(readiness.baseline.ignoreElementSelectionConditions),
    ).toContain("data-automation-id");
  });

  it("changes DOM Config's Baseline from here, and warns about preset JavaScript the Agent does not run", () => {
    const domConfig = domConfigHolding(null, { applicationType: "INFOR_CSI" });
    render(
      <DomHealthPage
        store={store}
        readinessEnabled
        domConfig={domConfig}
        ignoredRoots={["id:cookie"]}
      />,
    );
    expect(
      screen.getByText(/holds JavaScript the Agent does not run/),
    ).toHaveTextContent("ignoreSelectorClassFunction");
    fireEvent.change(
      screen.getByRole("combobox", { name: "Application type in Apty" }),
      { target: { value: "ORACLE" } },
    );
    expect(domConfig.setApplicationType).toHaveBeenCalledWith("ORACLE", [
      "id:cookie",
    ]);
    fireEvent.change(
      screen.getByRole("combobox", { name: "Application type in Apty" }),
      { target: { value: "" } },
    );
    expect(domConfig.setApplicationType).toHaveBeenLastCalledWith(null, [
      "id:cookie",
    ]);
  });

  it("names the Baseline the result was scored on", async () => {
    const region = await checkWith(
      readinessOutcome({
        baselineSource: "preset",
        applicationType: "WORKDAY",
      }),
    );
    expect(within(region).getByTestId("readiness-baseline")).toHaveTextContent(
      "Baseline: the Workday preset",
    );
  });

  it("labels a Quick scan and gives it no grade", async () => {
    const baseline = scoreResult({
      quickScan: true,
      grade: "Not assessed",
      score: null,
    });
    const region = await checkWith(
      readinessOutcome({
        quickScan: true,
        allowReload: false,
        reload: null,
        baseline,
        score: null,
        grade: "Not assessed",
        runTypesMeasured: [
          { stateKey: "/patients/:id", measured: measured("initial") },
        ],
      }),
    );

    expect(within(region).getByText("Baseline –")).toBeInTheDocument();
    expect(within(region).getByText("Quick scan")).toBeInTheDocument();
    expect(within(region).queryByText("Not assessed")).toBeNull();
    expect(within(region).queryByText("Fair")).toBeNull();
    expect(
      within(region).getByText(/No grade without a fresh-document run/),
    ).toBeInTheDocument();
    expect(
      within(region).getByText(/Provisional: calibrated on fixtures/),
    ).toBeInTheDocument();
  });

  it("shows Baseline → Configured, Blocked with the triggered gate first, the six dimensions and the run types measured", async () => {
    const configured = scoreResult({
      configId: "configured",
      score: 71,
      grade: "Blocked",
      gates: [
        gate("G2", "clear"),
        gate("G3", "unverified"),
        gate("G1", "triggered", 3),
      ],
    });
    const region = await checkWith(
      readinessOutcome({
        configured,
        score: 71,
        grade: "Blocked",
        uplift: 9,
        proposalScored: true,
      }),
    );

    expect(
      within(region).getByText("Baseline 62 → Configured 71"),
    ).toBeInTheDocument();
    expect(within(region).getByText("Blocked")).toBeInTheDocument();
    const gates = within(
      within(region).getByRole("list", { name: "Gates" }),
    ).getAllByRole("listitem");
    expect(gates[0]).toHaveTextContent("G1 Closed shadow root");
    expect(gates[0]).toHaveTextContent("Blocked (3)");

    const dimensionRows = within(
      within(region).getByRole("table", { name: "Dimensions" }),
    ).getAllByRole("row");
    expect(dimensionRows).toHaveLength(7);
    expect(dimensionRows[1]).toHaveTextContent("D1 Persistence");
    expect(dimensionRows[1]).toHaveTextContent("Not measured");
    expect(dimensionRows[1]).toHaveTextContent("0 / 0");
    expect(dimensionRows[2]).toHaveTextContent("80");
    expect(dimensionRows[2]).toHaveTextContent("8 / 10");

    const runTypes = within(region).getByRole("table", {
      name: "Run types measured",
    });
    const stateRow = within(runTypes).getByRole("row", {
      name: /\/patients\/:id/,
    });
    const cells = within(stateRow).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("Measured");
    expect(cells[1]).toHaveTextContent("Measured");
    expect(cells[2]).toHaveTextContent("–");
  });

  it("recomputes the effort estimate from the SE's minutes", async () => {
    const region = await checkWith(readinessOutcome());

    expect(
      within(region).getByText(/^About 1 hours: 4 elements/),
    ).toBeInTheDocument();
    fireEvent.change(
      within(region).getByRole("spinbutton", { name: "Minutes per element" }),
      { target: { value: "30" } },
    );
    fireEvent.change(
      within(region).getByRole("spinbutton", {
        name: "Minutes per gated state",
      }),
      { target: { value: "60" } },
    );
    expect(
      within(region).getByText(/^About 3 hours: 4 elements/),
    ).toBeInTheDocument();

    fireEvent.change(
      within(region).getByRole("spinbutton", { name: "Minutes per element" }),
      { target: { value: "-5" } },
    );
    expect(
      within(region).getByText(/^About 1.7 hours: 4 elements/),
    ).toBeInTheDocument();
  });

  it("says when DOM Readiness could not be measured, next to the legacy score", async () => {
    mockRunDomHealthAudit.mockResolvedValue(
      pageWith({ available: false, error: "No frame answered." }),
    );
    render(
      <DomHealthPage store={store} readinessEnabled domConfig={NO_PROPOSAL} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Check this page" }));

    expect(
      await screen.findByText("DOM Readiness could not be measured"),
    ).toBeInTheDocument();
    expect(screen.getByText("No frame answered.")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Score 88 out of 100" }),
    ).toBeInTheDocument();
  });
});
