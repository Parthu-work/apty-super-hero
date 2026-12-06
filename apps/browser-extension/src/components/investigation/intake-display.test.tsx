import type { Intake } from "@apty/agent-core";
import { ChatContext } from "@apty/ui/components/chatbot";
import type { ChatStatus, UIToolPart } from "@apty/ui/types";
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
  toolName: "case_intake",
  input: { query: "The tour does not start" },
  output: { intake, runCheck: { packId: "content-not-visible" } },
} as unknown as UIToolPart;

function renderDisplay(status: ChatStatus) {
  const sendMessage = vi.fn(async () => {});
  const view = (now: ChatStatus) => (
    <ChatContext.Provider value={{ status: now, sendMessage } as never}>
      <IntakeDisplay tool={tool} />
    </ChatContext.Provider>
  );
  const { rerender } = render(view(status));
  return { sendMessage, setStatus: (now: ChatStatus) => rerender(view(now)) };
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
    const { sendMessage, setStatus } = renderDisplay("idle");
    fireEvent.click(runButton());
    expect(sendMessage).toHaveBeenCalledTimes(1);
    setStatus("streaming");
    expect(runButton()).toBeDisabled();
  });
});
