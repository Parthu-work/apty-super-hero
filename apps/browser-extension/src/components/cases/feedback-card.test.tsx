import { newCase, withTurn } from "@apty/agent-core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const policy = vi.hoisted(() => ({ kind: "none" as string }));
const data = vi.hoisted(() => ({
  feedback: [
    { at: "2026-11-12T10:00:00.000Z", caseId: "CASE-20261112-0000" },
  ] as Array<Record<string, unknown>>,
  cases: [] as unknown[],
}));

vi.mock("../../services/cases", () => ({
  caseStore: () => ({
    feedback: async () => data.feedback,
    list: async () => data.cases,
    clearFeedback: async () => undefined,
  }),
}));
const verdicts = vi.hoisted(() => ({ rows: [] as unknown[], clear: vi.fn() }));
const copyText = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@apty/browser-runtime/storage/verdict-count-store", () => ({
  verdictCounts: async () => verdicts.rows,
  clearVerdictCounts: verdicts.clear,
}));
vi.mock("@apty/ui/lib/clipboard", () => ({ copyText }));
vi.mock("@apty/browser-runtime/runtime/org-policy", () => ({
  loadOrgPolicy: async () => ({ kind: policy.kind }),
}));

import { FeedbackCard } from "./feedback-card";

beforeEach(() => {
  policy.kind = "none";
});

describe("FeedbackCard's Clear (K25 audit, G2; D-CASE1)", () => {
  it("is locked while an organization policy is set", async () => {
    policy.kind = "active";
    render(<FeedbackCard />);
    await screen.findByText(/1/, { selector: "[data-testid=feedback-count]" });
    expect(await screen.findByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("is locked when the policy cannot be read", async () => {
    policy.kind = "invalid";
    render(<FeedbackCard />);
    await screen.findByText(/1/, { selector: "[data-testid=feedback-count]" });
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("is open with no policy", async () => {
    render(<FeedbackCard />);
    await screen.findByText(/1/, { selector: "[data-testid=feedback-count]" });
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Clear" })).toBeEnabled(),
    );
  });
});

describe("the verdict counters", () => {
  it("are shown, copied as a table of ids and counts, and cleared with the feedback", async () => {
    verdicts.rows = [
      {
        id: "CNV-03",
        status: "issue",
        aptyMajor: "5.x",
        agentVersion: "0.2.3",
        clientVersion: "5.2.5",
        day: "2026-11-12",
        up: 3,
        down: 1,
      },
    ];
    render(<FeedbackCard />);
    expect(
      await screen.findByText("Verdicts marked right: 3, wrong: 1"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Copy verdict report" }),
    );
    expect(copyText).toHaveBeenCalledWith(
      "id\tstatus\tapty\tclient\tagent\tright\twrong\nCNV-03\tissue\t5.x\t5.2.5\t0.2.3\t3\t1",
    );
    const clear = screen.getByRole("button", { name: "Clear" });
    await vi.waitFor(() => expect(clear).toBeEnabled());
    fireEvent.click(clear);
    expect(verdicts.clear).toHaveBeenCalledOnce();
  });
});

describe("the pilot measures (KB-RAG K27, R4)", () => {
  it("shows counts by version and the median time, and exports them with no note text", async () => {
    const start = newCase("conv", new Date("2026-11-12T10:00:00.000Z"));
    const answered = withTurn(start, {
      at: "2026-11-12T10:01:30.000Z",
      decision: {
        route: "check",
        version: "4.x",
        versionSource: "files",
        checkPackId: "content-not-visible",
      },
    });
    data.cases = [{ ...answered, outcome: "resolved" }];
    data.feedback = [
      {
        at: "2026-11-12T10:02:00.000Z",
        aptyVersion: "4.x",
        outcome: "resolved",
        note: "FIXTURE secret note",
      },
    ];
    render(<FeedbackCard />);
    const table = await screen.findByTestId("pilot-measures");
    const row = within(table).getByRole("row", { name: /^4\.x/ });
    expect(row).toHaveTextContent("90 s");
    fireEvent.click(
      screen.getByRole("button", { name: "Export pilot measures (CSV)" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("4.x,1,1,0,1,0,90");
    expect(dialog).not.toHaveTextContent("FIXTURE secret note");
  });
});

describe("no kb:eval or synonym exports (owner U-3)", () => {
  it("offers neither export nor the Include my question box", async () => {
    render(<FeedbackCard />);
    await screen.findByText(/1/, { selector: "[data-testid=feedback-count]" });
    expect(
      screen.queryByRole("button", { name: "Export proposed synonyms" }),
    ).toBeNull();
    expect(screen.queryByLabelText("Include my question")).toBeNull();
  });
});

describe("SE flow WP13: rule precision and symptom resolution", () => {
  it("exports precision per marked rule and resolution per symptom, ids and numbers only", async () => {
    const at = new Date("2026-11-12T10:00:00.000Z");
    const check = {
      at: at.toISOString(),
      packId: "content-not-visible",
      ruleIds: ["R-FIXTURE-A"],
      symptoms: ["S-LIST"],
    };
    data.cases = [
      {
        ...newCase("conv-1", at),
        outcome: "resolved",
        checks: [check],
        issueMarks: [
          { ruleId: "R-FIXTURE-A", seMark: "correct" },
          { ruleId: "R-FIXTURE-B", seMark: "wrong" },
        ],
        question: "FIXTURE secret question",
      },
      {
        ...newCase("conv-2", at),
        checks: [check],
        issueMarks: [{ ruleId: "R-FIXTURE-A", seMark: "wrong" }],
      },
    ];
    render(<FeedbackCard />);
    await screen.findByText(/1/, { selector: "[data-testid=feedback-count]" });

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Export rule precision (CSV)",
      }),
    );
    const precision = await screen.findByRole("dialog");
    expect(precision).toHaveTextContent(
      "rule,marks,correct,precision R-FIXTURE-A,2,1,0.500 R-FIXTURE-B,1,0,0.000",
    );
    expect(precision).not.toHaveTextContent("FIXTURE secret question");
    fireEvent.keyDown(precision, { key: "Escape" });

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Export symptom resolution (CSV)",
      }),
    );
    const resolution = await screen.findByRole("dialog");
    expect(resolution).toHaveTextContent("symptom,cases,resolved S-LIST,2,1");
  });

  it("offers neither export before any issue was marked or any check ran", async () => {
    data.cases = [newCase("conv-1", new Date("2026-11-12T10:00:00.000Z"))];
    render(<FeedbackCard />);
    await screen.findByText(/1/, { selector: "[data-testid=feedback-count]" });
    expect(
      screen.getByRole("button", { name: "Export rule precision (CSV)" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Export symptom resolution (CSV)" }),
    ).toBeDisabled();
  });
});
