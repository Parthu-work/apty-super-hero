/**
 * A 4.x rule's inputs, decided without running anything (A-3, A-4 for 4.x).
 * The player resolves each rule's `ruleContextPool` (apty-assist @bbb4cbc
 * `player3.0/src/services/rule-engine.service.ts:104-265`) and hands it to
 * `ruleEvaluator` from the closed `@apty/rules-engine`, so the rule's truth
 * stays "?" (AUDIT-CORRECTIONS D6.7). What the Agent can decide is each
 * input: a custom script that is one `return <literal>` (`:233-245`, the
 * player reads `!!result`), and a CSS or XPath element, in the top page or
 * the frame its `IFramePath` leads to (`:92`, `:139`), by the same page
 * probe the step rows use (D6.3: XPath is direct, CSS goes through the
 * closed selection library, so a CSS answer is likely only).
 * Window variables (D6.8) and inactivity timers stay open. A script's text
 * never appears in a row (A8).
 */
import { constantScriptResult } from "@apty/agent-core";
import type { FrameStep4x } from "../probes/frame-elements-4x.js";
import { elementWhere4x, framePath4x, placeText } from "./element-frames-4x.js";
import { isRec, type Rec, text } from "./pack-kit.js";
import type { PageFacts4x } from "./page-facts-4x.js";

interface RuleInputs4x {
  decided: string[];
  open: string[];
}

/** The page probe's id for a rule element, beside the step ids. */
const ruleElementId = (ruleId: string, key: string) => `rule:${ruleId}:${key}`;

const poolOf = (rule: Rec, name: string): Rec => {
  const pool = isRec(rule.ruleContextPool)
    ? rule.ruleContextPool[name]
    : undefined;
  return isRec(pool) ? pool : {};
};

const IDENTIFIED_BY: Record<number, string> = {
  1: "element selection",
  2: "a custom script",
  5: "a jQuery selector",
};

/** `elementIdentificationType || ElementSelection` (rule-engine.service.ts:124-126). */
const typeOf = (element: Rec) => Number(element.elementIdentificationType) || 1;

const selectorOf = (element: Rec): string | undefined => {
  const type = typeOf(element);
  if (type === 3) return text(element.CSS);
  if (type === 4) return text(element.XPath);
  return undefined;
};

/** The CSS and XPath rule elements, each with the frames it is looked for in, for the page probe. */
export function ruleProbes4x(rule: Rec): FrameStep4x[] {
  return Object.entries(poolOf(rule, "elementPool")).flatMap(
    ([key, element]): FrameStep4x[] => {
      if (!isRec(element)) return [];
      const type = typeOf(element);
      const selector = selectorOf(element);
      if (!selector || (type !== 3 && type !== 4)) return [];
      const id = ruleElementId(String(rule.id), key);
      const framePath = framePath4x(element);
      return [
        framePath.length > 0
          ? { id, type, selector, framePath }
          : { id, type, selector },
      ];
    },
  );
}

const labelOf = (element: Rec, key: string) => {
  const label = isRec(element.label) ? text(element.label.text) : undefined;
  return `"${(label ?? key).slice(0, 60)}"`;
};

const IN_FRAME: Record<string, string> = {
  present: "found and visible",
  not_visible: "found but covered or off screen",
  absent: "not found",
};

const SEEN: Record<string, string> = {
  present: "on the page and visible",
  not_visible: "on the page but covered or off screen",
  absent: "not on this page",
};

export function ruleInputs4x(rule: Rec, page: PageFacts4x): RuleInputs4x {
  const decided: string[] = [];
  const open: string[] = [];
  const wrapper = page.mode === "injected" ? "native-function" : "sval-4x";
  for (const entry of Object.values(poolOf(rule, "customScriptPool"))) {
    const script = isRec(entry) ? text(entry.script) : undefined;
    const value =
      script === undefined ? undefined : constantScriptResult(script, wrapper);
    if (value === undefined) {
      open.push("a custom script (code the Agent does not run)");
    } else {
      decided.push(
        `a custom script always returns ${value} (decided by reading the script)`,
      );
    }
  }
  for (const [key, element] of Object.entries(poolOf(rule, "elementPool"))) {
    if (!isRec(element)) continue;
    const label = labelOf(element, key);
    const type = typeOf(element);
    if (type !== 3 && type !== 4) {
      open.push(
        text(element.IFramePath)
          ? `element ${label} (in a frame, which the player's frame service decides)`
          : `element ${label} (found by ${IDENTIFIED_BY[type] ?? `type ${type}`}, which the player's closed library decides)`,
      );
      continue;
    }
    const how = type === 4 ? "XPath" : "CSS, the page's own lookup; likely";
    const path = framePath4x(element);
    const where = elementWhere4x(
      page,
      ruleElementId(String(rule.id), key),
      path,
    );
    if (where.kind === "frame") {
      if (where.reach.reach === "unreachable" && !where.reach.inferred) {
        decided.push(
          `element ${label} is in ${placeText(where.place)}, where the player does not run`,
        );
      } else if (where.reach.reach !== "reachable") {
        open.push(
          `element ${label} (in ${placeText(where.place)}, where the player may not run)`,
        );
      } else if (where.state !== "unknown") {
        decided.push(
          `element ${label} (${how}) is ${IN_FRAME[where.state]} in ${placeText(where.place)}`,
        );
      } else {
        open.push(`element ${label} (not probed in its frame)`);
      }
    } else if (where.kind === "no-frame" && where.why === "no-depth") {
      decided.push(
        `element ${label} names a frame ${where.levels} level${where.levels === 1 ? "" : "s"} deep, and this page has none`,
      );
    } else if (where.kind === "top" && SEEN[where.state]) {
      decided.push(
        `element ${label} (${how}) is ${SEEN[where.state]}${
          where.inFrame
            ? ` (it is in ${placeText(where.inFrame)}, which the element does not name)`
            : ""
        }`,
      );
    } else if (path.length > 0) {
      open.push(
        `element ${label} (in a frame, which the player's frame service decides)`,
      );
    } else {
      open.push(`element ${label} (not probed on this page)`);
    }
  }
  for (const key of Object.keys(poolOf(rule, "windowPool"))) {
    open.push(
      `window variable ${key.slice(0, 60)} (read by the player in the top window, D6.8)`,
    );
  }
  const pool = isRec(rule.ruleContextPool) ? rule.ruleContextPool : {};
  if (Array.isArray(pool.timeOutPool) && pool.timeOutPool.length > 0) {
    open.push("an inactivity timer (decided by time on the page)");
  }
  return { decided, open };
}

/** The reason's tail: "Its inputs: …" or nothing when the pool is empty. */
export function inputsSentence(inputs: RuleInputs4x): string {
  const parts = [
    ...(inputs.decided.length
      ? [`decided here: ${inputs.decided.join("; ")}`]
      : []),
    ...(inputs.open.length ? [`still open: ${inputs.open.join("; ")}`] : []),
  ];
  return parts.length ? ` Its inputs, ${parts.join(". ")}.` : "";
}
