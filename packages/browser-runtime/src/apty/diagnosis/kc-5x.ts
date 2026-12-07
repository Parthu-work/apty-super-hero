/**
 * The 5.x knowledge content rows (Phase 3, KC5). Publish, segments and the
 * visibility rule (K5-03) are the content check's (CNV); the schema drop is
 * SCH-01. Paths are under apty-dap `packages/` at `3f3adba`.
 */
import type { AptyVersion, CheckGroup, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { labelOf, type Rec, records, text } from "./pack-kit.js";
import { namedItem } from "./tooltip-5x.js";
import type { RuleId } from "./types.js";

/** @internal */
export interface KcPage5x {
  /** The reader's language, as the SE named it. */
  language?: string;
}

/** @internal */
export interface KcGroupInput extends GroupInputBase {
  page: KcPage5x;
}

const V: AptyVersion = "5.x";
const DEFAULT_LOCALE = "en";

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

const blank = (v: unknown) => typeof v !== "string" || v.trim() === "";

/** K5-02: the name in the reader's language, else English (`tool-items-schema/src/mappers/knowledge-content.mapper.ts:16-20`). */
function nameFinding(item: Rec, page: KcPage5x, subject: string): Finding {
  const base = row("KC5-K5-02", "K5-02", "Item", subject);
  const label =
    "The knowledge content has a name in the reader's language or English";
  const rows = records(item.locales);
  const codes = rows.flatMap((l) => text(l.locale) ?? []);
  const evidence = [`languages: ${codes.join(", ") || "(none)"}`];
  const language = page.language ?? DEFAULT_LOCALE;
  const named = [language, DEFAULT_LOCALE].some(
    (code) => !blank(rows.find((r) => r.locale === code)?.name),
  );
  if (named) return { ...base, label, status: "pass", evidence };
  return {
    ...base,
    label,
    status: page.language ? "fail" : "unknown",
    ...(page.language ? {} : { candidate: true }),
    reason: `The knowledge content has no ${language} or English name, so the player drops it everywhere: the list, launchers, checklists and links.`,
    fix: "In Studio, give it an English name (or one in the reader's language) and publish again.",
    evidence,
  };
}

/**
 * K5-01 and K5-04: `hideFromWidget` defaults to true when absent
 * (`shared/contracts/src/dap/knowledge-content/knowledge-content.schema.ts:52`),
 * and a hidden item leaves the widget list only
 * (`knowledge-content.mapper.ts:31`; `cdn/cdn.service.ts:418`).
 */
function hideFinding(item: Rec, subject: string): Finding {
  const label = "The knowledge content is not hidden from the widget list";
  if (item.hideFromWidget === undefined) {
    return {
      ...row("KC5-K5-01", "K5-01", "Item", subject),
      label,
      status: "fail",
      reason:
        "The published item has no hideFromWidget field, and the player then hides it from the widget list; a launcher, checklist or button still opens it.",
      fix: "In Studio, set the item to show in the widget and publish again.",
      evidence: ["knowledge-content.json: hideFromWidget absent"],
    };
  }
  return item.hideFromWidget === true
    ? {
        ...row("KC5-K5-04", "K5-04", "Item", subject),
        label,
        status: "fail",
        reason:
          "It is set to hide from the widget, so it is not in the widget list; a launcher, checklist or button still opens it.",
        fix: "In Studio, turn off hiding it from the widget and publish again.",
        evidence: ["knowledge-content.json: hideFromWidget true"],
      }
    : { ...row("KC5-K5-04", "K5-04", "Item", subject), label, status: "pass" };
}

/** K5-06: opened by id it still passes its audience and rule (`cdn/cdn.service.ts:468-479`). */
const byIdFinding = (subject: string): Finding => ({
  ...row("KC5-K5-06", "K5-06", "Launch", subject),
  label:
    "Opened from a launcher, checklist or button, it still needs its audience and rule to pass",
  status: "info",
});

/**
 * K5-05: a `KC:` link looks up `KC-<id>` against the items' ids, which are
 * UUIDs (`permalink/permalink.service.ts:116-118`; `cdn/cdn.service.ts:888-894`;
 * `knowledge-content.schema.ts:159-171`), so it never matches: an Apty defect.
 */
const linkFinding = (subject: string): Finding => ({
  ...row("KC5-K5-05", "K5-05", "Launch", subject),
  label: "A KC: link opens the knowledge content",
  status: "unknown",
  candidate: true,
  reason:
    "The player looks a KC: link up as 'KC-' plus the link's key against the items' IDs, which are UUIDs, so it finds nothing and opens nothing. This reads as an Apty defect.",
  fix: "Open it from the widget, a launcher or a checklist instead, and report the KC: link to Apty support.",
});

/**
 * C-19 (inferred): a URL item opens with window.open
 * (`tool-items/knowledge-content/knowledge-content.service.ts:95-99`;
 * `browser/browser.service.ts:5-7`), which a browser may block outside a
 * click: from a link or an announcement.
 */
const popupFinding = (subject: string): Finding => ({
  ...row("KC5-C-19", "C-19", "Launch", subject),
  label: "The browser lets the knowledge content open its page",
  status: "unknown",
  candidate: true,
  reason:
    "A URL item opens in a new window. Opened without a click (from a link or an announcement), the browser may block that window.",
  fix: "Allow pop-ups for this site in the browser, or open the item from the widget with a click.",
});

/** @internal */
export function runKc5x(input: KcGroupInput): GroupOutput {
  const shown = input.symptoms.includes("S-KC");
  const linked = input.symptoms.includes("S-LINK");
  if (!shown && !linked) return { rows: [], causes: [] };
  const { item } = namedItem(input, "knowledge-content.json");
  if (!item) return { rows: [], causes: [] };
  const subject = text(item.sourceId) ?? labelOf(item);
  const out: Finding[] = [nameFinding(item, input.page, subject)];
  if (shown) out.push(hideFinding(item, subject), byIdFinding(subject));
  if (linked) out.push(linkFinding(subject));
  if (item.type === "URL") out.push(popupFinding(subject));
  return collect(V, out);
}

export const kc5x: CheckGroupPack<KcGroupInput> = {
  id: "kc-5x",
  version: V,
  groups: ["Item", "Launch"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && (symptom === "S-KC" || symptom === "S-LINK")
      ? ["app-data.json", "knowledge-content.json", "segment.json"]
      : [],
  run: runKc5x,
};
