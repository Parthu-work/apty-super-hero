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
const BARE = /[^\s>]+/y;
const WHITE = /\s/g;
const ELEMENT_START = /<[a-zA-Z]/g;
const DOUBLE = '"'.charCodeAt(0);
const SINGLE = "'".charCodeAt(0);
const SLASH = "/".charCodeAt(0);
const EQUALS = "=".charCodeAt(0);

function tokenAt(re: RegExp, text: string, at: number) {
  re.lastIndex = at;
  return re.exec(text);
}

/** Where a sticky `re` matching at `at` ends, or `at`; no match is built. */
function tokenEnd(re: RegExp, text: string, at: number) {
  re.lastIndex = at;
  return re.test(text) ? re.lastIndex : at;
}

/**
 * Where the old TAG regex (`<name((?:\s+attr(?:\s*=\s*value)?)*)\s*\/?>`)
 * ended the attribute list and the tag from a position just after a tag
 * name, or -1. Its backtracking from a position never depends on where the
 * tag opened. From a position that is not white space only `\s*\/?>` can
 * match. Every other position a match moves on to follows a character that
 * is not white space, so is either that or the start of a run of white
 * space. One entry per run is enough, settled right to left in constant
 * work and native scans of tokens: linear in the markup (CodeQL js/redos),
 * with few JavaScript steps per character, which the coverage run slows most.
 */
function tagEnds(text: string) {
  const n = text.length;
  // At the start of each run of white space, where the run ends; 0 elsewhere.
  const runEnd = new Int32Array(n + 1);
  const starts: number[] = [];
  WHITE.lastIndex = 0;
  while (WHITE.test(text)) {
    const start = WHITE.lastIndex - 1;
    const stop = tokenEnd(SPACE, text, start);
    runEnd[start] = stop;
    starts.push(start);
    WHITE.lastIndex = stop;
  }
  // Where the attribute list and the tag end from a position, or -1: set
  // first where `\/?>` ends a tag, then for each run's start.
  const listEnd = new Int32Array(n + 1).fill(-1);
  const tagEnd = new Int32Array(n + 1).fill(-1);
  for (let gt = text.indexOf(">"); gt >= 0; gt = text.indexOf(">", gt + 1)) {
    listEnd[gt] = gt;
    tagEnd[gt] = gt + 1;
    if (text.charCodeAt(gt - 1) === SLASH) {
      listEnd[gt - 1] = gt - 1;
      tagEnd[gt - 1] = gt + 1;
    }
  }
  for (let i = starts.length - 1; i >= 0; i--) {
    const p = starts[i] as number;
    const s = runEnd[p] as number;
    // Where the match goes on after one more attribute, or -1.
    let next = -1;
    const name = tokenEnd(ATTR_NAME, text, s);
    if (name > s) {
      const equals = (runEnd[name] as number) || name;
      if (text.charCodeAt(equals) === EQUALS) {
        const v = (runEnd[equals + 1] as number) || equals + 1;
        const quote = text.charCodeAt(v);
        const close =
          quote === DOUBLE || quote === SINGLE
            ? text.indexOf(text.charAt(v), v + 1)
            : -1;
        if (close >= 0 && (tagEnd[close + 1] as number) >= 0) {
          next = close + 1;
        } else {
          const bare = tokenEnd(BARE, text, v);
          if (bare > v && (tagEnd[bare] as number) >= 0) next = bare;
        }
      }
      if (next < 0 && (tagEnd[name] as number) >= 0) next = name;
    }
    if (next >= 0) {
      listEnd[p] = listEnd[next] as number;
      tagEnd[p] = tagEnd[next] as number;
    } else if ((tagEnd[s] as number) >= 0) {
      listEnd[p] = p;
      tagEnd[p] = tagEnd[s] as number;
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
