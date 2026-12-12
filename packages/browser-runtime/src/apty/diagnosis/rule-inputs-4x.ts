/**
 * A 4.x rule's inputs, decided without running anything (A-3, A-4 for 4.x).
 * The player resolves each rule's `ruleContextPool` (apty-assist @bbb4cbc
 * `player3.0/src/services/rule-engine.service.ts:104-265`) and hands it to
 * `ruleEvaluator` from the closed `@apty/rules-engine`, so the rule's truth
 * stays "?" (AUDIT-CORRECTIONS D6.7). What the Agent can decide is each
 * input: a custom script that is one `return <literal>` (`:233-245`, the
 * player reads `!!result`), and an XPath element with no frame path, by the
 * same page probe the step rows use (D6.3: XPath is direct, CSS goes
 * through the closed selection library, so a CSS answer is likely only).
 * Window variables (D6.8) and inactivity timers stay open. A script's text
 * never appears in a row (A8).
 */
import { constantScriptResult } from "@apty/agent-core";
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

/** The CSS and XPath rule elements in the top frame, for the page probe. */
export function ruleProbes4x(
  rule: Rec,
): Array<{ id: string; type: 3 | 4; selector: string }> {
  return Object.entries(poolOf(rule, "elementPool")).flatMap(
    ([key, element]) => {
      if (!isRec(element) || text(element.IFramePath)) return [];
      const type = typeOf(element);
      const selector = selectorOf(element);
      return selector && (type === 3 || type === 4)
        ? [{ id: ruleElementId(String(rule.id), key), type, selector }]
        : [];
    },
  );
}

const labelOf = (element: Rec, key: string) => {
  const label = isRec(element.label) ? text(element.label.text) : undefined;
  return `"${(label ?? key).slice(0, 60)}"`;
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
    if (text(element.IFramePath)) {
      open.push(
        `element ${label} (in a frame, which the player's frame service decides)`,
      );
      continue;
    }
    if (type !== 3 && type !== 4) {
      open.push(
        `element ${label} (found by ${IDENTIFIED_BY[type] ?? `type ${type}`}, which the player's closed library decides)`,
      );
      continue;
    }
    const seen = page.elements?.[ruleElementId(String(rule.id), key)];
    const state = seen ? SEEN[seen] : undefined;
    if (!state) {
      open.push(`element ${label} (not probed on this page)`);
    } else if (type === 4) {
      decided.push(`element ${label} (XPath) is ${state}`);
    } else {
      decided.push(
        `element ${label} (CSS, the page's own lookup; likely) is ${state}`,
      );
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
