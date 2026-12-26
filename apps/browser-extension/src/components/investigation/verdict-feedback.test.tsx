import type { DiagnosisResult } from "@apty/browser-runtime";
import { diagnoseContentNotVisible } from "@apty/browser-runtime/apty/diagnosis/content-not-visible";
import {
  capture,
  evidenceFrom,
} from "@apty/browser-runtime/apty/diagnosis/diagnosis-test-utils";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ countVerdict: vi.fn(), copyText: vi.fn() }));
vi.mock("@apty/browser-runtime/storage/verdict-count-store", () => ({
  countVerdict: mocks.countVerdict,
}));
vi.mock("@apty/ui/lib/clipboard", () => ({ copyText: mocks.copyText }));

import { CheckResultCard } from "./check-result-card";
import {
  handoffVerdictKeys,
  VerdictFeedback,
  verdictKeysOf,
} from "./verdict-feedback";

const found = (): DiagnosisResult => ({
  ...diagnoseContentNotVisible(
    evidenceFrom(capture()),
    "workflow",
    "Take a tour",
  ),
  aptyVersion: "5.x",
  playerRelease: "5.2.5",
});
const KEY = {
  id: "CNV-03",
  status: "issue",
  aptyMajor: "5.x",
  agentVersion: "unknown",
  clientVersion: "5.2.5",
};

let answer = 0;
const show = (output: DiagnosisResult, id = `answer-${++answer}`) =>
  render(
    <CheckResultCard
      tool={{
        type: "tool",
        toolName: "run_diagnosis",
        toolCallId: id,
        input: {},
        output,
        state: "completed",
      }}
    />,
  );

beforeEach(() => {
  mocks.countVerdict.mockReset();
  mocks.copyText.mockReset();
  mocks.countVerdict.mockResolvedValue(undefined);
  mocks.copyText.mockResolvedValue(true);
});

describe("VerdictFeedback", () => {
  it("counts a thumbs up once, also when the card is drawn again", async () => {
    const card = show(found(), "same-answer");
    fireEvent.click(screen.getByRole("button", { name: "Good response" }));
    expect(
      await screen.findByText("Counted as right, on this device."),
    ).toBeInTheDocument();
    card.unmount();
    show(found(), "same-answer");

    expect(screen.queryByRole("button", { name: "Good response" })).toBeNull();
    expect(mocks.countVerdict.mock.calls).toEqual([[[KEY], "up"]]);
    expect(screen.queryByTestId("wrong-verdict-report")).toBeNull();
  });

  it("offers a wrong verdict's report without the item, the page or the question", async () => {
    show(found());
    fireEvent.click(screen.getByRole("button", { name: "Bad response" }));

    const report = await screen.findByTestId("wrong-verdict-report");
    const text =
      "Wrong verdict\nCNV-03 (issue)\nApty 5.x, Client 5.2.5, Agent unknown";
    expect(report.textContent).toBe(text);
    fireEvent.click(screen.getByRole("button", { name: "Copy report" }));
    expect(mocks.copyText).toHaveBeenCalledWith(text);
  });

  it("counts a vote on a hand-off under its topic", async () => {
    render(<VerdictFeedback keys={handoffVerdictKeys("SSO")} answerId="h-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Good response" }));
    await screen.findByText("Counted as right, on this device.");
    expect(mocks.countVerdict.mock.calls).toEqual([
      [[expect.objectContaining({ id: "SSO", status: "handoff" })], "up"],
    ]);
  });

  it("says a vote was not saved, and takes it again", async () => {
    mocks.countVerdict.mockRejectedValueOnce(new Error("quota"));
    show(found());
    fireEvent.click(screen.getByRole("button", { name: "Good response" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("not saved");
    expect(
      screen.getByRole("button", { name: "Good response" }),
    ).toBeInTheDocument();
  });
});

describe("verdictKeysOf", () => {
  const with_ = (over: Partial<DiagnosisResult>): DiagnosisResult => ({
    ...found(),
    ...over,
  });
  const bare = (status: DiagnosisResult["verdict"]["status"]) => ({
    ...found().verdict,
    status,
    causes: [],
  });
  const idsOf = (result: DiagnosisResult) =>
    verdictKeysOf(result).map((key) => `${key.id} ${key.status}`);

  it("takes the case's own issues when the verdict states no cause", () => {
    const caseRun = {
      status: "issues",
      version: "5.x",
      issues: [{ ruleId: "SEL-03" }, { ruleId: "SEL-03" }],
      candidates: [{ ruleId: "CNV-09" }],
    } as unknown as NonNullable<DiagnosisResult["caseRun"]>;
    const verdict = bare("no_cause_in_data");

    expect(idsOf(with_({ verdict, caseRun }))).toEqual(["SEL-03 issue"]);
    expect(
      idsOf(with_({ verdict, caseRun: { ...caseRun, status: "no_data" } })),
    ).toEqual(["NONE no_cause"]);
  });

  it("counts an answer without a rule by what it said", () => {
    expect(idsOf(with_({ verdict: bare("no_data") }))).toEqual([
      "NONE no_data",
    ]);
    expect(
      idsOf(
        with_({
          verdict: bare("out_of_scope"),
          notInVersion: { version: "4.x", feature: "launcher" } as never,
        }),
      ),
    ).toEqual(["NONE not_in_version"]);
  });
});
