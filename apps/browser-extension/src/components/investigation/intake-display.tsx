import type { Intake, RunCheckRequest } from "@apty/agent-core";
import { IntakeCard } from "@apty/ui/components/case-run";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
import { useRunCheck } from "./use-run-check";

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

/**
 * SE flow WP6: the intake card. Run checks asks the same question again with
 * the card's IDs and, for the kind question (owner 3b), the kind chosen.
 */
export function IntakeDisplay({ tool }: ToolDisplaySlotProps) {
  const question = (tool.input as { query?: unknown } | undefined)?.query;
  const { busy, run } = useRunCheck(tool, question);
  const { output } = tool;
  if (!isIntakeOutput(output)) return null;
  return (
    <IntakeCard
      intake={output.intake}
      busy={busy}
      onRun={(context, kind) =>
        run({ ...output.runCheck, ...(kind ? { kind } : {}), context })
      }
    />
  );
}
