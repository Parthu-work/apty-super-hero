/**
 * Element conditions in the rule pass (A-4): `element.<pool key>.(exists|
 * visible|text)` decided by the selector probe the element check uses. The
 * player resolves each rule's `ruleContextPool.elementPool` entry to
 * `{ exists, visible, text }` (apty-dap @3f3adba
 * `libs/client/rules-evaluation/src/context/rule-evaluation-context.service.ts:76-86,241-246`;
 * the pool holds element definitions, `rule.schema.ts:143`). The Agent
 * decides one only when the selector is CSS, XPath or picker and matches
 * exactly one element where the player looks; otherwise "?" with the reason
 * (master WP5 sources table). The element's text is not read.
 */
import type { rules } from "@apty/agent-core";
import type { FrameProbe } from "../element-probe.js";
import { ACTIVE, JQUERY_ONLY, type Probe } from "./element-not-found.js";
import { isRec, text, texts } from "./pack-kit.js";

type Rec = Record<string, unknown>;
type Resolved = rules.Resolved;

/** At most this many elements are probed per pass; the rest stay "?". */
export const MAX_RULE_ELEMENTS = 20;

const unknown = (why: string): Resolved => ({ known: false, why });

async function stateOf(element: unknown, probe: Probe): Promise<Resolved> {
  if (!isRec(element)) return unknown("the rule's element is not in the file");
  const type = text(element.identificationType) ?? "(none)";
  const active = ACTIVE[type];
  if (!active) {
    return unknown(
      `the element is identified by ${type}, which is code the Agent does not run`,
    );
  }
  const selector = text(element[active.field]);
  if (!selector) return unknown(`the element's ${active.field} is empty`);
  if (active.language === "css" && JQUERY_ONLY.test(selector)) {
    return unknown(
      "the selector uses jQuery syntax, which the Agent does not run",
    );
  }
  const framePath = texts(element.iframesPath);
  const found = await probe({
    language: active.language,
    selector,
    shadowRoots: texts(element.shadowRootSelectors),
    ...(framePath.length > 0 ? { framePath } : {}),
  }).catch(() => undefined);
  if (!found?.ok) return unknown("the selector could not be run on this page");
  const onPath = (f: FrameProbe) =>
    f.depth === framePath.length && f.test?.onFramePath !== false;
  const routed = found.frames.filter(onPath);
  if (routed.some((f) => !f.answered)) {
    return unknown("a frame where the player looks did not answer");
  }
  const tests = routed.flatMap((f) => (f.test ? [f.test] : []));
  if (tests.some((t) => t.invalid)) {
    return unknown("the selector does not parse in the browser");
  }
  const matches = tests.reduce((n, t) => n + t.matchCount, 0);
  if (matches !== 1) {
    return unknown(
      matches === 0
        ? "the selector matches nothing on the page now; the element may appear later"
        : `the selector matches ${matches} elements, so which one the player takes is not decided here`,
    );
  }
  const chosen = tests.find((t) => t.matchCount === 1)?.chosen;
  return {
    known: true,
    value: { exists: true, visible: chosen?.rendered === true },
  };
}

/** Each kept rule's element pool, decided on the page by pool key. */
export async function ruleElementStates(
  rows: readonly Rec[],
  probe: Probe,
): Promise<Record<string, Resolved>> {
  const pool = new Map<string, unknown>();
  for (const row of rows) {
    const context = isRec(row.ruleContextPool) ? row.ruleContextPool : {};
    const elements = isRec(context.elementPool) ? context.elementPool : {};
    for (const [key, element] of Object.entries(elements)) {
      if (!pool.has(key)) pool.set(key, element);
    }
  }
  const out: Record<string, Resolved> = {};
  let probed = 0;
  for (const [key, element] of pool) {
    out[key] =
      probed++ < MAX_RULE_ELEMENTS
        ? await stateOf(element, probe)
        : unknown("too many elements in this pass to check them all");
  }
  return out;
}
