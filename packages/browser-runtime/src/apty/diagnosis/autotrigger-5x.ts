/**
 * Why a 5.x workflow does not start by itself (SE flow WP8, S-AUTO).
 *
 * apty-dap @3f3adba, `packages/apps/player/src/main-content-script/` unless
 * marked `libs/`:
 * - the player auto-triggers from `stepsAutoTrigger[].attachedRule` only;
 *   the workflow-level `autoTrigger*` fields are not read
 *   (`libs/client/tool-items-schema/src/mappers/workflow.mapper.ts:89-93`);
 * - the attached rule must be true; a rule already true at page load counts
 *   as a rise, and `EVERY_TIME` needs a false → true rise
 *   (`tool-items/workflow/workflow-autotrigger.service.ts:47-78`);
 * - the frequency is read against the user's
 *   `toolsCompletionProgress.autoTriggerData.flows[sourceId][stepId]`: no
 *   record is eligible; `ONCE` or none never again; a day, week or month
 *   since the record by `libs/shared/core/src/utilities/date-diff-counter.ts:5-24`
 *   (`workflow-autotrigger.service.ts:100-125`);
 * - a restricted widget stops it (`:175-177`); an open Apty dialog or a
 *   stored run does too (`tool-items/active-dialog.service.ts:23-29`).
 */

import { card5x } from "./cards-5x.js";
import {
  fileOf,
  labelOf,
  makeGate,
  type Rec,
  records,
  text,
} from "./pack-kit.js";
import { RESTRICTION_FIX, restriction5x } from "./restriction-5x.js";
import { fixedInRelease } from "./rule-rows.js";
import { keptRows } from "./schema-causes.js";
import type { Group5x } from "./steps-5x.js";
import type { Cause, ClientEvidence, GateResult, LoadedFile } from "./types.js";

const DAY_MS = 1000 * 60 * 60 * 24;

/**
 * `date-diff-counter.ts` as the player computes it, in the browser's zone.
 * @internal
 */
export const dateDiff = {
  days: (start: Date, end: Date) =>
    Math.floor((end.getTime() - start.getTime()) / DAY_MS),
  weeks: (start: Date, end: Date) =>
    Math.floor((dateDiff.days(start, end) + start.getDay()) / 7),
  months: (start: Date, end: Date) =>
    end.getMonth() -
    start.getMonth() +
    12 * (end.getFullYear() - start.getFullYear()),
};

/**
 * Whether the player would auto-trigger again after `last`, by its frequency.
 * @internal
 */
export function eligibleAgain(
  last: string | undefined,
  frequency: unknown,
  now: Date,
): boolean {
  if (!last) return true;
  const start = new Date(last);
  switch (frequency) {
    case "EVERY_TIME":
      return true;
    case "ONCE_A_DAY":
      return dateDiff.days(start, now) >= 1;
    case "ONCE_A_WEEK":
      return dateDiff.weeks(start, now) >= 1;
    case "ONCE_A_MONTH":
      return dateDiff.months(start, now) >= 1;
    default:
      // ONCE, none, and anything unknown (it falls back to ONCE: libs/shared/core/src/types/rules.ts:22).
      return false;
  }
}

const gate = (
  id: GateResult["id"],
  status: GateResult["status"],
  ruleId: GateResult["ruleId"],
  reason: GateResult["reason"],
  detail: string,
  params: GateResult["params"] = {},
  evidence: string[] = [],
) =>
  makeGate(
    card5x(ruleId),
    id,
    status,
    ruleId,
    reason,
    detail,
    params,
    evidence,
  );

const cause = (
  ruleId: Cause["ruleId"],
  params: Cause["params"],
  summary: string,
  fix: string,
  evidence: string[] = [],
): Cause => ({
  ruleId,
  cardPageId: card5x(ruleId),
  params,
  summary,
  fix,
  evidence,
});

/** The user's file as loaded, when the case has one. */
function userFileOf(evidence: ClientEvidence): LoadedFile | undefined {
  return Object.values(evidence.files).find(
    (file) => /^users\/[^/]+\.json$/.test(file.name) && file.status === "ok",
  );
}

interface Trigger {
  ruleId: string;
  stepId: string;
  toolId?: string;
  frequency: unknown;
}

function triggersOf(workflow: Rec): Trigger[] {
  return records(workflow.stepsAutoTrigger).flatMap((entry) => {
    const rule = entry.attachedRule as Rec | undefined;
    const action = rule?.ruleAction as Rec | undefined;
    const details = action?.toolDetails as Rec | undefined;
    const meta = action?.metaData as Rec | undefined;
    const ruleId = text(rule?.id);
    const stepId = text(details?.stepId);
    const toolId = text(details?.toolId);
    return ruleId && stepId
      ? [
          {
            ruleId,
            stepId,
            ...(toolId ? { toolId } : {}),
            frequency: meta?.frequency,
          },
        ]
      : [];
  });
}

/**
 * The player starts the workflow the rule's action names, by its sourceId,
 * and only warns in the console when none has it (apty-dap @7136bd44
 * `tool-items/workflow/workflow-autotrigger.service.ts:188-197`,
 * `libs/client/workflow-engine/src/run/workflow-engine.service.ts:519-535`).
 */
function otherTarget(
  evidence: ClientEvidence,
  trigger: Trigger,
  sourceId: string,
  name: string,
): { gate: GateResult; cause: Cause } | undefined {
  if (!trigger.toolId || trigger.toolId === sourceId) return undefined;
  const file = fileOf(evidence, "workflow.json");
  if (file.status !== "ok") return undefined;
  const other = keptRows(file).find((w) => text(w.sourceId) === trigger.toolId);
  const target = trigger.toolId.slice(0, 8);
  const params: GateResult["params"] = other
    ? { name, other: labelOf(other), variant: "other" }
    : { name, target };
  const summary = other
    ? `The auto-trigger of "${name}" starts "${labelOf(other)}", not "${name}".`
    : `The auto-trigger of "${name}" starts workflow ${target}, which is not published, so nothing starts.`;
  return {
    gate: gate(
      "auto-trigger",
      "fail",
      "AT5-06",
      other ? "autoTriggerOther" : "autoTriggerNoTarget",
      summary,
      params,
    ),
    cause: cause(
      "AT5-06",
      params,
      summary,
      "In Studio, attach the auto-trigger rule to the step again so it starts this workflow, and publish.",
    ),
  };
}

const hasWorkflowLevelFields = (workflow: Rec) =>
  ["autoTriggerRuleId", "autoTriggerFrequency", "autoTriggerDelay"].some(
    (field) => workflow[field] !== null && workflow[field] !== undefined,
  );

/** The Auto-trigger rows for a 5.x workflow, with their causes. */
export function autoTriggerGroup5x(
  evidence: ClientEvidence,
  workflow: Rec,
  name: string,
  now: Date = new Date(),
): Group5x {
  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  const triggers = triggersOf(workflow);
  const sourceId = text(workflow.sourceId) ?? "";

  if (triggers.length === 0) {
    const unused = hasWorkflowLevelFields(workflow);
    const summary = unused
      ? `"${name}" has auto-trigger fields on the workflow itself, but the 5.x player reads only auto-trigger steps (stepsAutoTrigger), and it has none.`
      : `"${name}" has no auto-trigger step, so the player never starts it by itself.`;
    gates.push(
      gate(
        "auto-trigger",
        "fail",
        "AT5-01",
        unused ? "autoTriggerUnused" : "autoTriggerNone",
        summary,
        { name },
      ),
    );
    causes.push(
      cause(
        "AT5-01",
        { name, ...(unused ? { variant: "unused" } : {}) },
        summary,
        "In Studio, attach an auto-trigger rule to the step that should open, and publish again.",
      ),
    );
    return { gates, causes };
  }
  gates.push(
    gate(
      "auto-trigger",
      "pass",
      "AT5-01",
      "autoTriggerSteps",
      `${triggers.length} auto-trigger step(s).`,
      { count: triggers.length },
    ),
  );

  const ruleEval = evidence.ruleEval;
  for (const trigger of triggers) {
    const wrong = otherTarget(evidence, trigger, sourceId, name);
    if (wrong) {
      gates.push(wrong.gate);
      causes.push(wrong.cause);
      continue;
    }
    const ruleName = ruleEval?.names[trigger.ruleId] ?? trigger.ruleId;
    const result = ruleEval?.results[trigger.ruleId];
    if (result === false) {
      const fixedIn = fixedInRelease(ruleEval, trigger.ruleId);
      const summary = `The auto-trigger rule "${ruleName}" of "${name}" is false on this page, so it does not start.`;
      gates.push(
        gate(
          "auto-trigger-rule",
          "fail",
          "AT5-02",
          "autoTriggerRuleFalse",
          summary,
          { rule: ruleName, name },
        ),
      );
      causes.push(
        cause(
          "AT5-02",
          { rule: ruleName, name },
          summary,
          fixedIn
            ? `Update the Apty Client to ${fixedIn} or newer: it decides this rule the right way.`
            : "Check the rule's conditions against this page and user, and publish.",
        ),
      );
    } else if (result === true) {
      gates.push(
        trigger.frequency === "EVERY_TIME"
          ? gate(
              "auto-trigger-rule",
              "unknown",
              "AT5-02",
              "autoTriggerEveryTime",
              `The rule "${ruleName}" is true now. With "every time", the player starts the workflow when the rule becomes true, so a rule that stays true starts it once per page load.`,
              { rule: ruleName },
            )
          : gate(
              "auto-trigger-rule",
              "pass",
              "AT5-02",
              "autoTriggerRuleTrue",
              `The rule "${ruleName}" is true on this page (a rule true at page load counts as becoming true).`,
              { rule: ruleName },
            ),
      );
    } else {
      gates.push(
        gate(
          "auto-trigger-rule",
          "unknown",
          "AT5-02",
          "autoTriggerRuleUndecided",
          `The rule "${ruleName}" was not decided on this page.`,
          { rule: ruleName },
        ),
      );
    }
  }

  const userFile = userFileOf(evidence);
  if (!userFile) {
    gates.push(
      gate(
        "auto-trigger-frequency",
        "unknown",
        "AT5-03",
        "autoTriggerUserUnread",
        "Whether it already started for this user is in the user's own file, which needs the user's ID.",
      ),
    );
  } else {
    const flows = (
      (
        (userFile.json as Rec | undefined)?.toolsCompletionProgress as
          | Rec
          | undefined
      )?.autoTriggerData as Rec | undefined
    )?.flows as Rec | undefined;
    const records = (flows?.[sourceId] ?? {}) as Rec;
    for (const trigger of triggers) {
      const last = text(records[trigger.stepId]);
      const frequency = text(trigger.frequency) ?? "ONCE";
      if (!last) {
        gates.push(
          gate(
            "auto-trigger-frequency",
            "pass",
            "AT5-03",
            "autoTriggerNoRecord",
            "It has not auto-started for this user before.",
          ),
        );
      } else if (eligibleAgain(last, trigger.frequency, now)) {
        gates.push(
          gate(
            "auto-trigger-frequency",
            "pass",
            "AT5-03",
            "autoTriggerDue",
            `It last auto-started on ${last.slice(0, 10)}; with frequency ${frequency} it may start again.`,
            { date: last.slice(0, 10), frequency },
          ),
        );
      } else {
        const summary = `"${name}" already auto-started for this user on ${last.slice(0, 10)}, and its frequency is ${frequency}, so it does not start again${frequency === "ONCE" ? "" : " yet"}.`;
        gates.push(
          gate(
            "auto-trigger-frequency",
            "fail",
            "AT5-03",
            "autoTriggerSpent",
            summary,
            { name, date: last.slice(0, 10), frequency },
            [`${userFile.name}: autoTriggerData ${last}`],
          ),
        );
        causes.push(
          cause(
            "AT5-03",
            { name, date: last.slice(0, 10), frequency },
            summary,
            "This is expected for the frequency. To test again, use another user, or change the frequency in Studio.",
            [`${userFile.name}: autoTriggerData ${last}`],
          ),
        );
      }
    }
  }

  const restriction = restriction5x(evidence);
  if (restriction.state === "restricted") {
    const summary = `The restriction pattern "${restriction.pattern}" matches this page, so auto-trigger is off here.`;
    gates.push(
      gate(
        "restriction",
        "fail",
        "AT5-04",
        "autoTriggerRestrictedHere",
        summary,
        { pattern: restriction.pattern },
        [`app-data.json: restrictionPatterns contains ${restriction.pattern}`],
      ),
    );
    causes.push({
      ruleId: "AT5-04",
      cardPageId: card5x("AT5-04"),
      params: { pattern: restriction.pattern },
      summary,
      fix: RESTRICTION_FIX(restriction.pattern),
      evidence: [`page: ${restriction.pageUrl}`],
    });
  } else if (restriction.state === "open") {
    gates.push(
      gate(
        "restriction",
        "unknown",
        "AT5-04",
        "autoTriggerRestricted",
        `${restriction.count} restriction pattern(s) are set: on a page one matches, auto-trigger is off too.`,
        { count: restriction.count },
      ),
    );
  }
  gates.push(
    gate(
      "auto-trigger-dialog",
      "unknown",
      "AT5-05",
      "autoTriggerDialog",
      "An open Apty dialog or a running (even paused) workflow stops it: close any open Apty dialog or running workflow and reload.",
    ),
  );
  return { gates, causes };
}
