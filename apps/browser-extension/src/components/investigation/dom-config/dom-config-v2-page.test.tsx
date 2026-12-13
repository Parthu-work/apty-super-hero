import type { AptyDomConfig } from "@apty/browser-runtime/apty/dom-config/index";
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

const mockUseCurrentTarget = vi.hoisted(() => vi.fn());
const mockRunDomConfigCapture = vi.hoisted(() => vi.fn());

vi.mock("@apty/ui/components/chatbot", () => ({
  useChatContext: () => ({ sessionId: "session-1" }),
}));

vi.mock("../use-current-target", () => ({
  useCurrentTarget: mockUseCurrentTarget,
}));

vi.mock(
  "@apty/browser-runtime/apty/dom-config/index",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@apty/browser-runtime/apty/dom-config/index")
    >()),
    runDomConfigCapture: mockRunDomConfigCapture,
  }),
);

vi.mock("@apty/browser-runtime", () => ({
  runDomHealthAudit: vi.fn(),
  runApplicationDomHealthAudit: vi.fn(),
  startRouteProbe: vi.fn(),
  toShareableRouteProbeReport: vi.fn(),
}));

vi.mock("../../shell/tool-page-shell", () => ({
  ToolPageShell: ({
    title,
    children,
    footer,
  }: {
    title: string;
    children: ReactNode;
    footer?: ReactNode;
  }) => (
    <section aria-label={title}>
      <h2>{title}</h2>
      {children}
      {footer}
    </section>
  ),
}));

import { navigationStore } from "../../../state/navigation-store";
import { DomConfigPage } from "./dom-config-page";
import { createDomConfigStore } from "./dom-config-store";
import {
  clickAndManualOutcome,
  homePage,
  ORIGIN,
  outcome,
  TAB_ID,
  verifyWorld,
} from "./dom-config-test-fixtures";

let downloads: Blob[];

function keeper() {
  return {
    opened: Promise.resolve(),
    save: vi.fn(async () => undefined),
    load: vi.fn(async () => undefined),
    discard: vi.fn(async () => undefined),
  };
}

async function heldPage(v2Enabled: boolean) {
  mockRunDomConfigCapture.mockResolvedValue(outcome());
  const world = verifyWorld();
  const store = createDomConfigStore({
    keeper: keeper(),
    sweepDeps: () => world.deps,
    salt: () => "test-salt",
  });
  await store.start(TAB_ID);
  render(<DomConfigPage store={store} v2Enabled={v2Enabled} />);
  return { store, world };
}

function exportAs(name: "JSON" | "Apty DOM config (JSON)") {
  fireEvent.keyDown(screen.getByRole("button", { name: "Export results" }), {
    key: "Enter",
  });
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

beforeEach(() => {
  vi.clearAllMocks();
  act(() => navigationStore.openPage("dom-config"));
  downloads = [];
  mockUseCurrentTarget.mockReturnValue({
    tabId: TAB_ID,
    title: "App",
    hostname: "app.example.test",
    inspectable: true,
    detail: "Ready to inspect.",
    checking: false,
  });
  Object.assign(chrome.tabs, {
    get: vi.fn(async () => ({ id: TAB_ID, url: `${ORIGIN}/home` })),
    onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
  });
  vi.mocked(URL.createObjectURL).mockImplementation((blob) => {
    downloads.push(blob as Blob);
    return "blob:mock-url";
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

describe("DOM Config v2 on the page", () => {
  it("shows no verification or drift without the flag", async () => {
    await heldPage(false);
    expect(
      screen.queryByRole("region", { name: "Verify rules" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Check for drift")).not.toBeInTheDocument();
  });

  it("verifies, shows each rule's verdict with rejected rules locked, and exports only the accepted ones", async () => {
    await heldPage(true);
    const section = screen.getByRole("region", { name: "Verify rules" });
    fireEvent.click(within(section).getByRole("button", { name: /^Verify/ }));
    fireEvent.click(screen.getByRole("button", { name: "Verify rules" }));
    await waitFor(() =>
      expect(screen.getByTestId("verify-status")).toHaveAttribute(
        "data-phase",
        "done",
      ),
    );
    expect(screen.getByTestId("verify-status")).toHaveTextContent(
      "2 accepted · 0 to review · 2 rejected · 0 not verified",
    );
    expect(screen.getAllByTestId("verify-state")[0]).toHaveTextContent(
      "/home: verified",
    );
    act(() => navigationStore.back());

    fireEvent.click(screen.getByRole("button", { name: /^Ignore conditions/ }));
    const verdicts = screen
      .getAllByTestId("rule-verification")
      .map((line) => line.getAttribute("data-status"));
    expect(verdicts.sort()).toEqual([
      "accepted",
      "accepted",
      "rejected",
      "rejected",
    ]);
    const locked = screen.getAllByRole("checkbox", {
      name: /rejected by verification, not exported$/,
    });
    expect(locked).toHaveLength(2);
    for (const box of locked) expect(box).toBeDisabled();
    expect(screen.getAllByText("It changed no stored selection.")).toHaveLength(
      2,
    );
    act(() => navigationStore.back());

    exportAs("Apty DOM config (JSON)");
    const settings = JSON.parse(
      await downloads.at(-1)!.text(),
    ) as AptyDomConfig;
    const keys = JSON.stringify(settings.ignoreElementSelectionConditions);
    expect(keys).toContain('"key":"href"');
    expect(keys).toContain('"key":"data-view-id"');
    expect(keys).not.toContain('"key":"data-row-id"');
    expect(JSON.stringify(settings)).not.toMatch(/maxZIndex/);

    exportAs("JSON");
    const report = JSON.parse(await downloads.at(-1)!.text());
    expect(report.effectiveConfig).toMatchObject({ baseline: "defaults" });
    expect(report.effectiveConfig.effective).not.toHaveProperty("maxZIndex");
  });

  it("imports a tenant config as the Baseline and warns when exported partial rows replace its function", async () => {
    await heldPage(true);
    fireEvent.click(screen.getByRole("button", { name: /^Verify rules/ }));
    expect(screen.getByTestId("baseline-source")).toHaveTextContent(
      "Baseline: Apty defaults",
    );
    const field = screen.getByLabelText("Tenant DOM config JSON");
    fireEvent.change(field, { target: { value: '{"domDebounceTime":"x"}' } });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(
      screen.getByText(
        "Not imported: domDebounceTime must be a number or null.",
      ),
    ).toBeInTheDocument();

    fireEvent.change(field, {
      target: {
        value: JSON.stringify({
          domConfig: { domDebounceTime: 300, partialSelectorsFunction: "f" },
        }),
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(screen.getByTestId("baseline-source")).toHaveTextContent(
      "Baseline: imported tenant config",
    );
    const effective = screen.getByText(
      "Effective config: the Baseline merged with the overrides",
    ).parentElement!;
    expect(effective).toHaveTextContent('"domDebounceTime": 300');
  });

  it("checks for drift after verifying and lists the class-anchored element a release broke", async () => {
    const { world } = await heldPage(true);
    expect(screen.queryByText("Check for drift")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Verify rules/ }));
    fireEvent.click(screen.getByRole("button", { name: "Verify rules" }));
    await waitFor(() =>
      expect(screen.getByTestId("verify-status")).toHaveAttribute(
        "data-phase",
        "done",
      ),
    );
    act(() => navigationStore.back());

    world.release((n) => homePage(n, "zz9y8x"));
    fireEvent.click(screen.getByRole("button", { name: /^Check for drift/ }));
    fireEvent.click(screen.getByRole("button", { name: "Check for drift" }));
    await waitFor(() =>
      expect(screen.getByTestId("drift-total")).toHaveTextContent(
        "1 elements would break",
      ),
    );
    expect(
      screen.getAllByTestId("drift-break").map((item) => item.textContent),
    ).toEqual(["span.css-a1b2c3 · span (button) · NOT_RESOLVED"]);

    fireEvent.click(
      screen.getByRole("button", { name: "Download pilot evidence" }),
    );
    const text = await downloads.at(-1)!.text();
    const evidence = JSON.parse(text);
    expect(evidence.schema).toBe("apty-dom-readiness-pilot-evidence/1");
    const accepted = evidence.domConfig.rules.filter(
      (rule: { status: string }) => rule.status === "accepted",
    );
    expect(accepted).toHaveLength(2);
    for (const rule of accepted) expect(rule.exported).toBe(true);
    expect(evidence.drift.breaking).toBe(1);
    const [state] = evidence.drift.states;
    expect(state.breaking).toEqual([
      {
        tag: "span",
        role: "button",
        selector: "span.css-a1b2c3",
        verdict: "NOT_RESOLVED",
      },
    ]);
    expect(accepted[0].states).toContain(state.stateKey);
    expect(text).not.toContain(ORIGIN);
    expect(text).not.toContain("/home");
  });

  it("shows a page reached by clicks as verified and says why a page added by hand needs the SE's steps", async () => {
    const world = verifyWorld({ menu: true });
    mockRunDomConfigCapture.mockResolvedValue(clickAndManualOutcome(world));
    const store = createDomConfigStore({
      keeper: keeper(),
      sweepDeps: () => world.deps,
      salt: () => "test-salt",
    });
    await store.start(TAB_ID);
    render(<DomConfigPage store={store} v2Enabled />);
    fireEvent.click(screen.getByRole("button", { name: /^Verify rules/ }));
    fireEvent.click(screen.getByRole("button", { name: "Verify rules" }));
    await waitFor(() =>
      expect(screen.getByTestId("verify-status")).toHaveAttribute(
        "data-phase",
        "done",
      ),
    );
    const rows = screen.getAllByTestId("verify-state");
    expect(rows[1]).toHaveTextContent(/\[state-1\]: verified/);
    expect(rows[3]).toHaveTextContent(
      "Record: not verified · 0 configs checked · 0 elements · added by hand: loading its URL does not show this state, so it needs your steps",
    );
    expect(screen.getAllByTestId("verify-state-reason")).toHaveLength(1);
  });
});
