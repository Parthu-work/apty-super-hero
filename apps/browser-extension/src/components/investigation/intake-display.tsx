import type { Intake, IntakeIds, RunCheckRequest } from "@apty/agent-core";
import { IntakeCard } from "@apty/ui/components/case-run";
import { ChatContext } from "@apty/ui/components/chatbot";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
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

/** SE flow WP6: the intake card; Run checks asks the same question again with the card's values. */
export function IntakeDisplay({ tool }: ToolDisplaySlotProps) {
  const chat = useContext(ChatContext);
  const chatBusy = chat?.status !== "idle" && chat?.status !== "error";
  const output = isIntakeOutput(tool.output) ? tool.output : undefined;
  const question = (tool.input as { query?: unknown } | undefined)?.query;
  // Owner B7: the card renders while the turn that made it is still saving
  // the session. A press then is held until that turn ends, so the button
  // is usable at once instead of after the save.
  const [ownTurnEnded, setOwnTurnEnded] = useState(!chatBusy);
  const [held, setHeld] = useState<IntakeIds>();
  const sendMessage = chat?.sendMessage;

  useEffect(() => {
    if (chatBusy) return;
    setOwnTurnEnded(true);
    if (!held || !output || typeof question !== "string") return;
    setHeld(undefined);
    void sendMessage?.(question, undefined, undefined, {
      runCheck: { ...output.runCheck, context: held },
    });
  }, [chatBusy, held, output, question, sendMessage]);

  if (!output) return null;
  const busy = ownTurnEnded ? chatBusy : held !== undefined;
  return (
    <IntakeCard
      intake={output.intake}
      busy={busy || typeof question !== "string"}
      onRun={(context) => {
        if (typeof question !== "string") return;
        if (!ownTurnEnded) {
          setHeld(context);
          return;
        }
        void sendMessage?.(question, undefined, undefined, {
          runCheck: { ...output.runCheck, context },
        });
      }}
    />
  );
}
