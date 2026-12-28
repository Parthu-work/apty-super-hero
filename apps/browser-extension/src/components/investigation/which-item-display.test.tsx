import type { WhichItemOutput } from "@apty/browser-runtime/apty/diagnosis/item-identity";
import { ChatContext } from "@apty/ui/components/chatbot";
import type { UIToolPart } from "@apty/ui/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AptyToolDisplay } from "./apty-tool-display";

const QUESTION = "a tooltip is not showing";
const output = (question?: string): WhichItemOutput => ({
  whichItem: {
    kind: "tooltip",
    items: [
      { kind: "tooltip", name: "Region hint", id: "7" },
      { kind: "tooltip", name: "Owner help", id: "8" },
    ],
    total: 2,
    ...(question ? { question } : {}),
  },
  runCheck: { packId: "content-not-visible" },
});

function show(toolName: string, input: object, result: WhichItemOutput) {
  const sendMessage = vi.fn(async () => {});
  const tool = {
    type: "tool",
    toolCallId: "call-1",
    toolName,
    state: "completed",
    input,
    output: result,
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
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("the which-item question in the chat", () => {
  it("sends the question again with the item picked, or says it is not listed", () => {
    const sendMessage = show("which_item", { query: QUESTION }, output());
    press("Owner help");
    press("It's not in this list");
    expect(sendMessage.mock.calls).toEqual([
      [
        QUESTION,
        undefined,
        undefined,
        {
          runCheck: {
            packId: "content-not-visible",
            kind: "tooltip",
            item: { name: "Owner help", id: "8" },
          },
        },
      ],
      [
        QUESTION,
        undefined,
        undefined,
        {
          runCheck: {
            packId: "content-not-visible",
            kind: "tooltip",
            notListed: true,
          },
        },
      ],
    ]);
  });

  it("asks with its own question when the model, not a message, gave the name", () => {
    const question = "This tooltip is not showing";
    const sendMessage = show(
      "run_diagnosis",
      { kind: "tooltip", name: "Regional" },
      output(question),
    );
    press("Region hint");
    expect(sendMessage).toHaveBeenCalledWith(
      question,
      undefined,
      undefined,
      expect.objectContaining({
        runCheck: expect.objectContaining({
          item: { name: "Region hint", id: "7" },
        }),
      }),
    );
  });
});
