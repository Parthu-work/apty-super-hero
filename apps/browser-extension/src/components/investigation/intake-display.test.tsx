import type { Intake } from "@apty/agent-core";
import { ChatContext } from "@apty/ui/components/chatbot";
import type { ChatStatus, UIMessage, UIToolPart } from "@apty/ui/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IntakeDisplay } from "./intake-display";

const intake: Intake = {
  symptoms: ["S-AUTO"],
  groups: ["Context", "Item"],
  fields: [
    { field: "version", value: "5.x", from: "page" },
    { field: "tenantId", value: "0f8fad5b-d9cb-469f-a165-70867728950e" },
  ],
  missing: [],
  openPage: false,
  userCopyStep: false,
  askFirst: true,
  ready: false,
};

const tool = {
  type: "tool",
  toolCallId: "call-intake",
  toolName: "case_intake",
  input: { query: "The tour does not start" },
  output: { intake, runCheck: { packId: "content-not-visible" } },
} as unknown as UIToolPart;

const assistant = (id: string, part: UIToolPart): UIMessage => ({
  id,
  role: "assistant",
  parts: [part],
});
const ownTurnLast = [assistant("m1", tool)];

function renderDisplay(status: ChatStatus, initial = ownTurnLast, part = tool) {
  let messages = initial;
  const sendMessage = vi.fn(async () => {});
  const view = (now: ChatStatus) => (
    <ChatContext.Provider
      value={{ status: now, sendMessage, messages } as never}
    >
      <IntakeDisplay tool={part} />
    </ChatContext.Provider>
  );
  const { rerender } = render(view(status));
  return {
    sendMessage,
    setStatus: (now: ChatStatus) => rerender(view(now)),
    startLaterTurn: () => {
      messages = [...messages, { id: "m-later", role: "user", parts: [] }];
      rerender(view("submitted"));
    },
  };
}

const runButton = () => screen.getByRole("button", { name: "Run checks" });

describe("IntakeDisplay, Run checks during the turn's save (owner B7)", () => {
  it("can be pressed while the turn that showed the card is still saving", () => {
    renderDisplay("streaming");
    expect(runButton()).toBeEnabled();
  });

  it.each([
    "idle",
    "error",
  ] as const)("holds a press made during that save and sends it once the turn ends (%s)", (end) => {
    const { sendMessage, setStatus } = renderDisplay("streaming");
    fireEvent.click(runButton());
    expect(sendMessage).not.toHaveBeenCalled();
    expect(runButton()).toBeDisabled();
    setStatus(end);
    setStatus(end);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      "The tour does not start",
      undefined,
      undefined,
      {
        runCheck: {
          packId: "content-not-visible",
          context: expect.any(Object),
        },
      },
    );
  });

  it("sends at once when the chat is idle, and is disabled while a later turn runs", () => {
    const { sendMessage, startLaterTurn } = renderDisplay("idle");
    fireEvent.click(runButton());
    expect(sendMessage).toHaveBeenCalledTimes(1);
    startLaterTurn();
    expect(runButton()).toBeDisabled();
  });

  it("an older card mounted again during a later busy turn is disabled and holds no press", () => {
    const later = assistant("m3", {
      ...tool,
      toolCallId: "call-later",
      toolName: "run_check",
    });
    const user: UIMessage = { id: "m2", role: "user", parts: [] };
    const { sendMessage, setStatus } = renderDisplay("streaming", [
      ...ownTurnLast,
      user,
      later,
    ]);
    expect(runButton()).toBeDisabled();
    fireEvent.click(runButton());
    setStatus("idle");
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe("IntakeDisplay, the kind question (owner 3b)", () => {
  const kindTool = {
    ...tool,
    toolCallId: "call-kind",
    input: { query: "the Sales workflow basics checklist isn't showing" },
    output: {
      intake: {
        ...intake,
        symptoms: [],
        groups: [],
        fields: [],
        askFirst: false,
        kindChoices: ["workflow", "checklist"],
      },
      runCheck: { packId: "content-not-visible" },
    },
  } as unknown as UIToolPart;
  const sent = {
    runCheck: {
      packId: "content-not-visible",
      kind: "checklist",
      context: {},
    },
  };

  it("sends the chosen kind with Run checks", () => {
    const { sendMessage } = renderDisplay(
      "idle",
      [assistant("m1", kindTool)],
      kindTool,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Checklist" }));
    fireEvent.click(runButton());
    expect(sendMessage).toHaveBeenCalledWith(
      "the Sales workflow basics checklist isn't showing",
      undefined,
      undefined,
      sent,
    );
  });

  it("a press held during the turn's save keeps the chosen kind", () => {
    const { sendMessage, setStatus } = renderDisplay(
      "streaming",
      [assistant("m1", kindTool)],
      kindTool,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Checklist" }));
    fireEvent.click(runButton());
    setStatus("idle");
    expect(sendMessage).toHaveBeenCalledWith(
      "the Sales workflow basics checklist isn't showing",
      undefined,
      undefined,
      sent,
    );
  });
});
