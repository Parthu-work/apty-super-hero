/**
 * SCR-16/4x: a smart-canvas template opened by a launcher starts a flow only
 * from a click whose target is a `<button>` with `data-launch-content=
 * "workflow"`, `data-flow-id` and a non-zero `data-step-id`
 * (smart-canvas-template.component.tsx:30-66@bbb4cbc). The template's markup
 * is read as text and never rendered or run.
 */
import type { Finding } from "./check-group.js";
import { jsonOf, type Rec, records } from "./pack-kit.js";

/** LauncherType.Template (badge.types.ts:155-162@bbb4cbc). */
const TEMPLATE_LAUNCHER = 5;
const MAX_HTML = 200_000;

interface Tag {
  name: string;
  attrs: Map<string, string>;
  /** For a `<button>`: whether it holds other elements, whose clicks have them, not the button, as their target. */
  holdsElements: boolean;
}

const NAME = /[a-zA-Z][\w-]*/y;
const SPACE = /\s*/y;
const ATTR_NAME = /[^\s=>/]+/y;
const VALUE = /"([^"]*)"|'([^']*)'|([^\s>]+)/y;
const ELEMENT_START = /<[a-zA-Z]/g;
const WHITE = /\s/;
const DOUBLE = '"'.charCodeAt(0);
const SINGLE = "'".charCodeAt(0);
const SLASH = "/".charCodeAt(0);
const EQUALS = "=".charCodeAt(0);
const GT = ">".charCodeAt(0);

function tokenAt(re: RegExp, text: string, at: number) {
  re.lastIndex = at;
  return re.exec(text);
}

/**
 * For each position p just after a tag name: where the old TAG regex
 * (`<name((?:\s+attr(?:\s*=\s*value)?)*)\s*\/?>`) ended the attribute list
 * and the tag, or -1. Its backtracking from p never depends on where the tag
 * opened, so each position is settled once, right to left, in constant time
 * from the run ends below: linear in the markup (CodeQL js/redos).
 */
function tagEnds(text: string) {
  const n = text.length;
  // Run ends at or after each position; n (or -1 for a quote) past the text.
  const spaceEnd = new Int32Array(n + 2);
  const attrNameEnd = new Int32Array(n + 1);
  const bareEnd = new Int32Array(n + 1);
  const nextDouble = new Int32Array(n + 2);
  const nextSingle = new Int32Array(n + 2);
  spaceEnd[n] = n;
  spaceEnd[n + 1] = n;
  attrNameEnd[n] = n;
  bareEnd[n] = n;
  nextDouble[n] = -1;
  nextDouble[n + 1] = -1;
  nextSingle[n] = -1;
  nextSingle[n + 1] = -1;
  // Where the attribute list and the tag end from each position, or -1.
  const listEnd = new Int32Array(n + 1);
  const tagEnd = new Int32Array(n + 1);
  listEnd[n] = -1;
  tagEnd[n] = -1;
  const continueAt = (p: number, next: number) => {
    if (next < 0 || (tagEnd[next] as number) < 0) return false;
    listEnd[p] = listEnd[next] as number;
    tagEnd[p] = tagEnd[next] as number;
    return true;
  };
  // One pass from the end: position p reads only what lies at or after it.
  for (let p = n - 1; p >= 0; p--) {
    const c = text.charCodeAt(p);
    const white =
      c === 32 ||
      (c >= 9 && c <= 13) ||
      (c > 127 && WHITE.test(String.fromCharCode(c)));
    spaceEnd[p] = white ? (spaceEnd[p + 1] as number) : p;
    bareEnd[p] = white || c === GT ? p : (bareEnd[p + 1] as number);
    attrNameEnd[p] =
      white || c === EQUALS || c === GT || c === SLASH
        ? p
        : (attrNameEnd[p + 1] as number);
    nextDouble[p] = c === DOUBLE ? p : (nextDouble[p + 1] as number);
    nextSingle[p] = c === SINGLE ? p : (nextSingle[p + 1] as number);

    listEnd[p] = -1;
    tagEnd[p] = -1;
    const s = spaceEnd[p] as number;
    const name = s < n ? (attrNameEnd[s] as number) : s;
    if (s > p && name > s) {
      const equals = spaceEnd[name] as number;
      if (text.charCodeAt(equals) === EQUALS) {
        const v = spaceEnd[equals + 1] as number;
        const quote = text.charCodeAt(v);
        const close =
          quote === DOUBLE
            ? (nextDouble[v + 1] as number)
            : quote === SINGLE
              ? (nextSingle[v + 1] as number)
              : -1;
        if (close >= 0 && continueAt(p, close + 1)) continue;
        const bare = v < n ? (bareEnd[v] as number) : v;
        if (bare > v && continueAt(p, bare)) continue;
      }
      if (continueAt(p, name)) continue;
    }
    const at = text.charCodeAt(s);
    if (at === GT) {
      listEnd[p] = p;
      tagEnd[p] = s + 1;
    } else if (at === SLASH && text.charCodeAt(s + 1) === GT) {
      listEnd[p] = p;
      tagEnd[p] = s + 2;
    }
  }
  return { listEnd, tagEnd };
}

/** The attributes as the old ATTR regex read a tag's attribute list. */
function attrsOf(list: string): Map<string, string> {
  const attrs = new Map<string, string>();
  for (let at = 0; at < list.length; ) {
    const name = tokenAt(ATTR_NAME, list, at);
    if (!name) {
      at += 1;
      continue;
    }
    at += name[0].length;
    let value = "";
    const equals = at + (tokenAt(SPACE, list, at)?.[0].length ?? 0);
    if (list[equals] === "=") {
      const from = equals + 1;
      const found = tokenAt(
        VALUE,
        list,
        from + (tokenAt(SPACE, list, from)?.[0].length ?? 0),
      );
      if (found) {
        value = found[1] ?? found[2] ?? found[3] ?? "";
        at = VALUE.lastIndex;
      }
    }
    attrs.set(name[0].toLowerCase(), value);
  }
  return attrs;
}

/** The first of `sorted` at or after `at`, walking `cursor` forward only. */
function nextFrom(
  sorted: readonly number[],
  cursor: { i: number },
  at: number,
) {
  while (cursor.i < sorted.length && (sorted[cursor.i] ?? 0) < at)
    cursor.i += 1;
  return sorted[cursor.i] ?? Number.POSITIVE_INFINITY;
}

function tagsOf(html: string): Tag[] {
  const text = html.slice(0, MAX_HTML);
  const lower = text.toLowerCase();
  const closes: number[] = [];
  for (
    let at = lower.indexOf("</button");
    at >= 0;
    at = lower.indexOf("</button", at + 1)
  ) {
    closes.push(at);
  }
  const elements = [...text.matchAll(ELEMENT_START)].map((m) => m.index ?? 0);
  const { listEnd, tagEnd } = tagEnds(text);
  const closeCursor = { i: 0 };
  const elementCursor = { i: 0 };
  const out: Tag[] = [];
  for (
    let open = text.indexOf("<");
    open >= 0;
    open = text.indexOf("<", open + 1)
  ) {
    const name = tokenAt(NAME, text, open + 1);
    if (!name) continue;
    const afterName = open + 1 + name[0].length;
    const end = tagEnd[afterName] ?? -1;
    if (end < 0) continue;
    const tagName = name[0].toLowerCase();
    const close = nextFrom(closes, closeCursor, end);
    const holdsElements =
      tagName === "button" &&
      close !== Number.POSITIVE_INFINITY &&
      nextFrom(elements, elementCursor, end) < close;
    out.push({
      name: tagName,
      attrs: attrsOf(text.slice(afterName, listEnd[afterName])),
      holdsElements,
    });
    open = end - 1;
  }
  return out;
}

function problemOf(
  tag: Tag,
): { label: string; reason: string; fix: string } | undefined {
  if (tag.name !== "button") {
    return {
      label: `is a <${tag.name}>, not a <button>`,
      reason: `the player starts a flow only when the click's target is a <button>, so a click on this <${tag.name}> does nothing`,
      fix: "Make the element that names the flow a <button>.",
    };
  }
  if (tag.attrs.get("data-launch-content") !== "workflow") {
    return {
      label: 'has no data-launch-content="workflow"',
      reason:
        'the player starts a flow from a template button only when its data-launch-content is "workflow"',
      fix: 'Add data-launch-content="workflow" to the button.',
    };
  }
  const step = Number(tag.attrs.get("data-step-id"));
  if (!step) {
    return {
      label: "has no step ID",
      reason:
        "the player needs a non-zero data-step-id to start the flow, so the click only closes the template",
      fix: "Add data-step-id with the ID of the step to start from.",
    };
  }
  if (tag.holdsElements) {
    return {
      label: "holds other elements",
      reason:
        "a click on an element inside the button has that element, not the button, as its target, so the player ignores it; only a click on the button's own area starts the flow",
      fix: "Remove the elements inside the button, or give them pointer-events: none in the template's CSS.",
    };
  }
  return undefined;
}

export function smartCanvasFindings(
  evidence: Parameters<typeof jsonOf>[0],
  flowId: string,
  subject: string,
): Finding[] {
  const used = new Set(
    records(jsonOf(evidence, "launcher.json"))
      .filter((l) => Number(l.launcherType) === TEMPLATE_LAUNCHER)
      .map((l) => String(l.templateId)),
  );
  const templates = records(jsonOf(evidence, "smart-canvas-templates.json"));
  const out: Finding[] = [];
  for (const template of templates.filter((t: Rec) => used.has(String(t.id)))) {
    if (typeof template.templateHTML !== "string") continue;
    const name = String(template.name ?? template.id);
    tagsOf(template.templateHTML)
      .filter((tag) => tag.attrs.get("data-flow-id") === flowId)
      .forEach((tag, at) => {
        const problem = problemOf(tag);
        const base = {
          ruleId: "FL4-SCR-16" as const,
          condition: "SCR-16/4x",
          group: "Launch" as const,
          evidence: [`smart-canvas-templates.json: template "${name}"`],
          subject: `${subject}:smart-canvas:${String(template.id)}:${at}`,
        };
        out.push(
          problem
            ? {
                ...base,
                label: `Template "${name}": the element for this flow ${problem.label}`,
                status: "fail",
                reason: `Template "${name}" names this flow, but ${problem.reason}.`,
                fix: `${problem.fix} Publish and reload.`,
              }
            : {
                ...base,
                label: `Template "${name}" has a button that starts this flow`,
                status: "pass",
              },
        );
      });
  }
  return out;
}
