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
  askDapty?: { kind: string; hasCard: boolean },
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
    const sendMessage = renderSection("clear", {
      kind: "gave_up",
      hasCard: false,
    });
    fireEvent.click(screen.getByRole("button", { name: "Ask AI anyway" }));
    expect(sendMessage).toHaveBeenCalledWith(
      "Create a lead is missing",
      undefined,
      undefined,
      { runCheck: { packId: "ask-ai" } },
    );
  });

  it.each([
    ["an issue was found", "issues", { kind: "gave_up", hasCard: false }],
    ["a KB card covers it", "clear", { kind: "gave_up", hasCard: true }],
    [
      "Ask Dapty answered from the KB",
      "clear",
      { kind: "kb_answer", hasCard: false },
    ],
    ["Ask Dapty has not settled", "clear", undefined],
  ] as const)("does not offer it when %s", (_why, status, askDapty) => {
    renderSection(status, askDapty);
    expect(screen.queryByRole("button", { name: "Ask AI anyway" })).toBeNull();
  });
});
