/**
 * The 4.x launcher rows (Phase 2, LN4). A launcher shows when its target
 * exists, it is within its schedule, its page (frame) is active, its
 * element is `Present`, it has a message in the reader's language (no
 * fallback), its rule does not hide it and the active segments list it
 * (`launchers.selectors.ts:26-78`). A launcher with no message, or none
 * in a known language, is the schema row's (SCH-01). Paths are under
 * apty-assist `player3.0/src/` at `bbb4cbc`.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import {
  audienceRow,
  elementRow,
  frameRow,
  type Item4x,
  listedIn,
  namedItem4x,
  notPublishedRows4x,
  ruleRow,
  scheduleRow,
  type Tool4xInput,
} from "./item-gates-4x.js";
import { locale4x } from "./load-4x.js";
import {
  fileOf,
  isRec,
  listKnown,
  type Rec,
  records,
  text,
} from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import type { RuleId } from "./types.js";

const V: AptyVersion = "4.x";

/** `LauncherType` (`shared/types/badge.types.ts:155-161`). */
const FLOW = 0;
const TEMPLATE = 5;
const TARGETS: Record<number, string> = {
  0: "flow",
  1: "URL",
  2: "video",
  3: "image",
  4: "text",
  5: "smart canvas template",
};

const at = (g: Item4x, condition: string, part?: string) => ({
  ruleId: `LN4-${condition}` as RuleId,
  condition,
  subject: part ? `${g.subject}:${part}` : g.subject,
});

/**
 * L4-01 (lines 35-46): a flow launcher needs its flow with a name in the
 * reader's language (unfiltered `flows`, `flows.selectors.ts:7`); a
 * template launcher its smart canvas template; any other its knowledge
 * content (`custom-content.selectors.ts:6`).
 */
function targetRow(
  g: Item4x,
  input: Tool4xInput,
  locale: string | undefined,
): Finding {
  const type = Number(g.item.launcherType);
  const kind = TARGETS[type] ?? "knowledge content";
  const [file, key] =
    type === FLOW
      ? ["flow.json", "flowId"]
      : type === TEMPLATE
        ? ["smart-canvas-templates.json", "templateId"]
        : ["knowledge-content.json", "customContentId"];
  const base = { ...at(g, "L4-01"), group: "Item" as const };
  const label = `"${g.name}" opens a ${kind} that exists`;
  const loaded = fileOf(input.evidence, file);
  const id = g.item[key];
  if (!listKnown(loaded)) {
    return {
      ...base,
      label,
      status: "unknown",
      reason: `${file} was not read (${loaded.status}), so the launcher's target is not checked.`,
    };
  }
  const rows = file === "flow.json" ? keptRows(loaded) : records(loaded.json);
  const target = rows.find((r) => id != null && String(r.id) === String(id));
  if (!target) {
    return {
      ...base,
      label,
      status: "fail",
      reason: `"${g.name}" opens ${kind} ${String(id ?? "(none)")}, which ${file} does not hold, so the player drops the launcher.`,
      fix: `In 4.x Studio, point the launcher at a published ${kind}, publish and reload.`,
      evidence: [`launcher.json: ${key} = ${String(id ?? "(none)")}`],
    };
  }
  if (type !== FLOW) return { ...base, label, status: "pass" };
  const names = isRec(target.name) ? target.name : {};
  const languages = Object.keys(names).filter((l) => text(names[l]));
  const evidence = [
    `flow.json: flow ${String(id)} named in locale ${languages.join(", ") || "none"}`,
  ];
  if (locale) {
    return languages.includes(locale)
      ? { ...base, label, status: "pass", evidence }
      : {
          ...base,
          label,
          status: "fail",
          reason: `"${g.name}" plays flow ${String(id)}, which has no name for locale ${locale}, so the player drops the launcher in this language.`,
          fix: "In 4.x Studio, translate the flow's name into this language, publish and reload.",
          evidence,
        };
  }
  return {
    ...base,
    label,
    status: "unknown",
    candidate: true,
    reason: `"${g.name}" plays flow ${String(id)}, which is named only in locale ${languages.join(", ") || "none"}; in any other language the player drops the launcher, and the page's language was not read.`,
    evidence,
  };
}

/**
 * L4-04: `checkLocaleId` has no fallback (`publishing.helpers.ts:75-85`):
 * a text message needs the launcher's `localeId`, a message per language
 * the reader's key.
 */
function localeRow(g: Item4x, locale: string | undefined): Finding {
  const base = { ...at(g, "L4-04"), group: "Item" as const };
  const label = `"${g.name}" has a message in the reader's language`;
  const message = g.item.hoverMessage;
  const languages =
    typeof message === "string"
      ? message && g.item.localeId != null
        ? [String(g.item.localeId)]
        : []
      : isRec(message)
        ? Object.keys(message)
        : [];
  const evidence = [
    `launcher.json: message for locale ${languages.join(", ") || "none"}`,
  ];
  if (languages.length === 0) {
    return {
      ...base,
      label: `"${g.name}" has a message`,
      status: "fail",
      reason: `"${g.name}" has no message in any language, and the 4.x player shows a launcher only with one, so it never shows.`,
      fix: "In 4.x Studio, give the launcher a message, publish and reload.",
      evidence,
    };
  }
  if (!locale) {
    return {
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason: `"${g.name}" has a message only for locale ${languages.join(", ") || "none"}, and the 4.x player shows a launcher only in those; the page's language was not read.`,
      evidence,
    };
  }
  return languages.includes(locale)
    ? { ...base, label, status: "pass", evidence }
    : {
        ...base,
        label,
        status: "fail",
        reason: `"${g.name}" has no message for locale ${locale}, and the 4.x player does not fall back to another language, so it hides the launcher.`,
        fix: "In 4.x Studio, give the launcher a message in this language, publish and reload.",
        evidence,
      };
}

/** L4-05 (`launchers.component.tsx:122-144`): how it shows and what a click opens. */
function actionRow(g: Item4x): Finding {
  const type = Number(g.item.launcherType);
  const opens =
    type === FLOW
      ? `plays flow ${String(g.item.flowId)} from step ${String(g.item.stepId ?? 1)}`
      : type === TEMPLATE
        ? `opens smart canvas template ${String(g.item.templateId)}`
        : `opens knowledge content ${String(g.item.customContentId)}`;
  return {
    ...at(g, "L4-05"),
    group: "Launch",
    label: `${g.item.showButton ? "A button" : "An icon"} on its element; a click ${opens}`,
    status: "info",
  };
}

/** L4-06 (lines 59-74): with active segments, the launcher and its flow or content must both be listed. */
function audienceLists(item: Rec): (segments: Rec[]) => boolean {
  const own = listedIn("launchers", item.id);
  const type = Number(item.launcherType);
  if (type === TEMPLATE) return own;
  const target =
    type === FLOW
      ? listedIn("flows", item.flowId)
      : listedIn("knowledgeContents", item.customContentId);
  return (segments) => own(segments) && target(segments);
}

/** @internal */
export function runLauncher4x(input: Tool4xInput): GroupOutput {
  if (!input.symptoms.includes("S-LAUNCHER")) return { rows: [], causes: [] };
  const item = namedItem4x(
    keptRows(fileOf(input.evidence, "launcher.json")),
    input.query,
  );
  if (!item) {
    return collect(
      V,
      notPublishedRows4x(input, {
        family: "LN4",
        noun: "launcher",
        file: "launcher.json",
        dropped: { ruleId: "LN4-L4-04", condition: "L4-04" },
      }),
    );
  }
  const id = String(item.id);
  const g: Item4x = {
    family: "LN4",
    noun: "launcher",
    item,
    name: text(item.name) ?? id,
    subject: id,
  };
  const part = (name: string): Item4x => ({ ...g, subject: `${id}:${name}` });
  const locale = locale4x(input)?.id;
  const out: Finding[] = [targetRow(g, input, locale)];
  // L4-02 covers three gates; each gets its own subject so none hides another.
  const schedule = scheduleRow(part("schedule"), "L4-02", input.now);
  if (schedule) out.push(schedule);
  out.push(
    frameRow(part("frame"), "L4-02", input.evidence, item.formId),
    elementRow(part("element"), "L4-02", input.page),
    localeRow(g, locale),
  );
  const rule = ruleRow(g, "L4-03", input.evidence);
  if (rule) out.push(rule);
  out.push(
    audienceRow(
      g,
      "L4-06",
      input,
      audienceLists(item),
      "its launchers and targets",
    ),
    actionRow(g),
  );
  return collect(V, out);
}

export const launcher4x: CheckGroupPack<Tool4xInput> = {
  id: "launcher-4x",
  version: V,
  groups: ["Item", "Context", "Element", "Rules", "Audience", "Launch"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && symptom === "S-LAUNCHER"
      ? [
          "app-data.json",
          "langs.json",
          "launcher.json",
          "flow.json",
          "knowledge-content.json",
          "smart-canvas-templates.json",
          "form.json",
          "segments.json",
          "rules.json",
        ]
      : [],
  run: runLauncher4x,
};
