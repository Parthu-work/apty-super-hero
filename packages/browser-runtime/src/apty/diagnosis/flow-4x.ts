/**
 * The 4.x flow groups (SE flow WP9): the list (Item, Audience, Rules; rule
 * prefix FL4), auto-trigger and its history (AT4), launch and steps (FL4,
 * with the frames rows from `frames-4x.ts`). Each row names its
 * coverage-manifest condition and mirrors apty-assist `player3.0/src/` at
 * `bbb4cbc`. What only the player's closed libraries decide (rule truth,
 * element selection and jQuery types, the activity of a frame that is not
 * a URI or CSS/XPath anchor page) is "?" with its inputs
 * (AUDIT-CORRECTIONS D6.7).
 */
import {
  type AptyVersion,
  type CheckGroup,
  changedIn4x,
  constantScriptResult,
  groupsForVersion,
  IGNORE_DOM_FROM,
  NEW_TAB_FIX_FROM,
  SVAL_FROM,
  type SymptomId,
} from "@apty/agent-core";
import { card4x } from "./cards-4x.js";
import {
  type CheckGroupPack,
  collect,
  type FilesContext,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { closestNamesLine } from "./closest-names.js";
import {
  flowNames,
  flowStepsFile,
  resolveFlows,
} from "./content-not-visible-4x.js";
import {
  chainOf4x,
  type ElementWhere4x,
  elementWhere4x,
  type FramePlace4x,
  framePath4x,
  placeText,
} from "./element-frames-4x.js";
import { frameFindings, frameVerdict, milestoneFrames } from "./frames-4x.js";
import { ignoreTargetFinding4x } from "./ignore-dom.js";
import { activeSegments4x, schedule4x } from "./item-gates-4x.js";
import { locale4x, ssoGated } from "./load-4x.js";
import {
  emptyAs,
  fileOf,
  given,
  isRec,
  jsonOf,
  listKnown,
  notThere,
  type Rec,
  records,
  tagNameIn,
  text,
} from "./pack-kit.js";
import {
  asksClient,
  autoTriggerHistory,
  clientVersionOf4x,
  type ElementOnPage,
  type PageFacts4x,
  permalinkOf,
  resumedRun,
  unknownRelease4x,
} from "./page-facts-4x.js";
import {
  flowsFromServer4x,
  openUnlessFlagsRead,
  type Publishing4x,
  publishing4x,
  stepsFromServer4x,
} from "./publishing-4x.js";
import { regexOutcomeOf } from "./regex-outcomes.js";
import { inputsSentence, ruleInputs4x } from "./rule-inputs-4x.js";
import {
  boundText,
  contentLanguages4x,
  languageBound,
  type SelectorFormat,
} from "./selector-language.js";
import {
  cssShadowRow4x,
  livesInShadow4x,
  pickedShadowRows4x,
  type StepShadow4x,
  shadowSupportRow4x,
} from "./shadow-4x.js";
import { smartCanvasFindings } from "./smart-canvas-4x.js";
import { startOf4x, startPageFinding4x } from "./start-page-4x.js";
import { stepOptionFindings4x } from "./step-options-4x.js";
import { stepTimingFinding4x, workflowWait4x } from "./step-watch-4x.js";
import type { LoadedFile, RuleId } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

interface Flow4xInput extends GroupInputBase {
  page: PageFacts4x;
}

const V: AptyVersion = "4.x";

interface Ctx {
  input: Flow4xInput;
  flow: Rec;
  id: string;
  name: string;
  locale?: string;
  flags: unknown;
  publishing: boolean;
  sso: boolean;
  /** The Client version running here; undefined when not read. */
  release: string | undefined;
}

/** rules.json's rules, when it was read: an empty list is read too. */
const rulesOf = (input: Flow4xInput): Rec[] | undefined => {
  const file = fileOf(input.evidence, "rules.json");
  return listKnown(file) ? records(file.json) : undefined;
};

/** A-3/A-4: the rule's inputs the Agent decided and those left open, for a row's reason. */
const inputsOf = (ctx: Ctx, rule: Rec | undefined) =>
  rule ? inputsSentence(ruleInputs4x(rule, ctx.input.page)) : "";

const unreadable = (file: LoadedFile, sso: boolean) =>
  sso && file.status !== "ok"
    ? "This tenant's content is login-protected; the Agent sends no cookies."
    : `${file.name} was not read (${file.status}).`;

/**
 * F4-01. With publishing off a flow missing from flow.json is a candidate:
 * the player may have it from the Assist server after a language change.
 */
function flowFileFindings(
  input: Flow4xInput,
  sso: boolean,
  publishing: Publishing4x,
): { findings: Finding[]; flow?: Rec } {
  const file = fileOf(input.evidence, "flow.json");
  const base = {
    ruleId: "FL4-F4-01" as RuleId,
    condition: "F4-01",
    group: "Item" as CheckGroup,
    subject: "flow.json",
  };
  if (file.status === "empty" || notThere(file)) {
    return {
      findings: [
        {
          ...base,
          label: "flow.json holds no flow",
          ...(publishing === "off"
            ? {
                status: "unknown",
                candidate: true,
                reason: `flow.json ${emptyAs(file)}. ${flowsFromServer4x("any flow")}`,
              }
            : {
                status: "fail",
                reason: `No flow is published in this environment: flow.json ${emptyAs(file)}.`,
              }),
          fix: "In 4.x Studio, publish the flow to this environment, then reload.",
          evidence: [`flow.json: ${notThere(file) ? "HTTP 404" : "[]"}`],
        },
      ],
    };
  }
  if (file.status !== "ok") {
    return {
      findings: [
        {
          ...base,
          label: "flow.json: not read",
          status: "unknown",
          reason: unreadable(file, sso),
        },
      ],
    };
  }
  const flows = records(file.json);
  if (!input.query) {
    return {
      findings: [
        {
          ...base,
          label: `flow.json read (${flows.length} flows); name the flow to check it`,
          status: "info",
        },
      ],
    };
  }
  const matches = resolveFlows(flows, input.query);
  if (matches.length === 0) {
    return {
      findings: [
        {
          ...base,
          label: `"${input.query}" is not in flow.json`,
          ...(publishing === "off"
            ? {
                status: "unknown",
                candidate: true,
                reason: `No flow named "${input.query}" is in flow.json. ${flowsFromServer4x("it")}`,
              }
            : {
                status: "fail",
                reason: `No flow named "${input.query}" is in flow.json: it is not published in this environment.`,
              }),
          fix: "In 4.x Studio, publish the flow to this environment (check its name), then reload.",
          evidence: [
            `flow.json: ${flows.length} flow(s), none named "${input.query}"`,
            ...closestNamesLine(
              "flow.json",
              input.query,
              flows.flatMap((flow) => flowNames(flow)),
            ),
          ],
          subject: input.query,
        },
      ],
    };
  }
  if (matches.length > 1) {
    return {
      findings: [
        {
          ...base,
          label: `${matches.length} flows match "${input.query}"`,
          status: "unknown",
          reason: `${matches.length} flows match "${input.query}": ${matches.map((m) => flowNames(m)[0] ?? String(m.id)).join(", ")}. Name one.`,
          subject: input.query,
        },
      ],
    };
  }
  const flow = matches[0] as Rec;
  return {
    flow,
    findings: [
      {
        ...base,
        label: `"${flowNames(flow)[0] ?? String(flow.id)}" is in flow.json`,
        status: "pass",
        subject: String(flow.id),
      },
    ],
  };
}

const localeName = (ctx: Ctx): string | undefined => {
  const names = isRec(ctx.flow.name) ? ctx.flow.name : undefined;
  if (!names)
    return typeof ctx.flow.name === "string" ? ctx.flow.name : undefined;
  return ctx.locale ? text(names[ctx.locale]) : undefined;
};

/** F4-03 (`tool-list.selectors.ts:34-35`): with publishing on, the list needs `name[currentLocaleId]`. */
function nameFinding(
  ctx: Ctx,
  group: CheckGroup,
  ruleId: RuleId,
  condition: string,
): Finding {
  const names = isRec(ctx.flow.name) ? ctx.flow.name : {};
  const locales = Object.keys(names).filter((k) => text(names[k]));
  const base = { ruleId, condition, group, subject: ctx.id };
  if (!ctx.locale) {
    return {
      ...base,
      label: `"${ctx.name}" has a name for locale ${locales.join(", ") || "none"}`,
      status: "unknown",
      reason: `The flow shows only for users whose language is locale ${locales.join(", ") || "(none)"}; the page's language was not read.`,
    };
  }
  if (localeName(ctx)) {
    return {
      ...base,
      label: `"${ctx.name}" has a name in locale ${ctx.locale}`,
      status: "pass",
    };
  }
  return {
    ...base,
    label: `"${ctx.name}" has no name in this user's language`,
    status: "fail",
    reason: `"${ctx.name}" has no name for locale ${ctx.locale}, the language the 4.x player uses here, so it is ${group === "Item" ? "left out of the widget list" : "not available: the player shows the flow-error message"}.`,
    fix: "In 4.x Studio, translate the flow's name into this language, publish and reload.",
    evidence: [`flow.json: name has locale ${locales.join(", ") || "none"}`],
  };
}

/** F4-04 / F4-79 (`announcement.helpers.ts:29-32,59-92`): the schedule filters only the list. */
function scheduleFinding(ctx: Ctx): Finding | undefined {
  const s = schedule4x(ctx.flow, ctx.input.now);
  if (s.kind === "off") return undefined;
  const base = {
    ruleId: "FL4-F4-04" as RuleId,
    condition: "F4-04",
    group: "Item" as CheckGroup,
    subject: ctx.id,
  };
  switch (s.kind) {
    case "no-zone":
      return {
        ...base,
        ruleId: "FL4-F4-79",
        condition: "F4-79",
        label: `"${ctx.name}" is scheduled with no time zone`,
        status: "fail",
        reason: `"${ctx.name}" is scheduled but its time zone is empty, so the 4.x player hides it from the list.`,
        fix: "In 4.x Studio, set the schedule's time zone, publish and reload.",
        evidence: ["flow.json: scheduleEnabled, timeZone empty"],
      };
    case "bad-zone":
      return {
        ...base,
        ruleId: "FL4-F4-79",
        condition: "F4-79",
        label: `"${ctx.name}" has an invalid time zone`,
        status: "fail",
        reason: `"${ctx.name}" is scheduled in the time zone "${s.zone}", which the player cannot read, so it drops the flow from the list.`,
        fix: "In 4.x Studio, pick a valid time zone, publish and reload.",
        evidence: [`flow.json: timeZone = ${s.zone}`],
      };
    case "edge":
      return {
        ...base,
        label: `"${ctx.name}" is near the edge of its schedule`,
        status: "unknown",
        candidate: true,
        reason: `"${ctx.name}" is shown only ${s.window}; today is within a day of that window's edge, so it depends on the user's clock.`,
        evidence: [`flow.json: schedule ${s.window}`],
      };
    case "outside":
      return {
        ...base,
        label: `"${ctx.name}" is outside its schedule`,
        status: "fail",
        reason: `"${ctx.name}" is scheduled ${s.window}, so the widget does not list it now.`,
        fix: "In 4.x Studio, change the flow's schedule, publish and reload.",
        evidence: [`flow.json: schedule ${s.window}`],
      };
    default:
      return {
        ...base,
        label: `"${ctx.name}" is within its schedule`,
        status: "pass",
      };
  }
}

/** F4-05 (`tool-list.component.tsx:115-123`). */
const hideFinding = (ctx: Ctx): Finding =>
  ctx.flow.hideInWidget
    ? {
        ruleId: "FL4-F4-05",
        condition: "F4-05",
        group: "Item",
        label: `"${ctx.name}" is hidden from the widget`,
        status: "fail",
        reason: `"${ctx.name}" is hidden from the widget (flow.json hideInWidget).`,
        fix: "In 4.x Studio, clear the flow's hide-in-widget option, publish and reload.",
        evidence: [
          `flow.json: hideInWidget = ${String(ctx.flow.hideInWidget)}`,
        ],
        subject: ctx.id,
      }
    : {
        ruleId: "FL4-F4-05",
        condition: "F4-05",
        group: "Item",
        label: `"${ctx.name}" is not hidden from the widget`,
        status: "pass",
        subject: ctx.id,
      };

/** F4-08, D-29 (`group-content.selector.ts:9-24`, `group-content.effects.ts:50-61`). */
function tagsFinding(ctx: Ctx): Finding {
  const base = {
    ruleId: "FL4-F4-08" as RuleId,
    condition: "F4-08",
    group: "Item" as CheckGroup,
    subject: ctx.id,
  };
  if (!flagOn(ctx.flags, "clientGroupContent")) {
    return {
      ...base,
      label: "Tags: do not apply (group content is off)",
      status: "info",
    };
  }
  const tags = fileOf(ctx.input.evidence, "tags.json");
  if (tags.status !== "ok") {
    return {
      ...base,
      label: "Tags: tags.json not read",
      status: "unknown",
      reason: unreadable(tags, ctx.sso),
    };
  }
  const holding = records(tags.json).filter((t) =>
    (Array.isArray(t.flows) ? t.flows : []).some((f) => String(f) === ctx.id),
  );
  if (holding.length === 0) {
    return { ...base, label: `"${ctx.name}" is in no tag`, status: "pass" };
  }
  const named = (t: Rec) => tagNameIn(t, ctx.locale);
  const shown = holding.filter(named);
  if (shown.length > 0) {
    return {
      ...base,
      label: `"${ctx.name}" is listed under the tag ${shown.map(named).join(", ")}, not in the flat list`,
      ...(ctx.input.symptoms.includes("S-LIST")
        ? {
            status: "unknown" as const,
            candidate: true,
            reason: `With group content on, the widget lists "${ctx.name}" only inside its tag, so it is missing from the list the widget opens with.`,
            fix: `In the widget, open ${shown.map(named).join(" or ")}. To list it on its own, take it out of the tag in 4.x Studio and publish.`,
          }
        : { status: "info" as const }),
    };
  }
  return {
    ...base,
    label: `"${ctx.name}" is only in tags with no name in this language`,
    status: ctx.locale ? "fail" : "unknown",
    reason: `"${ctx.name}" is in ${holding.length} tag(s) with no name ${ctx.locale ? `for locale ${ctx.locale}` : "in the page's language (not read)"}; a tagged flow leaves the flat list and an untranslated tag is not shown, so the flow disappears.`,
    fix: "In 4.x Studio, translate the tag's name or remove the flow from the tag, publish and reload.",
    evidence: holding.map((t) => `tags.json: tag ${String(t.id)}`),
  };
}

/** F4-02 (`segments.selectors.ts:55-70`, `tool-list.selectors.ts:31-33`). */
function audienceFinding(ctx: Ctx, ruleId: RuleId = "FL4-F4-02"): Finding {
  const base = {
    ruleId,
    condition: "F4-02",
    group: "Audience" as CheckGroup,
    subject: ctx.id,
  };
  const file = fileOf(ctx.input.evidence, "segments.json");
  if (!listKnown(file)) {
    return {
      ...base,
      label: "Segments: not read",
      status: "unknown",
      reason: unreadable(file, ctx.sso),
    };
  }
  const segments = records(file.json);
  if (segments.length === 0) {
    return {
      ...base,
      label: "No segments: every user gets every flow",
      status: "pass",
    };
  }
  const active = activeSegments4x(ctx.input.page, segments);
  const lists = (s: Rec) =>
    (Array.isArray(s.flows) ? s.flows : []).some((f) => String(f) === ctx.id);
  const listing = segments
    .filter(lists)
    .map((s) => text(s.name) ?? String(s.id));
  const session = " (for this browser session)";
  if (active.ids.size > 0) {
    const activeListing = segments.filter(
      (s) => active.ids.has(String(s.id)) && lists(s),
    );
    if (activeListing.length > 0) {
      return {
        ...base,
        label: `"${ctx.name}" is in an active segment${session}`,
        status: "pass",
        source: "page",
      };
    }
    if (active.known) {
      return {
        ...base,
        label: `"${ctx.name}" is in none of this user's segments${session}`,
        status: "fail",
        source: "page",
        reason: `This user matches ${[...active.ids].map((id) => text(segments.find((s) => String(s.id) === id)?.name) ?? id).join(", ")}, none of which lists "${ctx.name}"${listing.length ? ` (it is in ${listing.join(", ")})` : ""}, so the player leaves it out.`,
        fix: "In 4.x Studio, add the flow to the user's segment, publish and reload.",
        evidence: [`segments.json: ${segments.length} segments`],
      };
    }
  }
  if (active.known && active.ids.size === 0) {
    return {
      ...base,
      label: `This user matches no segment, so every flow is available${session}`,
      status: "pass",
      source: "page",
    };
  }
  return {
    ...base,
    label: `Segments decide in the browser: ${active.open.join(", ")}`,
    status: "unknown",
    candidate: listing.length < segments.length,
    source: "page",
    reason: `"${ctx.name}" is ${listing.length ? `in ${listing.join(", ")}` : "in no segment"}; a user who matches any other segment does not get it, and a user who matches none gets every flow. Whether this user matches ${active.open.join(", ")} is decided by the tenant's segment script.`,
  };
}

/** F4-06 (`rule-engine.helpers.ts:45-68`, `tool-list.selectors.ts:44-46`): fail-open, "?" until O-3. */
function visibilityFinding(ctx: Ctx): Finding | undefined {
  const attached = ctx.flow.attachedRule as Rec | undefined;
  if (attached?.id == null) return undefined;
  const ruleId = String(attached.id);
  const base = {
    ruleId: "FL4-F4-06" as RuleId,
    condition: "F4-06",
    group: "Rules" as CheckGroup,
    subject: ctx.id,
  };
  const known = rulesOf(ctx.input);
  const rule = known?.find((r) => String(r.id) === ruleId);
  if (known && !rule) {
    return {
      ...base,
      label: `Rule ${ruleId} is not in rules.json, so it never hides "${ctx.name}"`,
      status: "pass",
    };
  }
  const action = text(
    ((attached.ruleAction as Rec | undefined)?.metaData as Rec | undefined)
      ?.action,
  );
  return {
    ...base,
    label: `Rule ${text(rule?.name) ?? ruleId} decides whether "${ctx.name}" is listed`,
    status: "unknown",
    candidate: true,
    reason: `The visibility rule ${text(rule?.name) ?? ruleId}${action ? ` (action ${action})` : ""} is run by the player's rule engine; ${action === "Hide" ? "if it is true" : "if it is false"}, the flow is left out of the list.${inputsOf(ctx, rule)}`,
    evidence: [`flow.json: attachedRule.id = ${ruleId}`],
  };
}

const autoRules = (flow: Rec) =>
  records(flow.stepsAttachedRules).filter((s) => {
    const action = (s.attachedRule as Rec | undefined)?.ruleAction as
      | Rec
      | undefined;
    return !s.isDecisionStep && action?.type === "AutoTrigger";
  });

const actionOf = (s: Rec) =>
  ((s.attachedRule as Rec | undefined)?.ruleAction ?? {}) as Rec;
const metaOf = (s: Rec) => (actionOf(s).metaData ?? {}) as Rec;
const toolOf = (s: Rec) => (actionOf(s).toolDetails ?? {}) as Rec;

/**
 * AT4-01: the player plays the flow the rule's action names, not the one
 * the rule is attached to, and shows its flow-error message when it knows
 * none by that id (`rule-engine.effects.ts:256-284,313-331`,
 * `flows.effects.ts:574-601`).
 */
function otherTarget(ctx: Ctx, trigger: Rec): Finding | undefined {
  const target = toolOf(trigger).toolId;
  if (String(target) === ctx.id) return undefined;
  const flows = records(jsonOf(ctx.input.evidence, "flow.json"));
  const other = flows.find((f) => String(f.id) === String(target));
  return {
    ruleId: "AT4-01" as RuleId,
    condition: "AT4-01",
    group: "Auto-trigger",
    label: `The auto-trigger starts "${ctx.name}"`,
    status: "fail",
    reason: other
      ? `The auto-trigger of "${ctx.name}" starts "${flowNames(other)[0] ?? String(target)}", not "${ctx.name}".`
      : `The auto-trigger of "${ctx.name}" starts workflow ${given(target)}, which is not published, so the player shows its workflow error instead.`,
    fix: "In 4.x Studio, attach the auto-trigger rule to the step again so it starts this workflow, publish and reload.",
    evidence: [`flow.json: toolDetails.toolId = ${given(target)}`],
  };
}

/** Why a workflow does not start by itself is no more than possible until the message says it should have. */
const asPossible = (
  f: Finding,
  autoStart: Flow4xInput["autoStart"],
): Finding =>
  f.status === "fail" &&
  (autoStart === "no" || (autoStart === "maybe" && f.condition === "F4-20"))
    ? { ...f, status: "unknown", candidate: true }
    : f;

/** The auto-trigger rows (F4-20, F4-21, F4-22/F4-70, F4-63, F4-66, F4-67, F4-68, F4-69). */
function autoTriggerFindings(ctx: Ctx, steps: Rec[] | undefined): Finding[] {
  const out: Finding[] = [];
  const triggers = autoRules(ctx.flow);
  const at = (condition: string, group: CheckGroup = "Auto-trigger") => ({
    ruleId: `AT4-${condition}` as RuleId,
    condition,
    group,
    subject: ctx.id,
  });
  if (triggers.length === 0) {
    out.push({
      ...at("F4-20"),
      label: `"${ctx.name}" has no auto-trigger rule`,
      status: "fail",
      reason: `No step of "${ctx.name}" has an auto-trigger rule (stepsAttachedRules with an AutoTrigger action), so the 4.x player never starts it by itself.`,
      fix: "In 4.x Studio, attach an auto-trigger rule to the flow's step, publish and reload.",
      evidence: ["flow.json: stepsAttachedRules has no AutoTrigger action"],
    });
    return out;
  }
  const known = rulesOf(ctx.input);
  const ruleIds = triggers.map((t) => given((t.attachedRule as Rec).id));
  const missing = known
    ? ruleIds.filter((id) => !known.some((r) => String(r.id) === id))
    : [];
  out.push(
    missing.length === ruleIds.length
      ? {
          ...at("F4-20"),
          label: `The auto-trigger rule is not in rules.json`,
          status: "fail",
          reason: `"${ctx.name}"'s auto-trigger rule ${missing.join(", ")} is not in rules.json, so it never runs and the flow never starts by itself.`,
          fix: "In 4.x Studio, publish the rule again (or re-attach it), then reload.",
          evidence: missing.map((id) => `rules.json: no rule ${id}`),
        }
      : {
          ...at("F4-20"),
          label: `Auto-trigger rule ${ruleIds.join(", ")}: decided by the player's rule engine`,
          status: "unknown",
          candidate: true,
          reason: `"${ctx.name}" auto-starts when rule ${ruleIds.join(", ")} is true on the page; the player's rule engine decides that.${ruleIds
            .map((id) => {
              const inputs = inputsOf(
                ctx,
                known?.find((r) => String(r.id) === id),
              );
              return inputs && ruleIds.length > 1
                ? ` Rule ${id}:${inputs}`
                : inputs;
            })
            .join("")}`,
          evidence: ruleIds.map((id) => `flow.json: auto-trigger rule ${id}`),
        },
  );

  for (const [i, trigger] of triggers.entries()) {
    const wrong = otherTarget(ctx, trigger);
    if (wrong) out.push({ ...wrong, subject: `${ctx.id}:target:${i}` });
  }

  // F4-69 (rule-engine.effects.ts:259-284): every flow in file order, first passing one wins.
  const flows = records(jsonOf(ctx.input.evidence, "flow.json"));
  const before = flows
    .slice(
      0,
      flows.findIndex((f) => String(f.id) === ctx.id),
    )
    .filter((f) => autoRules(f).length > 0);
  if (before.length > 0) {
    out.push({
      ...at("F4-69"),
      label: `${before.length} flow(s) earlier in flow.json also auto-trigger`,
      status: "unknown",
      candidate: true,
      reason: `Only the first flow in flow.json whose auto-trigger rule is true fires, with no segment, schedule or hide check: ${before.map((f) => flowNames(f)[0] ?? String(f.id)).join(", ")} come(s) first and fire(s) instead when their rule is true.`,
      evidence: before.map(
        (f) => `flow.json: ${String(f.id)} before ${ctx.id}`,
      ),
    });
  }
  if (ctx.locale && !localeName(ctx)) {
    out.push({
      ...at("F4-69"),
      label: `"${ctx.name}" has no name in this language: the trigger errors and is recorded`,
      status: "fail",
      reason: `When "${ctx.name}" auto-triggers, the player finds no name for locale ${ctx.locale}, shows the flow-error message, and still records the trigger, so it does not retry.`,
      fix: "In 4.x Studio, translate the flow's name, publish and reload.",
      subject: `${ctx.id}:name`,
    });
  }

  // F4-66, F4-63: a user ID must be resolved before any auto-trigger.
  const appData = jsonOf(ctx.input.evidence, "app-data.json");
  const ident =
    isRec(appData) && isRec(appData.userIdentification)
      ? appData.userIdentification
      : undefined;
  const type = text(ident?.type);
  out.push(
    !ident
      ? {
          ...at("F4-66"),
          label: "No user identification: auto-trigger never runs",
          status: appData === undefined ? "unknown" : "fail",
          reason:
            appData === undefined
              ? "app-data.json was not read, so how the player identifies the user is not known."
              : "app-data.json sets no user identification, so the 4.x player never loads the user's progress and no flow auto-triggers.",
          fix: "In 4.x Admin, set the application's user identification, publish and reload.",
        }
      : {
          ...at("F4-66"),
          label: `User identification: ${type ?? "?"}`,
          status: type === "letznavId" ? "pass" : "unknown",
          reason:
            type === "Custom"
              ? `The user ID is the segment-script key "${text(ident.value) ?? "?"}"; if the page does not set it, no flow auto-triggers.`
              : type === "ApplicationID"
                ? "The user ID comes from the application's session; if it is not resolved, no flow auto-triggers."
                : type === "letznavId"
                  ? undefined
                  : `The identification type "${type ?? ""}" is not one the player knows, so it throws and no flow auto-triggers.`,
        },
  );
  out.push({
    ...at("F4-63", "User history"),
    label: `User ID source: ${type ?? "not set"}`,
    status: "info",
  });

  // F4-67, F4-68, F4-21: the trigger history in host localStorage.
  const history = autoTriggerHistory(ctx.input.page.persistentFractions);
  out.push({
    ...at("F4-67", "User history"),
    label: history
      ? "Auto-trigger history: this browser's local storage"
      : "Auto-trigger history: not read",
    status: history ? "info" : "unknown",
    source: "page",
    reason:
      "The 4.x player keeps auto-trigger history only in this browser and site's local storage, never in the user file: another browser, cleared storage or another site starts fresh.",
  });
  if (history) {
    for (const trigger of triggers) {
      const tool = toolOf(trigger);
      const flowId = String(tool.toolId ?? ctx.id);
      const stepId = String(tool.stepId ?? "");
      const last = history.flows[flowId]?.[stepId];
      const frequency = text(metaOf(trigger).frequency);
      if (!last) {
        out.push({
          ...at("F4-68"),
          label: "Not auto-triggered before in this browser",
          status: "pass",
          source: "page",
          subject: `${ctx.id}:${stepId}`,
        });
        continue;
      }
      const date = new Date(last).toISOString().slice(0, 10);
      const repeating = ["Once A Day", "Once A Week", "Once A Month"].includes(
        frequency ?? "",
      );
      out.push({
        ...at(repeating ? "F4-21" : "F4-68"),
        label: `Already auto-triggered on ${date}`,
        status: "fail",
        source: "page",
        reason: repeating
          ? `"${ctx.name}" already auto-triggered on ${date} in this browser; its frequency is "${frequency}", but the 4.x player compares the dates the wrong way round, so it will not auto-start again for this user here.`
          : `"${ctx.name}" already auto-triggered on ${date} in this browser and its frequency is "${frequency ?? "Once"}", so it will not auto-start again here.`,
        fix: "The history is per browser and site: test in a new private window or a fresh browser profile, where the workflow has not started yet. For a real repeat in 4.x, launch the flow another way.",
        evidence: [
          `localStorage: autoTriggerData.flows[${flowId}][${stepId}] = ${date}`,
        ],
        subject: `${ctx.id}:${stepId}`,
      });
    }
  }

  // F4-22 / F4-70 (rule-engine.effects.ts:313-342).
  const delay = Math.max(...triggers.map((t) => Number(metaOf(t).delay) || 0));
  const run = resumedRun(ctx.input.page.sessionFractions);
  const busy = run?.stepId !== undefined;
  out.push({
    ...at("F4-70"),
    label: busy
      ? "A flow is already running in this tab: the trigger waits"
      : delay > 0
        ? `The trigger waits ${delay} s`
        : "No trigger delay",
    status: busy ? "fail" : delay > 0 ? "unknown" : "info",
    candidate: delay > 0 && !busy,
    source: busy ? "page" : "agent",
    ...(busy
      ? {
          reason: `Flow ${run?.flowId ?? "?"} is in progress in this tab, so after its delay the auto-trigger does not start "${ctx.name}".`,
          fix: "Finish or cancel the running flow, then reload.",
        }
      : delay > 0
        ? {
            reason: `Each re-evaluation during the ${delay} s delay restarts the timer, so on a busy page the trigger may never fire (read from code, not confirmed).`,
          }
        : {}),
  });
  if (steps) {
    for (const trigger of triggers) {
      const stepId = toolOf(trigger).stepId;
      if (
        stepId != null &&
        !steps.some((s) => String(s.id) === String(stepId))
      ) {
        out.push({
          ruleId: "FL4-F4-76",
          condition: "F4-76",
          group: "Auto-trigger",
          label: `The auto-trigger names step ${String(stepId)}, which the flow no longer has`,
          status: "fail",
          reason: `"${ctx.name}"'s auto-trigger starts at step ${String(stepId)}, which is not in ${flowStepsFile(ctx.id)}, so the player has no step to show and raises the error after the wait time.`,
          fix: "In 4.x Studio, re-attach the auto-trigger rule to an existing step, publish and reload.",
          subject: `${ctx.id}:${String(stepId)}`,
        });
      }
    }
  }
  return out;
}

function stepsFileFindings(ctx: Ctx): { findings: Finding[]; steps?: Rec[] } {
  const file = fileOf(ctx.input.evidence, flowStepsFile(ctx.id));
  const group: CheckGroup = ctx.input.symptoms.includes("S-LAUNCH")
    ? "Launch"
    : "Steps";
  const base = {
    ruleId: "FL4-F4-23" as RuleId,
    condition: "F4-23",
    group,
    subject: `${ctx.id}:steps`,
  };
  if (!ctx.publishing) {
    return {
      findings: [
        {
          ...base,
          group: "Steps",
          label: `Not used: ${flowStepsFile(ctx.id)} (the steps come from the legacy server with publishing off)`,
          status: "info",
          reason: stepsFromServer4x(flowStepsFile(ctx.id)),
        },
      ],
    };
  }
  if (file.status === "empty") {
    return {
      findings: [
        {
          ...base,
          label: `${flowStepsFile(ctx.id)} has no steps`,
          status: "fail",
          reason: `${flowStepsFile(ctx.id)} is empty, so launching "${ctx.name}" is cancelled silently.`,
          fix: "In 4.x Studio, check the flow's steps, publish and reload.",
          evidence: [`${flowStepsFile(ctx.id)}: []`],
        },
      ],
      steps: [],
    };
  }
  if (file.status !== "ok") {
    return {
      findings: [
        {
          ...base,
          label: `${flowStepsFile(ctx.id)}: not read`,
          status: "unknown",
          reason: unreadable(file, ctx.sso),
        },
      ],
    };
  }
  if (!Array.isArray(file.json)) {
    return {
      findings: [
        {
          ...base,
          label: `${flowStepsFile(ctx.id)} is not a list of steps`,
          status: "fail",
          reason: `${flowStepsFile(ctx.id)} is not a list of steps, so the 4.x player fails to load "${ctx.name}".`,
          fix: "In 4.x Studio, publish the flow again so its steps file is rebuilt, then reload.",
        },
      ],
    };
  }
  const steps = records(file.json);
  return {
    findings: [
      steps.length === 0
        ? {
            ...base,
            label: `${flowStepsFile(ctx.id)} has no steps`,
            status: "fail",
            reason: `${flowStepsFile(ctx.id)} has no steps, so launching "${ctx.name}" is cancelled silently.`,
            fix: "In 4.x Studio, check the flow's steps, publish and reload.",
          }
        : {
            ...base,
            label: `${flowStepsFile(ctx.id)}: ${steps.length} steps`,
            status: "pass",
          },
    ],
    steps,
  };
}

/** Launch rows (F4-23 name, F4-26, F4-27, F4-77, F4-78, F4-83). */
function launchFindings(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  const recovery = flagOn(ctx.flags, "brokenWorkflowRecovery");
  const name = nameFinding(ctx, "Launch", "FL4-F4-23", "F4-23");
  if (name.status === "fail" && recovery) {
    name.reason = `${name.reason} With broken-workflow recovery on, the error message is suppressed, so nothing visible happens.`;
  }
  out.push(name);

  const permalink = permalinkOf(ctx.input.page.url);
  if (permalink) {
    const base = {
      ruleId: "FL4-F4-27" as RuleId,
      condition: "F4-27",
      group: "Launch" as CheckGroup,
      source: "page" as const,
      subject: `${ctx.id}:permalink`,
    };
    if (permalink.invalid) {
      out.push({
        ...base,
        label: "The page's Apty link is not valid",
        status: "fail",
        reason: `The page's aptyref "${permalink.invalid}" is not WF-<id>[-<step>] with a valid short ID, so the player ignores it.`,
        fix: "Copy the flow's link again from 4.x Studio.",
      });
    } else if (permalink.flowExternalId) {
      const flows = records(jsonOf(ctx.input.evidence, "flow.json"));
      const target = flows.find(
        (f) => f.externalUniqueId === permalink.flowExternalId,
      );
      if (!target) {
        out.push({
          ...base,
          label: `The link names ${permalink.flowExternalId}, which no flow has`,
          status: "fail",
          reason: `No flow in flow.json has the external ID ${permalink.flowExternalId}, so the link fails silently.`,
          fix: "Copy the flow's link again from 4.x Studio, or publish the flow to this environment.",
          evidence: [
            `flow.json: no externalUniqueId ${permalink.flowExternalId}`,
          ],
        });
      } else {
        out.push({
          ...base,
          label: `The link opens "${flowNames(target)[0] ?? String(target.id)}"`,
          status: "pass",
        });
        out.push({
          ruleId: "FL4-F4-83",
          condition: "F4-83",
          group: "Launch",
          label: "Link checked before segments or language may load",
          status: "unknown",
          candidate: true,
          reason:
            "The player checks the link on every flow load, which can come before segments (then any flow plays) or before the language (then the error message may show); read from code, not confirmed.",
          subject: `${ctx.id}:race`,
        });
      }
    }
  }
  out.push(
    text(ctx.flow.externalUniqueId)
      ? {
          ruleId: "FL4-F4-77",
          condition: "F4-77",
          group: "Launch",
          label: `External ID ${String(ctx.flow.externalUniqueId)} (links and messages)`,
          status: "info",
          subject: ctx.id,
        }
      : {
          ruleId: "FL4-F4-77",
          condition: "F4-77",
          group: "Launch",
          label: `"${ctx.name}" has no external ID`,
          status: "unknown",
          candidate: true,
          reason: `A launch by message or link finds a flow by its external ID; "${ctx.name}" has none, so such a launch shows the error message.`,
          subject: ctx.id,
        },
  );
  out.push({
    ruleId: "FL4-F4-26",
    condition: "F4-26",
    group: "Launch",
    label: "An announcement button needs the name and an active segment",
    status: "info",
    subject: ctx.id,
  });
  out.push(...smartCanvasFindings(ctx.input.evidence, ctx.id, ctx.id));
  out.push({
    ruleId: "FL4-F4-78",
    condition: "F4-78",
    group: "Launch",
    label: ctx.flow.enableAutopilot
      ? "Autopilot is on (main-window steps only)"
      : "Autopilot is off: no autopilot button in the list",
    status: "info",
    subject: ctx.id,
  });
  return out;
}

const STEP_TYPES: Record<number, string> = {
  1: "element selection",
  2: "custom script",
  3: "CSS",
  4: "XPath",
  5: "jQuery",
};

const queryParam = (
  url: string | undefined,
  name: string,
): string | undefined => {
  if (!url) return undefined;
  try {
    return new URL(url).searchParams.get(name) ?? undefined;
  } catch {
    return undefined;
  }
};

/** F4-34 / F4-72 (`play-flow.service.ts:342-395`): every operand must pass; QUERY_MATCHES with no parameter is false. */
function conditionResult(
  condition: Rec,
  url: string | undefined,
): boolean | "unknown" {
  let all: boolean | "unknown" = true;
  for (const raw of records(condition.operands)) {
    const not = raw.type === "NOT";
    const op = not ? ((raw.operand ?? {}) as Rec) : raw;
    let r: boolean | "unknown" = "unknown";
    if (op.type === "QUERY_MATCHES" && url !== undefined) {
      const name = text(op.name);
      if (name && queryParam(url, name) === undefined) r = false;
    }
    if (r !== "unknown" && not) r = !r;
    if (r === false) return false;
    if (r === "unknown") all = "unknown";
  }
  return all;
}

const CSS_PARITY =
  "The player finds CSS elements with its closed selection library (extension-core `getIdentifiedElement`, element-identification.helpers.ts:110-121), which this page probe does not run (AUDIT-CORRECTIONS D6.3, O-3)";

/**
 * What a required step not found does (D-34, corrected per AUDIT D5):
 * checkForStepFailure still ends the run whatever the flag
 * (play-flow.effects.ts:319-341@bbb4cbc); with broken-workflow recovery the
 * error modal is hidden (error-modal.component.tsx:63) and the broken-step
 * card shows instead (broken-step-widget.component.tsx:308).
 */
/** `customConfig.isShadowDOMSupportEnabled` (dom-tracking.service.ts:174); undefined when app-data.json was not read. */
function shadowSupport4x(
  evidence: Flow4xInput["evidence"],
): boolean | undefined {
  const file = fileOf(evidence, "app-data.json");
  if (file.status !== "ok" || !isRec(file.json)) return undefined;
  const config = file.json.config;
  const custom =
    isRec(config) && isRec(config.customConfig) ? config.customConfig : {};
  return custom.isShadowDOMSupportEnabled === true;
}

function missingStepEnd(ctx: Ctx, would = false): string {
  const show = would ? "would show" : "shows";
  return flagOn(ctx.flags, "brokenWorkflowRecovery")
    ? `after the wait time the run ends and, with broken-workflow recovery on, the player ${show} its broken-step card instead of "WorkFlow Error"`
    : `after the wait time the player ${show} "WorkFlow Error"`;
}

/** F4-32 / F4-71 for a CSS step: the page's `querySelector` answer, a candidate only (D6.3). */
function cssElementRow(
  ctx: Ctx,
  step: Rec,
  where: string,
  selector: string,
  seen: ElementOnPage,
  here: string,
): Finding {
  const sid = String(step.id);
  const at = (condition: string) => ({
    ruleId: `FL4-${condition}` as RuleId,
    condition,
    group: "Element" as CheckGroup,
    subject: sid,
    source: "page" as const,
    evidence: [`CSS: ${selector}`],
  });
  if (seen === "present") {
    return {
      ...at("F4-32"),
      label: `${where}: CSS selector matches an element ${here}`,
      status: "unknown",
      reason: `${CSS_PARITY}; the page's own CSS lookup finds the element.`,
    };
  }
  if (seen === "not_visible") {
    return {
      ...at("F4-71"),
      label: `${where}: element may be covered or off screen`,
      status: "unknown",
      candidate: true,
      reason: `${where}: the page's CSS lookup finds the element but it fails the player's hit test, so if the player selects the same element its balloon is invisible and the flow looks stuck. ${CSS_PARITY}.`,
      fix: "Scroll the element into view or close what covers it; if it is always covered, turn the step's hit test off in 4.x Studio.",
    };
  }
  if (seen === "absent") {
    return {
      ...at("F4-32"),
      label: `${where}: CSS selector matches nothing ${here}`,
      status: "unknown",
      candidate: true,
      reason: `${where}: the page's CSS lookup finds nothing ${here} for ${selector}. ${CSS_PARITY}, so this is likely but not certain: ${
        step.optional
          ? "the step is optional, so the player would skip it."
          : `the step is required, so ${missingStepEnd(ctx, true)}.`
      }`,
      fix: "In 4.x Studio, re-select the step's element on this page, publish and reload.",
    };
  }
  return {
    ...at("F4-31"),
    label: `${where}: CSS element not probed`,
    status: "unknown",
  };
}

/** F4-32 / F4-71 for an XPath step: the player's own `document.evaluate` lookup. */
function xpathElementRow(
  ctx: Ctx,
  step: Rec,
  where: string,
  selector: string,
  seen: ElementOnPage,
  here: string,
): Finding {
  const at = (condition: string) => ({
    ruleId: `FL4-${condition}` as RuleId,
    condition,
    group: "Element" as CheckGroup,
    subject: String(step.id),
    source: "page" as const,
  });
  const evidence = [`XPath: ${selector}`];
  if (seen === "present") {
    return {
      ...at("F4-32"),
      label: `${where}: element found (XPath)`,
      status: "pass",
    };
  }
  if (seen === "not_visible") {
    return {
      ...at("F4-71"),
      label: `${where}: element found but covered or off screen`,
      status: "fail",
      reason: `${where}'s element is ${here} but fails the player's hit test, so the step counts as found but its balloon is invisible: the flow looks stuck with no error.`,
      fix: "Scroll the element into view or close what covers it; if it is always covered, turn the step's hit test off in 4.x Studio.",
      evidence,
    };
  }
  if (seen === "absent") {
    return {
      ...at("F4-32"),
      label: `${where}: element not ${here}`,
      status: "fail",
      reason: step.optional
        ? `${where}: its element (XPath ${selector}) is not ${here}; the step is optional, so the player skips it.`
        : `${where}: its element (XPath ${selector}) is not ${here}; the step is required, so ${missingStepEnd(ctx)}.`,
      fix: "In 4.x Studio, re-select the step's element on this page, publish and reload.",
      evidence,
    };
  }
  return {
    ...at("F4-31"),
    label: `${where}: XPath element not probed`,
    status: "unknown",
    evidence,
  };
}

type FrameStatus = "fail" | "candidate" | "unknown";

const statusOf = (status: FrameStatus) =>
  status === "candidate"
    ? { status: "unknown" as const, candidate: true }
    : { status };

const levelsText = (n: number) => `${n} level${n === 1 ? "" : "s"} deep`;

function stepEnd(ctx: Ctx, step: Rec, would: boolean): string {
  return step.optional
    ? "the step is optional, so the player skips it"
    : `the step is required, so ${missingStepEnd(ctx, would)}`;
}

/**
 * F4-30: the frame a step names, found the way the player's frame check
 * finds it (play-flow.service.ts:273-283; `IFrameService.isCurrentCalc` in
 * the extension-core bundled with react-components/workflows/static-4.24.3).
 * A frame that is there but fails the selectors now may pass them once the
 * page changes, so it is a candidate. A frame with no size keeps its player
 * idle (element-helpers.ts:298-305, play-flow.service.ts:190).
 */
function frameRow(
  ctx: Ctx,
  step: Rec,
  where: string,
  framePath: string,
  located: ElementWhere4x,
): Finding {
  const base = {
    ruleId: "FL4-F4-30" as RuleId,
    condition: "F4-30",
    group: "Steps" as CheckGroup,
    subject: String(step.id),
    evidence: [`frame path: ${framePath}`],
  };
  if (located.kind === "frame") {
    if (located.zeroSize) {
      return {
        ...base,
        source: "page",
        label: `${where}'s frame has no size`,
        status: "fail",
        reason: `${where} runs only inside frame ${framePath}, which is ${placeText(located.place)} but has no width or height; the player in a frame with no size does nothing, so ${stepEnd(ctx, step, false)}.`,
        fix: "Open the part of the page that shows the frame (a tab, panel or dialog), then play the flow again.",
      };
    }
    return {
      ...base,
      source: "page",
      label: `${where} runs inside frame ${framePath}: the frame is on this page`,
      status: "pass",
      reason: `The step's frame is ${placeText(located.place)}.`,
    };
  }
  if (located.kind === "no-frame") {
    const levels = levelsText(located.levels);
    if (located.why === "silent") {
      return {
        ...base,
        source: "page",
        label: `${where} runs only inside frame ${framePath}`,
        status: "unknown",
        reason: `${located.silent} frame${located.silent === 1 ? "" : "s"} ${levels} sit below a document that did not answer the Agent, so whether one of them is the step's frame is not known.`,
      };
    }
    const noDepth = located.why === "no-depth";
    return {
      ...base,
      source: "page",
      label: `${where}'s frame is not on this page`,
      ...statusOf(noDepth ? "fail" : "candidate"),
      reason: noDepth
        ? `${where} runs only inside frame ${framePath}, ${levels}, and this page has no frame that deep, so the player never looks for its element and ${stepEnd(ctx, step, false)}.`
        : `${where} runs only inside frame ${framePath}, but no frame ${levels} on this page passes those selectors (each level's lookup in its parent must include the frame), so the player likely never looks for its element and ${stepEnd(ctx, step, true)}.`,
      fix: "Play the flow on the page that has the step's frame; if the frame's attributes changed, select the step's element again in 4.x Studio, publish and reload.",
    };
  }
  return {
    ...base,
    label: `${where} runs only inside frame ${framePath}`,
    status: "unknown",
    reason: "The page's frames were not read.",
  };
}

/** F4-87: whether the page's player looks in the frame the step's element is in at all. */
function reachRow(
  ctx: Ctx,
  step: Rec,
  where: string,
  located: Extract<ElementWhere4x, { kind: "frame" }>,
): Finding | undefined {
  const { reach, why, inferred, fix } = located.reach;
  if (reach === "reachable" && located.place.sameOriginAsTop) return undefined;
  const base = {
    ruleId: "FL4-F4-87" as RuleId,
    condition: "F4-87",
    group: "Element" as CheckGroup,
    subject: String(step.id),
    source: "page" as const,
  };
  if (reach === "reachable") {
    return {
      ...base,
      label: `${where}'s cross-origin frame is reached by the Extension player`,
      status: "pass",
      reason:
        "The Client is built with an application or Cross Origin IFrame URL that covers this frame, and its content script runs in every frame it covers (downloads.service.ts:98-119, 280-281; manifests/manifest.json:23-31, all_frames).",
    };
  }
  if (reach === "unreachable") {
    return {
      ...base,
      label: `${where}'s frame is out of the player's reach`,
      status: "fail",
      reason: `${where}'s element is in ${placeText(located.place)}. ${why}, so the player never finds the element and ${stepEnd(ctx, step, false)}.`,
      fix:
        fix ??
        "Attach the step to an element in a frame the player runs in, or change how Apty is deployed here (Extension or snippet in the framed application) so a player runs in that frame.",
      ...(inferred ? { inferred } : {}),
    };
  }
  return {
    ...base,
    label: `${where}'s frame may be out of the player's reach`,
    status: "unknown",
    reason: `${where}'s element is in ${placeText(located.place)}. ${why}.`,
  };
}

/** F4-86: the element is in another place than the one the player looks in. */
function elsewhereRow(
  ctx: Ctx,
  step: Rec,
  where: string,
  evidence: string,
  place: FramePlace4x,
  status: FrameStatus,
  framePath: string,
): Finding {
  const would = status !== "fail";
  return {
    ruleId: "FL4-F4-86" as RuleId,
    condition: "F4-86",
    group: "Element",
    subject: String(step.id),
    source: "page",
    label: framePath
      ? `${where}: element found in ${placeText(place)}, not in the step's frame`
      : `${where}: element only inside a frame the step does not name`,
    ...statusOf(status),
    reason: framePath
      ? `${where}'s element (${evidence}) is in ${placeText(place)}, but the step names frame ${framePath}, the only place the player looks for it, so ${stepEnd(ctx, step, would)}.`
      : `${where}'s element (${evidence}) is not in the top page, where the player looks for a step that names no frame, but in ${placeText(place)}, so ${stepEnd(ctx, step, would)}.`,
    fix: "In 4.x Studio, select the step's element again on this page so the step records the frame it is in, publish and reload.",
    evidence: [evidence],
  };
}

/** F4-32, F4-71, F4-86 and F4-87 for a CSS or XPath step, in the place the player looks for it. */
function elementRows(
  ctx: Ctx,
  step: Rec,
  where: string,
  selector: string,
  located: ElementWhere4x,
  framePath: string,
  shadow: StepShadow4x,
): Finding[] {
  const css = Number(step.elementIdentificationType) === 3;
  const evidence = `${css ? "CSS" : "XPath"}: ${selector}`;
  const row = (seen: ElementOnPage, here: string) =>
    css
      ? cssElementRow(ctx, step, where, selector, seen, here)
      : xpathElementRow(ctx, step, where, selector, seen, here);
  const lookup: FrameStatus = css ? "candidate" : "fail";
  switch (located.kind) {
    case "unprobed":
      return [row("unknown", "on this page")];
    case "top":
      return located.inFrame
        ? [
            elsewhereRow(
              ctx,
              step,
              where,
              evidence,
              located.inFrame,
              lookup,
              "",
            ),
          ]
        : [
            (css && located.state === "absent"
              ? cssShadowRow4x(shadow)
              : undefined) ?? row(located.state, "on this page"),
          ];
    case "frame": {
      if (located.zeroSize) return [];
      const reach = reachRow(ctx, step, where, located);
      if (reach?.status === "fail") return [reach];
      return [
        ...(reach ? [reach] : []),
        row(located.state, `in its frame (${placeText(located.place)})`),
      ];
    }
    case "no-frame":
      return located.elsewhere
        ? [
            elsewhereRow(
              ctx,
              step,
              where,
              evidence,
              located.elsewhere,
              located.why === "no-depth"
                ? "fail"
                : located.why === "no-match"
                  ? "candidate"
                  : "unknown",
              framePath,
            ),
          ]
        : [];
  }
}

/**
 * F4-29 (`flows.effects.ts:280-302`): the player starts at the last milestone
 * step whose frame is active, else at step 1. Frame activity is the closed
 * frame service's (D6.4), so only a milestone whose frame can never be
 * active (or every one, with form.json unread) is ruled out here.
 */
function milestonesThatMayStart(
  evidence: Ctx["input"]["evidence"],
  steps: Rec[],
) {
  const forms = fileOf(evidence, "form.json");
  const frames = forms.status === "ok" ? records(forms.json) : undefined;
  return steps.filter(
    (step) =>
      step.isMilestone &&
      step.formId != null &&
      (!frames ||
        "open" in
          frameVerdict(
            frames.find((f) => String(f.id) === String(step.formId)),
          )),
  ).length;
}

const AUTOPILOT_ACTS = new Set([
  "CLICK_ELEMENT",
  "MOUSE_RIGHT_CLICK",
  "MOUSEOVER_ELEMENT",
]);

type AutopilotStep = "act" | "dropdown" | "fillWait" | "wait";

/**
 * D-33 (`play-flow.effects.ts:771-816`): on autopilot the player walks a
 * step's advance types in order and stops at the first it performs: a
 * click, right-click or hover; an input filled "Fill and Continue". A
 * dropdown with its autopilot value tries it and falls back; "Fill and
 * Wait" fills and waits; anything else (CLICK_NEXT included) waits.
 */
function autopilotStep(step: Rec): AutopilotStep {
  let found: AutopilotStep = "wait";
  for (const advance of Array.isArray(step.multipleAdvanceOn)
    ? step.multipleAdvanceOn
    : []) {
    if (AUTOPILOT_ACTS.has(String(advance))) return "act";
    if (advance === "INPUT_ELEMENT") {
      if (step.autoPilotInputType === "Fill and Continue") return "act";
      if (step.autoPilotInputType === "Fill and Wait" && found === "wait") {
        found = "fillWait";
      }
    }
    if (advance === "CHANGE_ELEMENT" && step.isAutoPilotDropdownEnabled) {
      found = "dropdown";
    }
  }
  return found;
}

/** D-33: what autopilot does at each step, when the flow or the page's link turns it on (`url-helpers.ts:38-47`). */
function autopilotFinding(ctx: Ctx, steps: Rec[]): Finding | undefined {
  const byLink = ctx.input.page.url?.includes("autopilot=true") === true;
  if (!ctx.flow.enableAutopilot && !byLink) return undefined;
  const by: Record<AutopilotStep, number[]> = {
    act: [],
    dropdown: [],
    fillWait: [],
    wait: [],
  };
  steps.forEach((step, i) => {
    by[autopilotStep(step)].push(i + 1);
  });
  const named = (ns: number[], one: string, many: string) =>
    ns.length === 0
      ? ""
      : ns.length === 1
        ? `step ${ns[0]} ${one}`
        : `steps ${ns.join(", ")} ${many}`;
  const parts = [
    named(by.act, "acts by itself", "act by themselves"),
    named(by.dropdown, "tries its dropdown value", "try their dropdown value"),
    named(
      by.fillWait,
      "fills its value and waits for the user",
      "fill their value and wait for the user",
    ),
    named(by.wait, "waits for the user", "wait for the user"),
  ].filter(Boolean);
  return {
    ruleId: "FL4-D-33",
    condition: "D-33",
    group: "Steps",
    subject: ctx.id,
    label: `On autopilot: ${parts.join("; ")}`,
    status: "info",
  };
}

/**
 * The selector the 4.x player runs for a step: the picked `attachTo` (CSS)
 * for type 1, `CSS`, `XPath`, and for type 5 its `jQuerySelector`
 * (element-identification.helpers.ts:254-268); a custom script is code.
 */
function playedSelector4x(
  step: Rec,
): { selector: string; format: SelectorFormat } | undefined {
  const type = Number(step.elementIdentificationType) || 1;
  const pick = (value: unknown, format: SelectorFormat) => {
    const selector = text(value);
    return selector ? { selector, format } : undefined;
  };
  if (type === 1) return pick(step.attachTo, "css");
  if (type === 3) return pick(step.CSS, "css");
  if (type === 4) return pick(step.XPath, "xpath");
  if (type === 5) return pick(step.jQuerySelector, "jquery");
  return undefined;
}

/**
 * F4-93: content keyed by locale (`flow.name[localeId]`) is shown in
 * several languages, and a step selector that reads the element's text or a
 * localized attribute matches only in the language it was selected in.
 */
function languageFinding4x(
  ctx: Ctx,
  step: Rec,
  where: string,
  located: ElementWhere4x,
): Finding | undefined {
  const langs = fileOf(ctx.input.evidence, "langs.json");
  const listed = langs.status === "ok" ? records(langs.json) : [];
  const languages = contentLanguages4x(ctx.flow, listed).map(
    (id) =>
      text(listed.find((l) => String(l.id) === id)?.code) ?? `locale ${id}`,
  );
  if (languages.length < 2) return undefined;
  const played = playedSelector4x(step);
  const bound = played ? languageBound(played.selector, played.format) : [];
  if (bound.length === 0) return undefined;
  const what = boundText(bound);
  const found =
    located.kind !== "unprobed" &&
    located.kind !== "no-frame" &&
    (located.state === "present" || located.state === "not_visible");
  return {
    ruleId: "FL4-F4-93",
    condition: "F4-93",
    group: "Element",
    subject: String(step.id),
    label: `${where}: its selector reads ${what}, which changes with the page's language`,
    status: found ? "info" : "unknown",
    ...(found ? {} : { candidate: true }),
    reason: `${where} of "${ctx.name}" is found by ${what}, and this flow has text in ${languages.length} languages (${languages.join(", ")}). ${found ? "Its element is found on this page, but on a page in another language" : "On a page in another language than the one it was selected in"} the same selector can match nothing; then ${stepEnd(ctx, step, true)}.`,
    fix: `If it fails only for users of another language, select the step's element again in 4.x Studio with a selector that does not use ${what} (an ID or another stable attribute), publish and reload.`,
    evidence: [
      `step ${String(step.id)}: the selector reads ${what}; flow languages ${languages.join(", ")}`,
    ],
  };
}

/** Studio's `DecisionConditionType.CustomScript` (editor-ui api-models.types.ts:401-406@bbb4cbc). */
const CUSTOM_SCRIPT_CONDITION = 3;

/**
 * D-08: both 4.x decision engines run a custom-script condition only in the
 * top page (play-flow.service.ts:466-476, rules-context-builder.service.ts:
 * 179-182@bbb4cbc), wherever the step is. Whether that matters depends on
 * what the script reads, so it is said, never decided.
 */
function scriptInTopPageOnly(
  step: Rec,
  rule: Rec | undefined,
  ruled: boolean,
): boolean {
  if (!Array.isArray(step.frames) || step.frames.length === 0) return false;
  if (ruled) {
    const pool = isRec(rule?.ruleContextPool)
      ? rule.ruleContextPool.customScriptPool
      : undefined;
    return isRec(pool) && Object.keys(pool).length > 0;
  }
  return hasScriptCondition(step);
}

const hasScriptCondition = (step: Rec) =>
  records((step.decisionPoint as Rec | undefined)?.conditions).some(
    (condition) => Number(condition.type) === CUSTOM_SCRIPT_CONDITION,
  );

/** CS-3092: what a step's wait does in a tab the run has left for a new one. */
function newTabNote(release: string | undefined) {
  const change = changedIn4x(release, NEW_TAB_FIX_FROM);
  const ends =
    "when a step opens the next page in a new tab, the first tab's step wait still ends the run, so the new tab can lose it";
  const waits =
    "a step's wait that ends while its tab is hidden is settled only when that tab shows again, so a run that moved to a new tab goes on there";
  const reason =
    change === "before"
      ? `On Client ${release}, ${ends}. From ${NEW_TAB_FIX_FROM}, ${waits}.`
      : change === "after"
        ? `On Client ${release}, ${waits}.`
        : `New tabs depend on the Client version${unknownRelease4x(release)}: before ${NEW_TAB_FIX_FROM}, ${ends}; from ${NEW_TAB_FIX_FROM}, ${waits}.`;
  return { change, reason };
}

/** Step rows (F4-29…F4-85, the frames rows). */
function stepFindings(ctx: Ctx, steps: Rec[]): Finding[] {
  const out: Finding[] = [];
  if (steps.length === 0) return out;
  const st = (
    condition: string,
    subject: string,
    group: CheckGroup = "Steps",
  ) => ({
    ruleId: `FL4-${condition}` as RuleId,
    condition,
    group,
    subject,
  });
  const first = steps[0] as Rec;
  const milestones = milestoneFrames(steps);
  const { evidence, page } = ctx.input;
  const decider = {
    page,
    outcomes: (pattern: string) =>
      regexOutcomeOf(evidence, pattern, page.url ?? ""),
  };
  const start = startOf4x({ evidence, ...decider }, steps);
  const startOpen =
    start === undefined && milestonesThatMayStart(evidence, steps) > 0;
  // A-5: "doesn't open" names the step the player starts at.
  const launch = ctx.input.symptoms.includes("S-LAUNCH");
  const label = (i: number) =>
    !launch
      ? `Step ${i + 1}`
      : start
        ? i === start.index
          ? `The start step (step ${i + 1})`
          : `Step ${i + 1}`
        : i !== 0
          ? `Step ${i + 1}`
          : startOpen
            ? "Step 1 (the start step when no milestone page is active)"
            : "The start step (step 1)";
  out.push({
    ...st("F4-29", ctx.id),
    label: start?.byMilestone
      ? `First step: step ${start.index + 1}, the last milestone whose page is active here`
      : startOpen
        ? `First step: the last milestone whose page is active, else step 1`
        : "First step: step 1",
    status: "info",
    ...(first.isMilestone && milestones.size > 0 && !start?.byMilestone
      ? {
          reason:
            "Step 1 is a milestone; with no active milestone page the player still starts at it.",
        }
      : {}),
  });
  out.push(...frameFindings(evidence, milestones, decider));
  // A run already at a later step goes on at its stored step, not through
  // identifyStepToPlay (flows.effects.ts:630-634): as LC5-05, only an
  // unnamed step or step 1 is the start.
  const startPage =
    launch || (ctx.input.step ?? 1) === 1
      ? startPageFinding4x(
          {
            evidence,
            ...decider,
            id: ctx.id,
            name: ctx.name,
            ending: (would) => missingStepEnd(ctx, would),
          },
          steps,
        )
      : undefined;
  if (startPage) out.push(startPage);
  if (
    milestones.size > 0 &&
    !flagOn(ctx.flags, "invokeStepAfterFramesUpdate")
  ) {
    out.push({
      ...st("F4-73", ctx.id),
      label: "Milestone steps are not replayed when pages change",
      status: "unknown",
      candidate: true,
      reason:
        "Every milestone step needs its page (frame) active when it is reached; without the invoke-step-after-frames-update flag the player does not try again when the page becomes active later, so the step may never show.",
    });
  }
  const waitSeconds = workflowWait4x(ctx.input.evidence);
  if (flagOn(ctx.flags, "brokenWorkflowRecovery")) {
    out.push({
      ...st("D-34", ctx.id),
      label: "Broken-workflow recovery is on",
      status: "info",
      reason:
        'A required step not found still ends the run. The player shows no "WorkFlow Error" message and sends no flow error; its broken-step card shows only when the run fails before a step\'s balloon is shown.',
    });
  }
  if (ctx.input.symptoms.includes("S-STEP")) {
    out.push({
      ...st("F4-38", ctx.id),
      label: `A step not found within ${waitSeconds} s shows "WorkFlow Error"`,
      status: "info",
    });
  }

  const shadowOf = (step: Rec, where: string): StepShadow4x => ({
    step,
    where,
    read: page.shadow?.[String(step.id)],
    mode: page.mode,
    fallback: flagOn(ctx.flags, "shadowRootsPlayer"),
    dynamic: flagOn(ctx.flags, "aptyElementSelect"),
    missing: stepEnd(ctx, step, false),
  });
  const inShadow: string[] = [];

  steps.forEach((step, i) => {
    const sid = String(step.id);
    const type = Number(step.elementIdentificationType);
    const floating = step.stepType === "Floating";
    const shadow = shadowOf(step, label(i));
    if (!floating && livesInShadow4x(shadow)) inShadow.push(label(i));
    // F4-30 (element-identification.helpers.ts:160-172).
    const path = framePath4x(step);
    const framePath = path.join(" > ");
    const located = elementWhere4x(ctx.input.page, sid, path);
    if (!floating && framePath) {
      out.push(frameRow(ctx, step, label(i), framePath, located));
    }
    // F4-31, F4-32 / F4-71, F4-86, F4-87.
    if (!floating) {
      const selector =
        type === 3
          ? text(step.CSS)
          : type === 4
            ? text(step.XPath)
            : type === 2
              ? text(step.customScript)
              : (text(step.attachTo) ?? text(step.jQuerySelector));
      const kind =
        STEP_TYPES[type] ?? `type ${given(step.elementIdentificationType)}`;
      if (!selector) {
        out.push({
          ...st("F4-31", sid, "Element"),
          label: `${label(i)} has no ${kind} to find its element`,
          status: "fail",
          reason: `${label(i)} of "${ctx.name}" identifies its element by ${kind} but has none, so the player never finds it.`,
          fix: "In 4.x Studio, re-select the step's element, publish and reload.",
        });
      } else if (type === 3 || type === 4) {
        out.push(
          ...elementRows(
            ctx,
            step,
            label(i),
            selector,
            located,
            framePath,
            shadow,
          ),
        );
      } else if (
        type === 2 &&
        constantScriptResult(selector, "sval-4x") !== undefined
      ) {
        // element-identification.helpers.ts:29-41: only an element with a rect is kept.
        out.push({
          ...st("F4-32", sid, "Element"),
          label: `${label(i)}: its custom script returns no element`,
          status: "fail",
          reason: `${label(i)}'s custom script returns a fixed value, never an element, so the player never finds the step's element (decided by reading the script).`,
          fix: "In 4.x Studio, make the step's custom script return the element (or re-select the element), publish and reload.",
          evidence: ["custom script: returns a fixed value"],
        });
      } else {
        out.push({
          ...st("F4-31", sid, "Element"),
          label: `${label(i)}: ${kind} element decided by the player`,
          status: "unknown",
          reason:
            type === 2
              ? "The element is found by the tenant's custom script, which the Agent does not run."
              : `The player finds ${kind} elements with its closed selection library.`,
        });
        if (type === 1 && !framePath) out.push(...pickedShadowRows4x(shadow));
      }
    }
    if (!floating) {
      const language = languageFinding4x(ctx, step, label(i), located);
      if (language) out.push(language);
      const ignored = ignoreTargetFinding4x(
        ctx.input.evidence,
        chainOf4x(ctx.input.page, sid, path),
        label(i),
        sid,
        { release: ctx.release, mode: ctx.input.page.mode },
      );
      if (ignored) out.push(ignored);
    }
    // F4-34 / F4-72.
    if (isRec(step.condition) && records(step.condition.operands).length > 0) {
      const result = conditionResult(step.condition, ctx.input.page.url);
      const required = !step.optional;
      out.push({
        ...st(required ? "F4-72" : "F4-34", sid),
        label:
          result === false
            ? `${label(i)}'s condition is false here`
            : `${label(i)} has a display condition`,
        status:
          result === false
            ? required
              ? "fail"
              : i + 1 === ctx.input.step
                ? "unknown"
                : "info"
            : result === true
              ? "pass"
              : "unknown",
        source: "page",
        ...(result === false
          ? {
              ...(!required && i + 1 === ctx.input.step
                ? { candidate: true }
                : {}),
              reason: required
                ? `${label(i)} is required and its display condition is false on this page (a URL parameter it needs is missing), so the step is hidden and the flow stalls with no error.`
                : `${label(i)} is optional and its condition is false here, so the player skips it.`,
              fix: "Open the page with the parameter the condition needs, or change the step's condition in 4.x Studio.",
            }
          : {
              reason:
                "Every condition of the step must hold, or a required step is hidden with no error.",
            }),
      });
    }
    const timing = stepTimingFinding4x(
      ctx.input.page,
      step,
      label(i),
      stepEnd(ctx, step, false),
    );
    if (timing) out.push(timing);
    // F4-37.
    if (step.optional) {
      out.push({
        ...st("F4-37", sid),
        label:
          Number(step.optionalTimeOut) > 0
            ? `${label(i)} is optional: skipped about ${Number(step.optionalTimeOut)} s after it starts`
            : `${label(i)} is optional: skipped at once when its element is missing`,
        status: "info",
      });
    }
    // F4-74, F4-75 (flows.effects.ts:412-461; play-flow.effects.ts:175-234).
    if (step.isDecisionPoint) {
      const ruleId = (step.attachedRule as Rec | undefined)?.id;
      const actions = records((step.decisionPoint as Rec | undefined)?.actions);
      const known = rulesOf(ctx.input);
      const inRules =
        ruleId != null && known
          ? known.some((r) => String(r.id) === String(ruleId))
          : undefined;
      if (actions.length !== 1 || inRules === false) {
        out.push({
          ...st("F4-74", sid),
          label: `${label(i)} (decision) always goes to the next step`,
          status: "fail",
          reason:
            actions.length !== 1
              ? `${label(i)} is a decision point with ${actions.length} actions; the player branches only on exactly one, so it always continues to the next step.`
              : `${label(i)}'s decision rule ${String(ruleId)} is not in rules.json, so it counts as false and the flow always continues to the next step.`,
          fix: "In 4.x Studio, fix the decision point's rule and branch, publish and reload.",
        });
      } else {
        const inputs = inputsOf(
          ctx,
          known?.find((r) => String(r.id) === String(ruleId)),
        );
        // SCR-21/4x: a rule tried until its timeout (or 2 s); a legacy decision point waits 2 s (play-flow.effects.ts:175-248).
        const wait =
          ruleId != null
            ? Number((step.decisionPoint as Rec | undefined)?.timeOut) || 2
            : 2;
        const topOnly = scriptInTopPageOnly(
          step,
          known?.find((r) => String(r.id) === String(ruleId)),
          ruleId != null,
        )
          ? " Its custom-script condition runs in the top page only, and this step is inside a frame: a script that reads the frame's page reads the top page instead."
          : "";
        // rc-4.29.6-4.29.20 rules-context-builder.service.ts tests the function
        // itself, not its result (:203-204 at .6, :177-178 at .20).
        const legacyScript =
          ruleId == null &&
          ctx.input.page.mode === "injected" &&
          ctx.input.page.playerRoot !== "rendered" &&
          hasScriptCondition(step)
            ? changedIn4x(ctx.release, SVAL_FROM)
            : "before";
        const alwaysTrue =
          legacyScript === "before"
            ? ""
            : ` ${legacyScript === "after" ? `Client ${ctx.release}, injected,` : `From Client ${SVAL_FROM}, the injected player`} takes a custom-script condition here as true without running it.`;
        out.push({
          ...st("F4-74", sid),
          label: `${label(i)}: decision rule decided by the player`,
          status: "unknown",
          reason: `${ruleId != null ? `The player's rule engine decides rule ${String(ruleId)}.${inputs ?? ""}` : "The player's legacy decision conditions decide the branch."}${topOnly}${alwaysTrue} If no branch matches within ${wait} s, the flow goes to the next step.`,
        });
      }
      const timeout =
        Number((step.decisionPoint as Rec | undefined)?.timeOut) || 2;
      if (timeout > waitSeconds) {
        out.push({
          ...st("F4-75", sid),
          label: `${label(i)}: decision waits longer than the error timer`,
          status: "unknown",
          candidate: true,
          reason: `The decision point waits up to ${timeout} s, longer than the ${waitSeconds} s step wait, so "WorkFlow Error" may show first (read from code, not confirmed).`,
        });
      }
    }
  });

  const support = shadowSupportRow4x(
    ctx.id,
    inShadow,
    shadowSupport4x(evidence),
    {
      change: changedIn4x(ctx.release, IGNORE_DOM_FROM),
      release: ctx.release,
      from: IGNORE_DOM_FROM,
    },
  );
  if (support) out.push(support);

  if (ctx.input.symptoms.includes("S-STEP")) {
    out.push(...stepOptionFindings4x(evidence, ctx.id, steps, ctx.input.step));
  }

  const autopilot = autopilotFinding(ctx, steps);
  if (autopilot) out.push(autopilot);

  // F4-41 / F4-84, F4-45 / F4-82, F4-46, F4-85.
  out.push({
    ...st("F4-84", ctx.id),
    label: "A language change ends the running flow",
    status: "info",
  });
  const run = resumedRun(ctx.input.page.sessionFractions);
  const newTab = newTabNote(ctx.release);
  out.push({
    ...st("F4-82", ctx.id),
    label:
      run?.flowId === ctx.id
        ? `This tab resumes "${ctx.name}" at step ${run.stepId ?? "?"}`
        : run
          ? "No saved run of this flow in this tab"
          : "Saved run: not read",
    status: run ? "info" : "unknown",
    source: "page",
    ...asksClient(newTab.change, ctx.release, ctx.input.page.mode),
    // D-35: the flag AND the flow's field, in Extension mode only
    // (play-flow.effects.ts:667-691, index.tsx:342-344@bbb4cbc).
    reason: `${newTab.reason}${
      flagOn(ctx.flags, "endWorkflowOnBrowserClose") &&
      ctx.flow.endWorkflowOnBrowserClose === true &&
      ctx.input.page.mode !== "injected"
        ? " With end-workflow-on-browser-close (the flag and the flow's setting, Extension mode only), a run resumes only while the Client's record of it is not marked removed; closing the browser's last tab marks it removed, so a new browser session starts over."
        : ""
    }`,
  });
  out.push({
    ...st("F4-46", ctx.id),
    label: `A run expires after ${Number(ctx.flow.contentExpiryTime) || 30} min`,
    status: "info",
  });
  out.push({
    ...st("F4-85", ctx.id),
    label: `Success message ${ctx.flow.displaySuccessBalloon ? "on" : "off"}, feedback ${ctx.flow.displayFeedback ? "on (once per user)" : "off"}`,
    status: "info",
  });
  return out;
}

const FLOW_SYMPTOMS: readonly SymptomId[] = [
  "S-LIST",
  "S-AUTO",
  "S-LAUNCH",
  "S-STEP",
];
const OTHER_ITEM_SYMPTOMS: readonly SymptomId[] = [
  "S-TOOLTIP",
  "S-LAUNCHER",
  "S-VALIDATION",
  "S-ANNOUNCE",
  "S-KC",
  "S-ONBOARD",
];

/** The query names a launcher, a tooltip or another item, which flow.json never holds. */
const namesAnotherItem = (symptoms: readonly SymptomId[]) =>
  symptoms.some((s) => OTHER_ITEM_SYMPTOMS.includes(s)) &&
  !symptoms.some((s) => FLOW_SYMPTOMS.includes(s));

/** @internal */
export function runFlow4x(input: Flow4xInput): GroupOutput {
  if (namesAnotherItem(input.symptoms)) return { rows: [], causes: [] };
  const wanted = new Set(groupsForVersion(input.symptoms, V));
  const flags = jsonOf(input.evidence, "feature-flag.json");
  const publishing = publishing4x(input.evidence);
  const sso = ssoGated(input.evidence);
  const { findings, flow } = flowFileFindings(input, sso, publishing);
  // The flow lookup decides every other row, so it shows in the first group the symptoms run.
  const lookupGroup =
    (["Item", "Auto-trigger", "Launch", "Steps"] as const).find((g) =>
      wanted.has(g),
    ) ?? "Item";
  const all: Finding[] = findings.flatMap((f) =>
    (f.status === "fail"
      ? openUnlessFlagsRead([f], publishing, "flow.json")
      : [f]
    ).map((g) => ({ ...g, group: lookupGroup })),
  );
  if (flow) {
    const locale = locale4x({ ...input, page: input.page });
    const ctx: Ctx = {
      input,
      flow,
      id: String(flow.id),
      name: flowNames(flow)[0] ?? String(flow.id),
      ...(locale ? { locale: locale.id } : {}),
      flags,
      publishing: publishing !== "off",
      sso,
      release: clientVersionOf4x(input.evidence, input.page),
    };
    const listing = input.symptoms.includes("S-LIST");
    const launching = input.symptoms.includes("S-LAUNCH");
    const stepping = input.symptoms.includes("S-STEP");
    const auto = input.symptoms.includes("S-AUTO");
    if (listing) {
      if (ctx.publishing)
        all.push(
          ...openUnlessFlagsRead(
            [nameFinding(ctx, "Item", "FL4-F4-03", "F4-03")],
            publishing,
            "flow.json",
          ),
        );
      const schedule = scheduleFinding(ctx);
      if (schedule) all.push(schedule);
      all.push(hideFinding(ctx), tagsFinding(ctx));
      const rule = visibilityFinding(ctx);
      if (rule) all.push(rule);
    }
    if (listing || launching) all.push(audienceFinding(ctx));
    const stepsRead =
      launching || stepping || auto ? stepsFileFindings(ctx) : { findings: [] };
    const fromSteps = (rows: Finding[]) =>
      openUnlessFlagsRead(rows, publishing, flowStepsFile(ctx.id));
    if (launching || stepping) all.push(...fromSteps(stepsRead.findings));
    if (launching) all.push(...launchFindings(ctx));
    if (auto) {
      all.push(
        ...autoTriggerFindings(ctx, stepsRead.steps)
          .flatMap((f) => (f.ruleId === "FL4-F4-76" ? fromSteps([f]) : [f]))
          .map((f) => asPossible(f, input.autoStart)),
      );
    }
    if ((launching || stepping) && stepsRead.steps) {
      all.push(...fromSteps(stepFindings(ctx, stepsRead.steps)));
    }
  }
  const groups = new Set<CheckGroup>([...wanted, "Element"]);
  return collect(
    V,
    all
      .filter((f) => groups.has(f.group))
      .map((f) => ({ ...f, cardPageId: f.cardPageId ?? card4x(f.ruleId) })),
  );
}

const FLOW_FILES_4X = [
  "flow.json",
  "segments.json",
  "rules.json",
  "app-data.json",
  "feature-flag.json",
];

export const flow4x: CheckGroupPack<Flow4xInput> = {
  id: "flow-4x",
  version: V,
  groups: [
    "Item",
    "Audience",
    "Rules",
    "Auto-trigger",
    "Launch",
    "Steps",
    "Element",
    "User history",
  ],
  files: (version: AptyVersion, symptom: SymptomId, context?: FilesContext) => {
    if (version !== "4.x") return [];
    const steps = context?.itemId ? [flowStepsFile(context.itemId)] : [];
    switch (symptom) {
      case "S-LIST":
        return [...FLOW_FILES_4X, "tags.json"];
      case "S-AUTO":
        return [...FLOW_FILES_4X, ...steps];
      case "S-LAUNCH":
        // SCR-16/4x: a launcher's smart-canvas template can start the flow.
        return [
          ...FLOW_FILES_4X,
          ...steps,
          "form.json",
          "launcher.json",
          "smart-canvas-templates.json",
        ];
      case "S-STEP":
        return [...FLOW_FILES_4X, ...steps, "form.json"];
      default:
        return [];
    }
  },
  run: runFlow4x,
};
