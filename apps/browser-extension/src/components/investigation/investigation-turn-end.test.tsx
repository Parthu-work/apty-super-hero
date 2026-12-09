import { startInvestigationTool } from "@apty/browser-runtime/tools/investigation";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const chat = vi.hoisted(() => ({ status: "executing_tools" as string }));

vi.mock("@apty/ui/components/chatbot", () => ({
  useChatContext: () => ({
    sessionId: "turn-end-1",
    status: chat.status,
    sendMessage: vi.fn(),
  }),
}));

// The stores the tool writes and the bar reads, without the package's IndexedDB-backed entry.
vi.mock("@apty/browser-runtime", async () => ({
  getInvestigation: (
    await import("@apty/browser-runtime/apty/investigation-session")
  ).getInvestigation,
  getEvidence: (await import("@apty/browser-runtime/apty/evidence-store"))
    .getEvidence,
  correlateEvidence: (
    await import("@apty/browser-runtime/apty/evidence-correlation")
  ).correlateEvidence,
}));

import { InvestigationSummaryBar } from "./investigation-summary-bar";

afterEach(cleanup);

describe("the investigation line when the turn ends (PR 139 item 5)", () => {
  it("the model starts an investigation and ends its turn with no step: the line shows a final state, not 'Starting investigation'", async () => {
    // The 4.x live run: start_investigation, then the turn ends.
    const runContext = {
      context: { conversationId: "turn-end-1", tabId: 5 },
    } as unknown as Parameters<typeof startInvestigationTool.invoke>[0];
    await startInvestigationTool.invoke(
      runContext,
      JSON.stringify({
        userProblem: "Widget not showing on the Accounts page",
      }),
    );

    chat.status = "executing_tools";
    const { rerender } = render(<InvestigationSummaryBar />);
    expect(screen.getByText("Starting investigation")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Investigation" }),
    ).toHaveTextContent(/0 of \d+ steps/);

    chat.status = "idle";
    rerender(<InvestigationSummaryBar />);
    expect(screen.queryByText("Starting investigation")).toBeNull();
    const bar = screen.getByRole("region", { name: "Investigation" });
    expect(bar).toHaveTextContent(/Ended with the answer/);
    // Hand test 2026-12-08: "Ended with the answer · 0 of 9 steps" read as
    // nine planned steps none of which ran; no step was taken, so none is counted.
    expect(bar).not.toHaveTextContent(/of \d+ steps/);
    expect(bar.querySelector(".animate-spin")).toBeNull();
  });
});
