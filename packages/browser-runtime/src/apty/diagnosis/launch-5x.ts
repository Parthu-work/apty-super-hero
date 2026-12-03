/**
 * How a 5.x workflow is opened (SE flow WP8, Launch group): a link the SE
 * pasted, the launchers that target it, and which paths check its segments
 * and visibility rule.
 *
 * apty-dap @3f3adba, `packages/apps/player/src/main-content-script/` unless
 * marked `libs/`:
 * - a permalink is `aptyref=WF:<sourceId>[:<stepId>]` in the URL's query
 *   (any case of the key, nested queries searched), read once and removed;
 *   it is **not** gated by segments or rules; autopilot needs
 *   `autopilot=true` and the workflow's `enableAutoPilot`; an unknown step
 *   falls back to the start step (`permalink/permalink.service.ts:29-126`;
 *   `libs/client/workflow-engine/src/run/workflow-engine.service.ts:501-517`;
 *   `workflow-step.service.ts:140-143`);
 * - a launcher is kept only when the workflow it targets is in the tool list
 *   (`cdn/cdn.service.ts:524-560`); a launcher, Ask Dapty, an announcement,
 *   an auto-trigger and a step button open a workflow only when it passes
 *   its segments and visibility rule (`workflow-engine.service.ts:519-535`).
 */

import { fileOf, makeGate, type Rec, records, text } from "./pack-kit.js";
import type { Group5x } from "./steps-5x.js";
import { STEPS_CARD_PAGE_ID } from "./steps-5x.js";
import type { Cause, ClientEvidence, GateResult } from "./types.js";

export interface Permalink {
  type: string;
  sourceId?: string;
  stepId?: string;
  autopilot: boolean;
}

const APTY_REF = "aptyref";

function findAptyRef(query: string, seen: Set<string>): string | undefined {
  const params = new URLSearchParams(query);
  for (const [key, value] of params.entries()) {
    if (key.toLowerCase() === APTY_REF) return value;
    const nested = value.indexOf("?");
    if (nested !== -1) {
      const inner = value.slice(nested + 1);
      if (!seen.has(inner)) {
        seen.add(inner);
        const found = findAptyRef(inner, seen);
        if (found) return found;
      }
    }
  }
  return undefined;
}

/** The first Apty permalink in a message, parsed as the player parses it; only its IDs are kept. */
export function permalinkIn(message: string): Permalink | undefined {
  for (const url of message.match(/https?:\/\/[^\s<>"')]+/g) ?? []) {
    let search: string;
    try {
      search = new URL(url).search;
    } catch {
      continue;
    }
    if (!search) continue;
    const ref = findAptyRef(search.slice(1), new Set());
    if (!ref) continue;
    const [type = "", sourceId, stepId] = ref.split(":");
    const query = url.split("?")[1] ?? "";
    return {
      type,
      ...(sourceId ? { sourceId } : {}),
      ...(stepId ? { stepId } : {}),
      autopilot: new URLSearchParams(query).get("autopilot") === "true",
    };
  }
  return undefined;
}

const gate = (
  id: GateResult["id"],
  status: GateResult["status"],
  ruleId: GateResult["ruleId"],
  reason: GateResult["reason"],
  detail: string,
  params: GateResult["params"] = {},
) => makeGate(STEPS_CARD_PAGE_ID, id, status, ruleId, reason, detail, params);

/** The Launch rows for a 5.x workflow: a pasted link and the launchers. */
export function launchGroup5x(
  evidence: ClientEvidence,
  workflow: Rec,
  name: string,
  permalink?: Permalink,
): Group5x {
  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  const sourceId = text(workflow.sourceId) ?? "";

  if (permalink) {
    if (permalink.type !== "WF") {
      const summary = `The link is not a workflow link (aptyref type "${permalink.type}"), so it does not open "${name}".`;
      gates.push(
        gate("permalink", "fail", "LC5-02", "permalinkNotWorkflow", summary, {
          type: permalink.type,
          name,
        }),
      );
      causes.push({
        ruleId: "LC5-02",
        cardPageId: STEPS_CARD_PAGE_ID,
        params: { type: permalink.type, name, variant: "notWorkflow" },
        summary,
        fix: "Copy the workflow's own link from Studio (it starts aptyref=WF:).",
        evidence: [`aptyref ${permalink.type}:…`],
      });
    } else if (permalink.sourceId !== sourceId) {
      const summary = `The link names another workflow (${permalink.sourceId ?? "none"}), not "${name}", so it does not open it.`;
      gates.push(
        gate("permalink", "fail", "LC5-02", "permalinkOther", summary, {
          name,
        }),
      );
      causes.push({
        ruleId: "LC5-02",
        cardPageId: STEPS_CARD_PAGE_ID,
        params: { name },
        summary,
        fix: "Copy the workflow's own link from Studio and try again.",
        evidence: [`aptyref WF:${permalink.sourceId ?? ""}`],
      });
    } else {
      const autopilotOff =
        permalink.autopilot && workflow.enableAutoPilot !== true;
      gates.push(
        gate(
          "permalink",
          "pass",
          "LC5-02",
          autopilotOff ? "permalinkAutopilotOff" : "permalinkOpens",
          `The link opens "${name}" whatever its segments and visibility rule${permalink.stepId ? `, at the step it names if that step exists, else at the start step` : ""}.${autopilotOff ? " Autopilot is off for this workflow, so it runs as a normal guide." : ""}`,
          { name },
        ),
      );
    }
  }

  // C-14: the widget's autopilot button is commented out (FlowItem.tsx:24-41@3f3adba),
  // so autopilot starts only from a link (workflow-engine.service.ts:501-517).
  if (workflow.enableAutoPilot === true) {
    gates.push(
      gate(
        "permalink",
        "info",
        "LC5-C-14",
        "autopilotLinkOnly",
        `Autopilot is on for "${name}": it starts only from the workflow's link with autopilot=true; the widget has no autopilot button.`,
        { name },
      ),
    );
  }

  const launchers = fileOf(evidence, "launcher.json");
  if (launchers.status === "ok" || launchers.status === "empty") {
    const targeting = records(launchers.json).filter((launcher) => {
      const action = launcher.launcherAction as Rec | undefined;
      return (
        action?.launcherType === "WORKFLOW_STEP" && action.toolId === sourceId
      );
    });
    gates.push(
      targeting.length > 0
        ? gate(
            "launcher",
            "info",
            "LC5-03",
            "launchersTarget",
            `${targeting.length} launcher(s) open "${name}": ${targeting
              .map((l) => text(l.name) ?? text(l.sourceId) ?? "?")
              .slice(0, 5)
              .join(
                ", ",
              )}. A launcher shows only where its own rules allow, and opens the workflow only when it passes its segments and visibility rule (above).`,
            { count: targeting.length, name },
          )
        : gate(
            "launcher",
            "info",
            "LC5-03",
            "launchersNone",
            `No launcher opens "${name}".`,
            { name },
          ),
    );
  }

  gates.push(
    gate(
      "launch-gate",
      "info",
      "LC5-04",
      "launchGate",
      "A launcher, Ask Dapty, an announcement, an auto-trigger and a step button open it only when it passes its segments and visibility rule (above); the widget list and a link do not check them again.",
    ),
  );
  return { gates, causes };
}
