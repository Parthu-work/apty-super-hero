/**
 * The 4.x onboarding rows (Phase 3, ON4) for S-ONBOARD. A task is loaded
 * (`onboarding.effects.ts:66-87`), filtered (`onboarding.selector.ts:28-85`)
 * and limited to its own segments (`onboarding.selector.ts:87-100`). Paths
 * are under apty-assist `player3.0/src/` at `bbb4cbc`. The item types are
 * `ToolType` from the closed `@apty/extension-core`; their values (workflow
 * 4, knowledge content 5) are the Studio's (`editor-ui/src/app/types/
 * api-models.types.ts:1100-1101`), NOT VERIFIED in the player.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import {
  activeSegments4x,
  audienceRow,
  type Item4x,
  notPublishedRows4x,
  schedule4x,
  type Tool4xInput,
} from "./item-gates-4x.js";
import { fileOf, isRec, jsonOf, type Rec, records, text } from "./pack-kit.js";
import { pickLocale4x } from "./page-facts-4x.js";
import { openUnlessFlagsRead, publishing4x } from "./publishing-4x.js";
import { droppedItemCause, keptRows } from "./schema-causes.js";
import type { LoadedFile, RuleId } from "./types.js";

const V: AptyVersion = "4.x";
const FILE = "onboarding.json";
const WORKFLOW = 4;
const KNOWLEDGE = 5;
/** `DeploymentStatus` / `ContentDeploymentStatus` (`common-models.types.ts:65-69,84-87`). */
const READY = 1;
const PUBLISHED = 2;

/** @internal */
export type Onboarding4xInput = Tool4xInput;

const row = (
  ruleId: string,
  condition: string,
  group: Finding["group"],
  subject: string,
) => ({
  ruleId: ruleId as RuleId,
  condition,
  group,
  subject,
});

const namesOf = (task: Rec): string[] =>
  (isRec(task.name) ? Object.values(task.name) : [task.name])
    .map(text)
    .filter((n): n is string => Boolean(n));

export function namedTask4x(
  tasks: Rec[],
  query: string | undefined,
): Rec | undefined {
  if (!query) return undefined;
  const q = query.trim().toLowerCase();
  const one = (found: Rec[]) => (found.length === 1 ? found[0] : undefined);
  return (
    one(tasks.filter((t) => String(t.id) === q)) ??
    one(
      tasks.filter((t) => namesOf(t).some((n) => n.trim().toLowerCase() === q)),
    ) ??
    one(
      tasks.filter((t) => namesOf(t).some((n) => n.toLowerCase().includes(q))),
    )
  );
}

interface ItemVerdict {
  item: Rec;
  label: string;
  why?: string;
  open?: boolean;
}

/**
 * O4-05: the task, and each workflow item, must be deployable here
 * (`publish-filter.helpers.ts:5-43`): Published, or Ready on a
 * non-production environment, which the Agent does not decide. A
 * knowledge-content item must be Published.
 */
function deployment(
  value: unknown,
  ready: "maybe" | "no",
): "yes" | "maybe" | "no" {
  if (value === PUBLISHED) return "yes";
  if (value === READY) return ready;
  return "no";
}

interface Ctx {
  input: Onboarding4xInput;
  task: Rec;
  name: string;
  subject: string;
  publishing: boolean;
  locale: string | undefined;
}

/**
 * O4-03: with publishing, a workflow item needs its flow in the active
 * segments' flows, in schedule and named for the locale; a knowledge
 * content the same with `locales[locale]` (`onboarding.selector.ts:43-68`).
 */
function itemVerdict(ctx: Ctx, item: Rec): ItemVerdict {
  const { input, locale } = ctx;
  const flow = item.type === WORKFLOW;
  const file = flow ? "flow.json" : "knowledge-content.json";
  const pool = records(jsonOf(input.evidence, file));
  const target = pool.find((p) => String(p.id) === String(item.id));
  const label = `${flow ? "workflow" : "knowledge content"} ${String(item.id)}`;
  if (!target) return { item, label, why: `it is not in ${file}` };
  const named = flow
    ? isRec(target.name) && locale
      ? text(target.name[locale])
      : undefined
    : isRec(target.locales) && locale && isRec(target.locales[locale])
      ? text((target.locales[locale] as Rec).message)
      : undefined;
  const title = `${label}${named ? ` ("${named}")` : ""}`;
  const segments = records(jsonOf(input.evidence, "segments.json"));
  const active = activeSegments4x(input.page, segments);
  if (active.ids.size > 0) {
    const key = flow ? "flows" : "knowledgeContents";
    const listed = segments
      .filter((s) => active.ids.has(String(s.id)))
      .some(
        (s) =>
          Array.isArray(s[key]) &&
          (s[key] as unknown[]).some((x) => String(x) === String(item.id)),
      );
    if (!listed && active.known)
      return { item, label: title, why: "no active segment lists it" };
  } else if (!active.known) {
    return {
      item,
      label: title,
      open: true,
      why: "segments decide in the browser",
    };
  }
  const when = schedule4x(target, input.now);
  if (
    when.kind === "outside" ||
    when.kind === "no-zone" ||
    when.kind === "bad-zone"
  ) {
    return {
      item,
      label: title,
      why: "it is outside its schedule or its time zone is unreadable",
    };
  }
  if (when.kind === "edge")
    return {
      item,
      label: title,
      open: true,
      why: "it is within a day of its schedule's edge",
    };
  if (!locale)
    return {
      item,
      label: title,
      open: true,
      why: "the page's language was not decided",
    };
  if (!named)
    return { item, label: title, why: `it has no name for locale ${locale}` };
  return { item, label: title };
}

function nameFinding(ctx: Ctx): Finding {
  const base = row("ON4-O4-02", "O4-02", "Item", ctx.subject);
  if (!ctx.publishing) {
    return {
      ...base,
      label: "Publishing is off: the task needs no name per language",
      status: "info",
    };
  }
  if (!ctx.locale) {
    return {
      ...base,
      label: `"${ctx.name}"'s name in the page's language: not checked`,
      status: "unknown",
      reason:
        "The page's language was not decided, and with publishing on a task shows only with a name in that language.",
    };
  }
  const named = isRec(ctx.task.name)
    ? text(ctx.task.name[ctx.locale])
    : undefined;
  return named
    ? {
        ...base,
        label: `"${ctx.name}" has a name for locale ${ctx.locale}`,
        status: "pass",
      }
    : {
        ...base,
        label: `"${ctx.name}" has no name for locale ${ctx.locale}`,
        status: "fail",
        reason:
          "With publishing on, the 4.x player shows an onboarding task only with a name in the current language (`onboarding.selector.ts:39`).",
        fix: "In 4.x Studio, translate the task's name, publish and reload.",
        evidence: [`${FILE}: name.${ctx.locale} missing`],
      };
}

function deploymentFindings(ctx: Ctx): { findings: Finding[]; kept: Rec[] } {
  const base = row("ON4-O4-05", "O4-05", "Item", ctx.subject);
  const task = deployment(ctx.task.deployment, "maybe");
  const items = records(ctx.task.items);
  const kept: Rec[] = [];
  const dropped: string[] = [];
  const maybe: string[] = [];
  for (const item of items) {
    const label = `${item.type === WORKFLOW ? "workflow" : "knowledge content"} ${String(item.id)}`;
    const verdict =
      item.type === WORKFLOW
        ? deployment(item.itemDeployment, "maybe")
        : item.type === KNOWLEDGE
          ? deployment(item.itemDeployment, "no")
          : "no";
    if (verdict === "no") dropped.push(label);
    else {
      kept.push(item);
      if (verdict === "maybe") maybe.push(label);
    }
  }
  const findings: Finding[] = [];
  if (task === "no") {
    findings.push({
      ...base,
      label: `"${ctx.name}" is deployed here`,
      status: "fail",
      reason:
        "The task is neither Published nor Ready, so the player drops it when it loads.",
      fix: "In 4.x Studio, publish the task and reload.",
      evidence: [
        `${FILE}: deployment ${String(ctx.task.deployment ?? "none")}`,
      ],
    });
    return { findings, kept: [] };
  }
  if (task === "maybe" || maybe.length > 0) {
    findings.push({
      ...base,
      label: `"${ctx.name}"${task === "maybe" ? "" : `'s items ${maybe.join(", ")}`} are Ready, not Published`,
      status: "unknown",
      candidate: true,
      reason:
        "Ready content shows only on a non-production environment; on production the player drops it.",
      fix: "In 4.x Studio, publish it and reload.",
    });
  }
  if (dropped.length > 0) {
    findings.push({
      ...base,
      label: `${dropped.length} of "${ctx.name}"'s ${items.length} items are dropped as not deployed`,
      status: "unknown",
      candidate: true,
      fix: "In 4.x Studio, publish those items and reload.",
      reason: `${dropped.join(", ")}: a knowledge-content item must be Published, a workflow item Published or Ready, and only workflow and knowledge-content items are kept.`,
    });
  } else if (task === "yes" && maybe.length === 0) {
    findings.push({
      ...base,
      label: `"${ctx.name}" and its items are deployed here`,
      status: "pass",
    });
  }
  return { findings, kept };
}

function itemsFindings(ctx: Ctx, kept: Rec[]): Finding[] {
  const left = row("ON4-O4-01", "O4-01", "Item", ctx.subject);
  if (!ctx.publishing) {
    return [
      kept.length > 0
        ? {
            ...left,
            label: `"${ctx.name}" has ${kept.length} item(s) after loading`,
            status: "pass",
          }
        : {
            ...left,
            label: `"${ctx.name}" has an item left`,
            status: "fail",
            reason:
              "No item is left once the player keeps only deployable ones, so the task never shows.",
            fix: "In 4.x Studio, add a published workflow or knowledge content to the task, publish and reload.",
          },
    ];
  }
  const verdicts = kept.map((item) => itemVerdict(ctx, item));
  const shown = verdicts.filter((v) => !v.why);
  const open = verdicts.filter((v) => v.why && v.open);
  const gone = verdicts.filter((v) => v.why && !v.open);
  const out: Finding[] = [];
  if (gone.length > 0 || open.length > 0) {
    out.push({
      ...row("ON4-O4-03", "O4-03", "Item", ctx.subject),
      label: `${gone.length + open.length} of "${ctx.name}"'s items are left out or undecided`,
      status: gone.length > 0 && open.length === 0 ? "fail" : "unknown",
      ...(open.length > 0 ? { candidate: true } : {}),
      reason: [...gone, ...open].map((v) => `${v.label}: ${v.why}`).join("; "),
      fix: "In 4.x Studio, translate, schedule or segment the items so this user gets them, publish and reload.",
    });
  } else if (verdicts.length > 0) {
    out.push({
      ...row("ON4-O4-03", "O4-03", "Item", ctx.subject),
      label: `Every item of "${ctx.name}" is kept for this user`,
      status: "pass",
    });
  }
  out.push(
    shown.length > 0
      ? {
          ...left,
          label: `"${ctx.name}" has ${shown.length} item(s) left`,
          status: "pass",
        }
      : open.length > 0
        ? {
            ...left,
            label: `Whether "${ctx.name}" has an item left: not decided`,
            status: "unknown",
            reason:
              "The task shows only with at least one item left; whether one is depends on what the browser decides.",
          }
        : {
            ...left,
            label: `"${ctx.name}" has an item left`,
            status: "fail",
            reason:
              "Every item is filtered out, and a task with no item left never shows (`onboarding.selector.ts:72-78`).",
            fix: "Fix the items listed in the row above, publish and reload.",
          },
  );
  return out;
}

/** O4-06: only workflow and knowledge-content items tick, from the user's completed lists (`onboarding-list.component.tsx:91-108`; `user-identification.selectors.ts:36-54`). */
function tickFinding(ctx: Ctx, kept: Rec[]): Finding {
  const base = row("ON4-O4-06", "O4-06", "User history", ctx.subject);
  const user = Object.values(ctx.input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
  const json =
    user?.status === "ok" && isRec(user.json) ? user.json : undefined;
  if (!json) {
    return {
      ...base,
      label: "Ticks: the user's file was not read",
      status: "unknown",
      reason:
        "Ticks come from the user's completed workflows and knowledge contents in their file.",
    };
  }
  const progress = isRec(json.toolsCompletionProgress)
    ? json.toolsCompletionProgress
    : {};
  const done = (key: string) =>
    new Set(records(progress[key]).map((r) => String(r.id)));
  const flows = done("flows");
  const contents = done("customContents");
  const ticked = kept.filter((i) =>
    i.type === WORKFLOW
      ? flows.has(String(i.id))
      : i.type === KNOWLEDGE
        ? contents.has(String(i.id))
        : false,
  );
  return {
    ...base,
    label: `${ticked.length} of "${ctx.name}"'s ${kept.length} items are ticked in the user's file`,
    status: "info",
    reason:
      "An item ticks only once the user's file records that workflow or knowledge content as done.",
  };
}

function droppedFinding(
  file: LoadedFile,
  query: string | undefined,
): GroupOutput {
  const task = namedTask4x(records(file.json), query);
  const name = task ? (namesOf(task)[0] ?? String(task.id)) : "";
  const drop = task
    ? droppedItemCause(file, task, "onboarding task", name, "")
    : undefined;
  if (!task || !drop) return { rows: [], causes: [] };
  const empty = drop.params.field === "items";
  return collect(V, [
    {
      ...row(
        empty ? "ON4-O4-01" : "ON4-O4-02",
        empty ? "O4-01" : "O4-02",
        "Item",
        String(task.id),
      ),
      label: empty
        ? `"${name}" has an item left`
        : `"${name}" has a name in the page's language`,
      status: "fail",
      reason: drop.summary,
      fix: drop.fix,
      evidence: drop.evidence,
    },
  ]);
}

/** @internal */
export function runOnboarding4x(input: Onboarding4xInput): GroupOutput {
  if (!input.symptoms.includes("S-ONBOARD")) return { rows: [], causes: [] };
  const file = fileOf(input.evidence, FILE);
  const task = namedTask4x(keptRows(file), input.query);
  if (!task) {
    const dropped = droppedFinding(file, input.query);
    return dropped.rows.length > 0
      ? dropped
      : collect(
          V,
          notPublishedRows4x(
            input,
            { family: "ON4", noun: "onboarding task", file: FILE },
            namesOf,
          ),
        );
  }
  const publishing = publishing4x(input.evidence);
  const ctx: Ctx = {
    input,
    task,
    name: namesOf(task)[0] ?? String(task.id),
    subject: String(task.id),
    publishing: publishing !== "off",
    locale: pickLocale4x(
      jsonOf(input.evidence, "langs.json"),
      jsonOf(input.evidence, "app-data.json"),
      input.page,
    )?.id,
  };
  const g: Item4x = {
    family: "ON4",
    noun: "onboarding task",
    file: FILE,
    item: task,
    name: ctx.name,
    subject: ctx.subject,
  };
  const own = Array.isArray(task.segments) ? task.segments.map(String) : [];
  const { findings, kept } = deploymentFindings(ctx);
  return collect(V, [
    ...openUnlessFlagsRead([nameFinding(ctx)], publishing, FILE),
    ...findings,
    ...openUnlessFlagsRead(itemsFindings(ctx, kept), publishing, FILE),
    // O4-04: the task's own `segments[]` decide (`onboarding.selector.ts:87-100`).
    audienceRow(
      g,
      "O4-04",
      input,
      (segments) => segments.some((s) => own.includes(String(s.id))),
      "the task's own segments",
    ),
    tickFinding(ctx, kept),
  ]);
}

export const onboarding4x: CheckGroupPack<Onboarding4xInput> = {
  id: "onboarding-4x",
  version: V,
  groups: ["Item", "Audience", "User history"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && symptom === "S-ONBOARD"
      ? [
          FILE,
          "flow.json",
          "knowledge-content.json",
          "segments.json",
          "langs.json",
          "feature-flag.json",
        ]
      : [],
  run: runOnboarding4x,
};
