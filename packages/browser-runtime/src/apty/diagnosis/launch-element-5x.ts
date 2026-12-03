/**
 * "Nothing happens when I click it" (A-5): once the start step is decided,
 * the element check runs for that step on the page, as it does for a stuck
 * step (S-STEP), and its rows say whether the player can find the element:
 * found, not found or ambiguous, with the selector.
 */
import {
  ACTIVE,
  diagnoseElementNotFound,
  type Probe,
} from "./element-not-found.js";
import { isRec, jsonOf, records, resolveItems, text } from "./pack-kit.js";
import { startStepPart5x } from "./steps-5x.js";
import type { ClientEvidence, DiagnosisResult } from "./types.js";

const SELECTOR_SHOWN = 160;

function selectorOf(step: Record<string, unknown>): string | undefined {
  const element = isRec(step.element) ? step.element : undefined;
  const active = element
    ? ACTIVE[text(element.identificationType) ?? ""]
    : undefined;
  const selector = element && active ? text(element[active.field]) : undefined;
  return selector ? selector.slice(0, SELECTOR_SHOWN) : undefined;
}

export async function withStartStepElement5x(
  result: DiagnosisResult,
  evidence: ClientEvidence,
  query: string | undefined,
  probe: Probe,
): Promise<DiagnosisResult> {
  if (!query) return result;
  const [workflow, ...others] = resolveItems(
    records(jsonOf(evidence, "workflow.json")),
    query,
  );
  if (!workflow || others.length > 0) return result;
  const start = startStepPart5x(evidence, workflow);
  if (!start) return result;
  const checked = await diagnoseElementNotFound(
    evidence,
    { kind: "workflow", query, step: start.n },
    probe,
  );
  const selector = selectorOf(start.step);
  // The check names a step by its place in the file; the start step is
  // named by its order, as the start-step row and Studio number it.
  const label = `The start step (step ${start.order})`;
  const placed = `Step ${start.n}:`;
  const relabel = (line: string) =>
    line.startsWith(placed) ? `${label}:${line.slice(placed.length)}` : line;
  const params = { part: "start", n: start.order };
  const gates = checked.gates
    .filter((g) => g.id === "element" || g.id === "lookup")
    .map((g) => ({
      ...g,
      detail: relabel(g.detail),
      params: { ...g.params, ...params },
      evidence: [
        ...g.evidence.map(relabel),
        ...(selector && g.id === "lookup" ? [`selector: ${selector}`] : []),
      ],
    }));
  if (gates.length === 0) return result;
  const added =
    checked.verdict.status === "cause_found"
      ? checked.verdict.causes.map((c) => ({
          ...c,
          summary: relabel(c.summary),
          params: { ...c.params, ...params },
          evidence: c.evidence.map(relabel),
        }))
      : [];
  const causes = [...result.verdict.causes, ...added];
  return {
    ...result,
    gates: [...result.gates, ...gates],
    verdict:
      added.length > 0 && result.verdict.causes.length === 0
        ? {
            ...result.verdict,
            status: "cause_found",
            headline: added[0]?.summary ?? result.verdict.headline,
            causes,
          }
        : { ...result.verdict, causes },
  };
}
