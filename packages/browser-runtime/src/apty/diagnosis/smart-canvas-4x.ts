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

const TAG =
  /<([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g;
const ATTR = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

function tagsOf(html: string): Tag[] {
  const text = html.slice(0, MAX_HTML);
  const out: Tag[] = [];
  for (const match of text.matchAll(TAG)) {
    const name = (match[1] ?? "").toLowerCase();
    const attrs = new Map<string, string>();
    for (const a of (match[2] ?? "").matchAll(ATTR)) {
      attrs.set((a[1] ?? "").toLowerCase(), a[2] ?? a[3] ?? a[4] ?? "");
    }
    const after = (match.index ?? 0) + match[0].length;
    const close = text.toLowerCase().indexOf("</button", after);
    const inner =
      name === "button" && close >= 0 ? text.slice(after, close) : "";
    out.push({ name, attrs, holdsElements: /<[a-zA-Z]/.test(inner) });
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
