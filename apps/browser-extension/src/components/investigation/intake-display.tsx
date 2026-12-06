import type {
  Intake,
  IntakeIds,
  ItemKind,
  RunCheckRequest,
} from "@apty/agent-core";
import { IntakeCard } from "@apty/ui/components/case-run";
import { ChatContext } from "@apty/ui/components/chatbot";
import type { ToolDisplaySlotProps, UIMessage } from "@apty/ui/types";
import { useContext, useEffect, useState } from "react";

interface IntakeOutput {
  intake: Intake;
  runCheck: RunCheckRequest;
}

export function isIntakeOutput(output: unknown): output is IntakeOutput {
  const value = output as Partial<IntakeOutput> | null;
  return (
    typeof value === "object" &&
    value !== null &&
    typeof value.intake === "object" &&
    Array.isArray(value.intake?.fields) &&
    typeof value.runCheck?.packId === "string"
  );
}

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

/** What Run checks sends: the card's IDs and, for the kind question (owner 3b), the kind chosen. */
interface Press {
  context: IntakeIds;
  kind?: ItemKind;
}

const runCheckOf = (base: RunCheckRequest, press: Press): RunCheckRequest => ({
  ...base,
  ...(press.kind ? { kind: press.kind } : {}),
  context: press.context,
});

/** SE flow WP6: the intake card; Run checks asks the same question again with the card's values. */
export function IntakeDisplay({ tool }: ToolDisplaySlotProps) {
  const chat = useContext(ChatContext);
  const chatBusy = chat?.status !== "idle" && chat?.status !== "error";
  const output = isIntakeOutput(tool.output) ? tool.output : undefined;
  const question = (tool.input as { query?: unknown } | undefined)?.query;
  // Owner B7: the card renders while the turn that made it is still saving
  // the session. A press then is held until that turn ends, so the button
  // is usable at once instead of after the save. Only that turn counts: an
  // older card shown again during a later turn follows "disabled while busy".
  const ownTurnRunning =
    chatBusy && isLastMessage(chat?.messages, tool.toolCallId);
  const [held, setHeld] = useState<Press>();
  const sendMessage = chat?.sendMessage;

  useEffect(() => {
    if (chatBusy) return;
    if (!held || !output || typeof question !== "string") return;
    setHeld(undefined);
    void sendMessage?.(question, undefined, undefined, {
      runCheck: runCheckOf(output.runCheck, held),
    });
  }, [chatBusy, held, output, question, sendMessage]);

  if (!output) return null;
  const busy = ownTurnRunning ? held !== undefined : chatBusy;
  return (
    <IntakeCard
      intake={output.intake}
      busy={busy || typeof question !== "string"}
      onRun={(context, kind) => {
        if (typeof question !== "string") return;
        const press = { context, ...(kind ? { kind } : {}) };
        if (ownTurnRunning) {
          setHeld(press);
          return;
        }
        void sendMessage?.(question, undefined, undefined, {
          runCheck: runCheckOf(output.runCheck, press),
        });
      }}
    />
  );
}
