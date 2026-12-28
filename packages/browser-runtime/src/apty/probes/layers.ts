/**
 * What lies over Apty's boxes on the page (WP7): each balloon, icon,
 * button, announcement and the widget now drawn is hit-tested at nine
 * points with `elementsFromPoint`, and what the page draws there above it
 * is described. Read only, in the isolated world.
 *
 * 5.x boxes are in open shadow roots under `[data-apty-root]`
 * (`apty-root.ts:10`, ids in `theme.helpers.ts:3-8@7136bd44`); 4.x boxes
 * are in the page (`common-helpers.ts:43-48@bbb4cbc`).
 */
import type { AptyVersion } from "@apty/agent-core";
import type { ContentKind } from "../diagnosis/types.js";

export interface Cover {
  tag: string;
  role?: string;
  /** An id or a class that holds no value, to find the element by. */
  name?: string;
  zIndex?: number;
  /** The browser's top layer: a modal dialog, a popover, or the full-screen element. */
  top?: "dialog" | "popover" | "fullscreen";
}

export interface AptyBox {
  kind?: ContentKind | "widget";
  itemId?: string;
  zIndex?: number;
  /** Hit-tested points of nine, and those with something of the page above. */
  tested: number;
  covered: number;
  /** Of the covered points, those under something that is painted. */
  painted: number;
  by?: Cover;
}

export interface Layers {
  boxes: AptyBox[];
  /** 4.x: rules of the page's own style sheets that match an Apty box. */
  styles?: { rules: number; properties: string[] };
}

/** Serialised on its own by `chrome.scripting`. @internal */
export function layersInPage(): Layers {
  const FIVE =
    '[id^="apty-"][id$="-balloon"],[id^="apty-"][id$="-icon"],[id^="apty-"][id$="-button"],[data-apty-workflow-step],[data-apty-floating-step-card],.apty-popup,[data-qa^="studio-extension-announcement-"],[data-qa^="apty-widget-need-help-button"],[data-qa^="apty-widget-window"]';
  const FOUR =
    '[id^="ln-"],.letznav-floating,.letznav-announcement,.letznav-player-panel';
  const APTY =
    '[data-apty-root],letznav-app-player,[id^="ln-"],[class*="letznav-"]';
  const KINDS: Record<string, ContentKind> = {
    "icon-tooltip": "tooltip",
    "floating-tooltip": "tooltip",
    launcher: "launcher",
    validation: "validation",
    "attached-step": "workflow",
    "0": "launcher",
    "1": "tooltip",
    "3": "validation",
    "4": "workflow",
  };
  const VISUAL =
    /^(?:color|background|font|display|visibility|opacity|position|z-index|transform|width|height|margin|padding|border|line-height|text|float|top|left|right|bottom|filter|overflow|max-|min-)/;
  const MOST = 60;

  const boxes: { el: Element; five: boolean }[] = [];
  const visit = (root: ShadowRoot, depth: number) => {
    if (depth > 4 || boxes.length >= MOST) return;
    for (const el of Array.from(root.querySelectorAll(FIVE))) {
      boxes.push({ el, five: true });
    }
    for (const el of Array.from(root.querySelectorAll("*")).slice(0, 5000)) {
      if (el.shadowRoot) visit(el.shadowRoot, depth + 1);
    }
  };
  for (const host of Array.from(
    document.querySelectorAll("[data-apty-root]"),
  )) {
    if (host.shadowRoot) visit(host.shadowRoot, 0);
  }
  for (const el of Array.from(document.querySelectorAll(FOUR))) {
    boxes.push({ el, five: false });
  }

  const parentOf = (el: Element): Element | null => {
    const root = el.getRootNode();
    return el.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
  };
  /** The outermost numeric z-index: the one that counts against the rest of the page. */
  const layerOf = (el: Element): { el?: Element; zIndex?: number } => {
    let found: { el?: Element; zIndex?: number } = {};
    for (let at: Element | null = el; at; at = parentOf(at)) {
      const z = Number.parseInt(getComputedStyle(at).zIndex, 10);
      if (!Number.isNaN(z)) found = { el: at, zIndex: z };
    }
    return found;
  };
  const is = (el: Element, selector: string) => {
    try {
      return el.matches(selector);
    } catch {
      return false;
    }
  };
  const topLayerOf = (el: Element) => {
    for (let at: Element | null = el; at; at = parentOf(at)) {
      if (is(at, "dialog:modal")) return { el: at, top: "dialog" as const };
      if (is(at, ":popover-open")) return { el: at, top: "popover" as const };
      if (document.fullscreenElement === at) {
        return { el: at, top: "fullscreen" as const };
      }
    }
    return undefined;
  };
  const paints = (el: Element): boolean => {
    if (/^(?:img|video|canvas|iframe|svg|object|embed)$/i.test(el.tagName)) {
      return true;
    }
    const style = getComputedStyle(el);
    if (style.visibility !== "visible" || Number(style.opacity) < 0.1) {
      return false;
    }
    const alpha = /^rgba\(.*,\s*([\d.]+)\)$/.exec(style.backgroundColor)?.[1];
    return (
      (style.backgroundColor !== "transparent" &&
        (alpha === undefined || Number(alpha) >= 0.1)) ||
      style.backgroundImage !== "none"
    );
  };
  const SAFE = /^[a-z][a-z_-]{1,40}$/i;
  const described = (el: Element): Cover => {
    const top = topLayerOf(el);
    const layer = layerOf(el);
    const shown = top?.el ?? layer.el ?? el;
    const cls = Array.from(shown.classList).find((c) => SAFE.test(c));
    const name = SAFE.test(shown.id) ? `#${shown.id}` : cls && `.${cls}`;
    const role = shown.getAttribute("role");
    return {
      tag: shown.tagName.toLowerCase().slice(0, 60),
      ...(role && SAFE.test(role) ? { role } : {}),
      ...(name ? { name } : {}),
      ...(layer.zIndex !== undefined ? { zIndex: layer.zIndex } : {}),
      ...(top ? { top: top.top } : {}),
    };
  };

  const read = boxes.slice(0, MOST).flatMap(({ el, five }): AptyBox[] => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (style.visibility !== "visible" || rect.width < 1 || rect.height < 1) {
      return [];
    }
    const over = new Map<Element, number>();
    let tested = 0;
    let covered = 0;
    let painted = 0;
    for (let i = 0; i < 9; i++) {
      const x = rect.left + (rect.width * ((i % 3) + 0.5)) / 3;
      const y = rect.top + (rect.height * (Math.floor(i / 3) + 0.5)) / 3;
      const stack = document.elementsFromPoint(x, y);
      const own = stack.findIndex((e) => e.closest(APTY));
      // A modal dialog makes everything outside it inert, which no hit test finds.
      const modal =
        own === -1
          ? stack[0] && topLayerOf(stack[0])?.top === "dialog"
          : undefined;
      if (own === -1 && !modal) continue;
      tested++;
      const above = (modal ? stack : stack.slice(0, own)).filter((e) => {
        if (!modal) return true;
        const r = e.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      });
      if (modal && above.length === 0) {
        const [backdrop] = stack;
        covered++;
        if (backdrop) over.set(backdrop, (over.get(backdrop) ?? 0) + 1);
        continue;
      }
      const [first] = above;
      if (!first) continue;
      covered++;
      if (above.some(paints)) painted++;
      over.set(first, (over.get(first) ?? 0) + 1);
    }
    if (tested === 0) return [];
    const most = [...over].sort((a, b) => b[1] - a[1])[0]?.[0];
    const { zIndex } = layerOf(el);
    const id = five
      ? /^apty-(.+)-(icon-tooltip|floating-tooltip|launcher|validation|attached-step)-(?:balloon|icon|button)$/.exec(
          el.id,
        )
      : /^ln-(\d+)-([0134])(?:-navtip)?$/.exec(el.id);
    const mark = `${el.getAttribute("data-qa") ?? ""} ${el.getAttribute("class") ?? ""}`;
    const kind =
      KINDS[id?.[2] ?? ""] ??
      (/apty-widget-|letznav-player-panel/.test(mark)
        ? "widget"
        : /studio-extension-announcement-|letznav-announcement/.test(mark)
          ? "announcement"
          : /letznav-floating/.test(mark) ||
              is(el, "[data-apty-workflow-step],[data-apty-floating-step-card]")
            ? "workflow"
            : undefined);
    return [
      {
        ...(kind ? { kind } : {}),
        ...(id?.[1] ? { itemId: id[1] } : {}),
        ...(zIndex !== undefined ? { zIndex } : {}),
        tested,
        covered,
        painted,
        ...(most ? { by: described(most) } : {}),
      },
    ];
  });

  const light = boxes.filter((b) => !b.five).slice(0, 10);
  if (light.length === 0) return { boxes: read };
  const inside = light
    .flatMap(({ el }) => [el, ...Array.from(el.querySelectorAll("*"))])
    .slice(0, 400);
  const properties = new Set<string>();
  let rules = 0;
  let left = 5000;
  const scan = (list: CSSRuleList) => {
    for (const rule of Array.from(list)) {
      if (left-- <= 0) return;
      if (rule instanceof CSSStyleRule) {
        const selector = rule.selectorText;
        if (/letznav|apty|#ln-/i.test(selector)) continue;
        if (/^(?:\*|html|body|:root)$/.test(selector)) continue;
        const set = Array.from(rule.style).filter((p) => VISUAL.test(p));
        if (set.length === 0 || !inside.some((e) => is(e, selector))) continue;
        rules++;
        for (const p of set) properties.add(p);
      } else if ("cssRules" in rule) {
        scan((rule as CSSGroupingRule).cssRules);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    const owner = sheet.ownerNode instanceof Element ? sheet.ownerNode : null;
    if (
      /^(?:chrome|moz)-extension:/.test(sheet.href ?? "") ||
      /letznav|apty/i.test(
        `${owner?.id ?? ""} ${owner?.getAttribute("data-styles") ?? ""} ${sheet.href ?? ""}`,
      )
    ) {
      continue;
    }
    try {
      scan(sheet.cssRules);
    } catch {
      // Another origin's style sheet cannot be read.
    }
  }
  return {
    boxes: read,
    styles: { rules, properties: [...properties].sort().slice(0, 12) },
  };
}

export async function layersOnTab(
  tabId: number | undefined,
  version: AptyVersion,
): Promise<Layers | undefined> {
  if (tabId === undefined) return undefined;
  try {
    const frames = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: layersInPage,
    });
    const read = frames.flatMap(({ result }) => (result ? [result] : []));
    if (read.length === 0) return undefined;
    const styles = read.flatMap((r) => (r.styles ? [r.styles] : []));
    return {
      boxes: read.flatMap((r) => r.boxes),
      ...(version === "4.x" && styles.length > 0
        ? {
            styles: {
              rules: styles.reduce((n, s) => n + s.rules, 0),
              properties: [...new Set(styles.flatMap((s) => s.properties))],
            },
          }
        : {}),
    };
  } catch {
    return undefined;
  }
}
