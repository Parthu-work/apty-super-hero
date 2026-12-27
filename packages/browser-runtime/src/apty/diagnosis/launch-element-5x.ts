/**
 * "Nothing happens when I click it" (A-5): the element check runs on the
 * page for the step the launch starts at (each possible one while an entry
 * point's rule is not decided), as it does for a stuck step (S-STEP), and its
 * rows say whether the player can find the element: found, not found or
 * ambiguous, with the selector. A missing element is looked for again over
 * the caller's delays, as the player waits for a step's element.
 */
import {
  ACTIVE,
  diagnoseElementNotFound,
  type Probe,
} from "./element-not-found.js";
import { isRec, jsonOf, records, resolveItems, text } from "./pack-kit.js";
import { startStepCandidates5x } from "./steps-5x.js";
import type { Cause, ClientEvidence, DiagnosisResult } from "./types.js";

const SELECTOR_SHOWN = 160;

function selectorOf(step: Record<string, unknown>): string | undefined {
  const element = isRec(step.element) ? step.element : undefined;
  const active = element
    ? ACTIVE[text(element.identificationType) ?? ""]
    : undefined;
  const selector = element && active ? text(element[active.field]) : undefined;
  return selector ? selector.slice(0, SELECTOR_SHOWN) : undefined;
}

export interface StartStepRetry {
  /** Waits between looks while the element is not found yet; none by default. */
  retryDelaysMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The element check for one step, looked at again while it is not found yet. */
async function checkStep(
  evidence: ClientEvidence,
  query: string,
  n: number,
  probe: Probe,
  { retryDelaysMs = [], sleep = wait }: StartStepRetry,
): Promise<{ checked: DiagnosisResult; foundAfterMs?: number }> {
  let checked = await diagnoseElementNotFound(
    evidence,
    { kind: "workflow", query, step: n },
    probe,
  );
  let waited = 0;
  for (const delay of retryDelaysMs) {
    if (checked.verdict.status !== "cause_found") break;
    await sleep(delay);
    waited += delay;
    checked = await diagnoseElementNotFound(
      evidence,
      { kind: "workflow", query, step: n },
      probe,
    );
    if (checked.verdict.status !== "cause_found") {
      return { checked, foundAfterMs: waited };
    }
  }
  return { checked };
}

export async function withStartStepElement5x(
  result: DiagnosisResult,
  evidence: ClientEvidence,
  query: string | undefined,
  probe: Probe,
  retry: StartStepRetry = {},
): Promise<DiagnosisResult> {
  if (!query) return result;
  const [workflow, ...others] = resolveItems(
    records(jsonOf(evidence, "workflow.json")),
    query,
  );
  if (!workflow || others.length > 0) return result;
  const starts = startStepCandidates5x(evidence, workflow);
  if (starts.length === 0) return result;
  const decided = starts.length === 1;
  const gates: DiagnosisResult["gates"] = [];
  const found: Cause[][] = [];
  for (const start of starts) {
    const { checked, foundAfterMs } = await checkStep(
      evidence,
      query,
      start.order,
      probe,
      retry,
    );
    const selector = selectorOf(start.step);
    // The check names a step by its place in the file; the start step is
    // named by its order, as the start-step row and Studio number it.
    const label = `${decided ? "The start step" : "A possible start step"} (step ${start.order})`;
    const placed = `Step ${start.order}:`;
    const relabel = (line: string) =>
      line.startsWith(placed) ? `${label}:${line.slice(placed.length)}` : line;
    const params = { part: "start", n: start.order };
    gates.push(
      ...checked.gates
        .filter((g) => g.id === "element" || g.id === "lookup")
        .map((g) => ({
          ...g,
          detail: relabel(g.detail),
          params: { ...g.params, ...params },
          evidence: [
            ...g.evidence.map(relabel),
            ...(selector && g.id === "lookup" ? [`selector: ${selector}`] : []),
            ...(foundAfterMs !== undefined && g.id === "lookup"
              ? [`found ${foundAfterMs} ms after the first look`]
              : []),
          ],
        })),
    );
    found.push(
      checked.verdict.status === "cause_found"
        ? checked.verdict.causes.map((c) => ({
            ...c,
            summary: relabel(c.summary),
            params: { ...c.params, ...params },
            evidence: c.evidence.map(relabel),
          }))
        : [],
    );
  }
  if (gates.length === 0) return result;
  // With the start undecided, a missing element is the cause only when every
  // step the launch may start at is missing it.
  const added = found.every((c) => c.length > 0) ? found.flat() : [];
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
