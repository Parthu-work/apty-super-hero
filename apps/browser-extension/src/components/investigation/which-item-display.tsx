import type { WhichItemOutput } from "@apty/browser-runtime/apty/diagnosis/item-identity";
import { WhichItem } from "@apty/ui/components/case-run";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
import { useRunCheck } from "./use-run-check";

export function isWhichItemOutput(output: unknown): output is WhichItemOutput {
  const { whichItem, runCheck } = (output ?? {}) as Partial<WhichItemOutput>;
  return (
    Array.isArray(whichItem?.items) && typeof runCheck?.packId === "string"
  );
}

/** "Which item?": a pick sends the same question again with the item. */
export function WhichItemDisplay({ tool }: ToolDisplaySlotProps) {
  const output = isWhichItemOutput(tool.output) ? tool.output : undefined;
  const { busy, run } = useRunCheck(
    tool,
    output?.whichItem.question ??
      (tool.input as { query?: unknown } | undefined)?.query,
  );
  if (!output) return null;
  const { whichItem, runCheck } = output;
  const { kind, items, total, notListed } = whichItem;
  return (
    <WhichItem
      items={items}
      total={total}
      {...(kind ? { kind } : {})}
      notListed={notListed === true}
      busy={busy}
      onPick={({ kind: own, name, id }) =>
        run({
          ...runCheck,
          kind: own,
          item: { name, ...(id ? { id } : {}) },
        })
      }
      onNotListed={() =>
        run({ ...runCheck, ...(kind ? { kind } : {}), notListed: true })
      }
    />
  );
}
