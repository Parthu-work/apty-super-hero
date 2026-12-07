import type { CaseRunResult } from "@apty/agent-core";
import { ChatContext } from "@apty/ui/components/chatbot";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CaseRunSection } from "./case-run-section";

const caseRun = (status: CaseRunResult["status"]): CaseRunResult => ({
  status,
  headline: "No issue found in Apty's data",
  version: "5.x",
  symptoms: ["S-LIST"],
  issues: [],
  candidates: [],
  notChecked: [],
  rows: [],
  question: "Create a lead is missing",
});

function renderSection(
  status: CaseRunResult["status"],
  askDapty?: { kind: string },
) {
  const sendMessage = vi.fn(async () => {});
  render(
    <ChatContext.Provider value={{ status: "idle", sendMessage } as never}>
      <CaseRunSection
        caseRun={caseRun(status)}
        packId="content-not-visible"
        {...(askDapty ? { askDapty } : {})}
      />
    </ChatContext.Provider>,
  );
  return sendMessage;
}

describe("CaseRunSection, Ask AI anyway (WP12 item 1)", () => {
  it("offers it when nothing was found and Ask Dapty gave up with no card, and asks the case's question as the ask-ai check", () => {
    const sendMessage = renderSection("clear", { kind: "gave_up" });
    fireEvent.click(screen.getByRole("button", { name: "Ask AI anyway" }));
    expect(sendMessage).toHaveBeenCalledWith(
      "Create a lead is missing",
      undefined,
      undefined,
      { runCheck: { packId: "ask-ai" } },
    );
  });

  it.each([
    "error",
    "not_set_up",
  ])("offers it when Ask Dapty failed (%s): no KB card stands in front of it (owner U-3)", (kind) => {
    renderSection("clear", { kind });
    expect(
      screen.getByRole("button", { name: "Ask AI anyway" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["an issue was found", "issues", { kind: "gave_up" }],
    ["Ask Dapty answered from the KB", "clear", { kind: "kb_answer" }],
    ["Ask Dapty has not settled", "clear", undefined],
  ] as const)("does not offer it when %s", (_why, status, askDapty) => {
    renderSection(status, askDapty);
    expect(screen.queryByRole("button", { name: "Ask AI anyway" })).toBeNull();
  });
});

describe("CaseRunSection, Was this right? (WP13)", () => {
  it("saves the mark on a case issue into the chat's open case for the site", async () => {
    const { caseRecorder } = await import("../../services/cases");
    const markIssue = vi
      .spyOn(caseRecorder(), "markIssue")
      .mockResolvedValue(undefined);
    render(
      <ChatContext.Provider
        value={
          { status: "idle", sessionId: "s-1", sendMessage: vi.fn() } as never
        }
      >
        <CaseRunSection
          caseRun={{
            ...caseRun("issues"),
            issues: [
              {
                ruleId: "R-FIXTURE",
                group: "Item",
                kind: "issue",
                subject: "item",
                summary: "FIXTURE summary",
                fix: "FIXTURE fix",
                evidence: ["FIXTURE evidence"],
              },
            ],
          }}
          packId="content-not-visible"
          siteKey="site-fixture"
        />
      </ChatContext.Provider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect(
      await screen.findByText("No open case to save the mark to."),
    ).toBeInTheDocument();
    expect(markIssue).toHaveBeenCalledWith(
      "s-1",
      "R-FIXTURE",
      "wrong",
      "site-fixture",
    );
    markIssue.mockRestore();
  });
});
