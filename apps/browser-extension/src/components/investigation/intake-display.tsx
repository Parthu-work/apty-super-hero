import type { Intake, RunCheckRequest } from "@apty/agent-core";
import { IntakeCard } from "@apty/ui/components/case-run";
import { ChatContext } from "@apty/ui/components/chatbot";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
import { useContext } from "react";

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
  if (!isIntakeOutput(tool.output)) return null;
  const { intake, runCheck } = tool.output;
  const question = (tool.input as { query?: unknown } | undefined)?.query;
  const busy = chat?.status !== "idle" && chat?.status !== "error";
  return (
    <IntakeCard
      intake={intake}
      busy={busy || typeof question !== "string"}
      onRun={(context) => {
        if (typeof question !== "string") return;
        void chat?.sendMessage(question, undefined, undefined, {
          runCheck: { ...runCheck, context },
        });
      }}
    />
  );
}
