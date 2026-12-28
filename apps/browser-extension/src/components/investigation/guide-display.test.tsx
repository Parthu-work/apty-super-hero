import { guideOutput } from "@apty/browser-runtime/apty/diagnosis/guide";
import { handoffOf } from "@apty/browser-runtime/apty/diagnosis/handoffs";
import { ChatContext } from "@apty/ui/components/chatbot";
import type { UIToolPart } from "@apty/ui/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AptyToolDisplay } from "./apty-tool-display";

function show(toolName: string, input: object, output: unknown) {
  const sendMessage = vi.fn(async () => {});
  const tool = {
    type: "tool",
    toolCallId: "call-1",
    toolName,
    state: "completed",
    input,
    output,
  } as unknown as UIToolPart;
  render(
    <ChatContext.Provider
      value={{ status: "idle", sendMessage, messages: [] } as never}
    >
      <AptyToolDisplay tool={tool} />
    </ChatContext.Provider>,
  );
  return sendMessage;
}
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const QUESTION = "it jumps ahead";

describe("the guided picker in the chat", () => {
  const picker = () =>
    show(
      "guided_picker",
      { query: QUESTION },
      guideOutput([
        { kind: "workflow", name: "Close Books", id: "7" } as never,
      ]),
    );

  it("sends the same question with the picked route and item", () => {
    const sendMessage = picker();
    press("Close Books (workflow)");
    press(/skips/i);
    expect(sendMessage).toHaveBeenCalledWith(QUESTION, undefined, undefined, {
      runCheck: {
        packId: "route",
        routeId: "SKIPS",
        kind: "workflow",
        item: { name: "Close Books", id: "7" },
      },
    });
  });

  it("sends a hand-off for something the Agent does not check, and own words to the model", () => {
    const sendMessage = picker();
    press(/^Something else/);
    press("Apty Desktop Studio");
    press("Ask in my own words with AI");
    expect(
      sendMessage.mock.calls.map(
        (call) => (call as unknown[])[3] as { runCheck: object },
      ),
    ).toEqual([
      { runCheck: { packId: "handoff", routeId: "DESKTOP_STUDIO" } },
      { runCheck: { packId: "own-words" } },
    ]);
  });
});

describe("what is not checked here", () => {
  it("says why, what to collect and the pages, and offers to change a model's reading", () => {
    const handoff = handoffOf("DESKTOP_STUDIO");
    const sendMessage = show(
      "not_checked_here",
      {
        topic: "DESKTOP_STUDIO",
        query: QUESTION,
        readAs: { label: "Apty Desktop Studio", question: QUESTION },
      },
      { handoff },
    );
    const card = screen.getByRole("region", {
      name: "Not checked here: Apty Desktop Studio",
    });
    for (const text of [
      handoff?.whyNotChecked,
      ...(handoff?.whatToCollect ?? []),
      handoff?.whoFixes,
      handoff?.kbPageIds[0],
    ]) {
      expect(card).toHaveTextContent(text ?? "missing");
    }
    expect(
      screen.getByRole("button", { name: "Bad response" }),
    ).toBeInTheDocument();
    press("Change");
    expect(sendMessage).toHaveBeenCalledWith(QUESTION, undefined, undefined, {
      runCheck: { packId: "guide" },
    });
    press("Check it anyway");
    expect(sendMessage).toHaveBeenLastCalledWith(
      QUESTION,
      undefined,
      undefined,
      { runCheck: { packId: "check-anyway" } },
    );
  });

  it("stands below Ask Dapty's answer to a how-to, without a button to check", () => {
    show(
      "ask_dapty_retry",
      { question: QUESTION },
      {
        askDapty: { kind: "gave_up", label: "Ask Dapty asked: gave up" },
        handoff: handoffOf("ONPREM_INFRA"),
      },
    );
    expect(screen.getByText("Ask Dapty asked: gave up")).toBeInTheDocument();
    const card = screen.getByRole("region", { name: /^Not checked here: / });
    expect(card).toHaveTextContent("Who can fix it");
    expect(card).not.toHaveTextContent("nothing was requested");
    expect(screen.queryByRole("button", { name: /Check/ })).toBeNull();
  });

  it("offers the check of the part this page can show", () => {
    const question = "yesterday's completions are missing in the report";
    const sendMessage = show(
      "not_checked_here",
      { topic: "ANALYTICS_BACKEND", query: question },
      { handoff: handoffOf("ANALYTICS_BACKEND") },
    );
    press("Check Apty on this page");
    expect(sendMessage).toHaveBeenCalledWith(question, undefined, undefined, {
      runCheck: { packId: "route", routeId: "WIDGET_MISSING" },
    });
  });

  it("stays below a result as a closed note when a check answered the question", () => {
    show(
      "run_diagnosis",
      { query: QUESTION },
      {
        packId: "widget-not-visible",
        cardPageId: "1",
        verifiedOn: "2026-01-01",
        aptyVersion: "5.x",
        subject: { kind: "widget", matched: [] },
        gates: [],
        verdict: { status: "no_cause_in_data", headline: "", causes: [] },
        confidence: "unknown",
        files: [],
        notChecked: [],
        alsoHandoffs: ["MIGRATION_SKIPS"],
      },
    );
    const note = screen.getByTestId("also-handoff");
    expect(note).not.toHaveAttribute("open");
    expect(note).toHaveTextContent(
      "Also, not checked here: Content left out by a migration",
    );
    expect(screen.queryByTestId("handoff-card")).toBeNull();
  });
});

describe("a message in its conversation", () => {
  it("shows the full question of a follow-up, and asks the other problem as a question of its own", () => {
    const other = "the Owner help tooltip shows twice";
    const sendMessage = show(
      "guided_picker",
      { query: QUESTION, takenAs: "the widget is missing", alsoAsked: [other] },
      guideOutput([]),
    );
    expect(screen.getByTestId("taken-as")).toHaveTextContent(
      "the widget is missing",
    );
    press(other);
    expect(sendMessage).toHaveBeenCalledWith(other);
  });
});
