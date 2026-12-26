import type { RunCheckRequest } from "@apty/agent-core";
import { ChatContext } from "@apty/ui/components/chatbot";
import type { ToolDisplaySlotProps, UIMessage } from "@apty/ui/types";
import { useContext, useEffect, useState } from "react";

// Every later turn adds its user message before going busy (or, on
// regenerate, removes this message), so "last message" marks the own turn.
function isLastMessage(
  messages: UIMessage[] | undefined,
  toolCallId: string,
): boolean {
  const last = messages?.at(-1);
  return (
    last?.role === "assistant" &&
    last.parts.some(
      (part) => part.type === "tool" && part.toolCallId === toolCallId,
    )
  );
}

/**
 * Sends a card's question again with the check its button asks for.
 *
 * Owner B7: the card renders while the turn that made it is still saving
 * the session. A press then is held until that turn ends, so the button is
 * usable at once instead of after the save. Only that turn counts: an older
 * card shown again during a later turn follows "disabled while busy".
 */
export function useRunCheck(
  tool: ToolDisplaySlotProps["tool"],
  question: unknown,
): { busy: boolean; run: (runCheck: RunCheckRequest) => void } {
  const chat = useContext(ChatContext);
  const chatBusy = chat?.status !== "idle" && chat?.status !== "error";
  const ownTurnRunning =
    chatBusy && isLastMessage(chat?.messages, tool.toolCallId);
  const [held, setHeld] = useState<RunCheckRequest>();
  const sendMessage = chat?.sendMessage;

  useEffect(() => {
    if (chatBusy || !held || typeof question !== "string") return;
    setHeld(undefined);
    void sendMessage?.(question, undefined, undefined, { runCheck: held });
  }, [chatBusy, held, question, sendMessage]);

  return {
    busy:
      (ownTurnRunning ? held !== undefined : chatBusy) ||
      typeof question !== "string",
    run: (runCheck) => {
      if (typeof question !== "string") return;
      if (ownTurnRunning) {
        setHeld(runCheck);
        return;
      }
      void sendMessage?.(question, undefined, undefined, { runCheck });
    },
  };
}
