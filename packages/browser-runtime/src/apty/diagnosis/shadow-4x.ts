/**
 * A 4.x step's element in or behind a shadow root (F4-89, F4-90, F4-91), as
 * apty-assist `player3.0/src/` looks for it:
 * - A picked step opens its shadow hosts with the bundled `selectRoot`
 *   (react-components/workflows/static-4.24.3/workflows.js) and, when the
 *   last host has no open root, searches the whole document instead.
 * - A CSS step is looked up in the document only: its identification
 *   carries no shadow hosts (shared/helpers/element-identification.helpers.ts:109-121).
 * - Either is also searched in every open shadow root, but only by the
 *   Injected player with the ShadowRootsPlayer flag on (:283-285, 194-235).
 * - A picked step's recorded path (aptyElementSelect) is searched with
 *   `root.querySelectorAll` in the same fallback root (workflows.js
 *   getIdentifiedElement, strategies module 81948), so it never reaches a
 *   shadow root once the host chain breaks.
 * - No lookup reaches a closed root: every one reads `host.shadowRoot`.
 * - Changes inside shadow roots are watched only with
 *   `customConfig.isShadowDOMSupportEnabled` (services/dom-tracking.service.ts:323-347).
 */
import type { Change4x } from "@apty/agent-core";
import type { ShadowHostCause4x, ShadowRead4x } from "../probes/shadow-4x.js";
import type { Finding } from "./check-group.js";
import { type Rec, texts } from "./pack-kit.js";
import type { RuleId } from "./types.js";

export interface StepShadow4x {
  step: Rec;
  where: string;
  read: ShadowRead4x | undefined;
  mode: "extension" | "injected" | undefined;
  /** The ShadowRootsPlayer flag. */
  fallback: boolean;
  /** The aptyElementSelect flag: a picked step's recorded path is searched too. */
  dynamic: boolean;
  /** What the player does when the step is not found. */
  missing: string;
}

const CLOSED_FIX =
  "Selecting the element again in 4.x Studio does not help: Studio cannot pick inside a closed shadow root either. Ask the application's developers to attach that shadow root in open mode, or attach the step to an element outside it (the host itself), then publish.";

const row = (condition: string, s: StepShadow4x) => ({
  ruleId: `FL4-${condition}` as RuleId,
  condition,
  group: "Element" as const,
  subject: String(s.step.id),
  source: "page" as const,
});

const deepSearch = (s: StepShadow4x) => s.mode === "injected" && s.fallback;

const CAUSE_TEXT: Record<ShadowHostCause4x, string> = {
  missing: "its selector matches nothing",
  closed: "its root is closed",
  notUpgraded: "it is a custom element not defined yet",
  noRoot: "the element it finds has no shadow root",
};

const found = (state: ShadowRead4x["state"] | undefined) =>
  state === "present" || state === "not_visible";

/** The injected player's shadow-DOM fallback finds the element in an open root. */
const rescued = (s: StepShadow4x, read: ShadowRead4x) =>
  deepSearch(s) && read.openMatches > 0;

const hosts = (step: Rec) => texts(step.shadowRoots);

/** F4-89: a picked step that names shadow hosts. */
export function pickedShadowRows4x(s: StepShadow4x): Finding[] {
  const read = s.read;
  const total = hosts(s.step).length;
  if (!read || total === 0) return [];
  const evidence = [`shadow hosts: ${total}`];
  if (!read.brokenHost) {
    return [
      found(read.state)
        ? {
            ...row("F4-89", s),
            label: `${s.where}: its shadow hosts open their roots and the element is in the innermost`,
            status: "pass",
            evidence,
          }
        : {
            ...row("F4-89", s),
            label: `${s.where}: its shadow hosts open their roots, but its selector matches nothing in the innermost`,
            status: "unknown",
            candidate: read.state === "absent",
            evidence,
            ...(read.state === "absent"
              ? {
                  reason: `${s.where}'s selector matches nothing inside the shadow root its ${total} host(s) open${s.dynamic ? "; the player's dynamic element search may still find it by its recorded path" : ""}. If it is not found, ${s.missing}.`,
                  fix: "In 4.x Studio, re-select the step's element on this page, publish and reload.",
                }
              : {}),
          },
    ];
  }
  const index = read.brokenHost.index + 1;
  const at = `shadow host ${index} of ${total}`;
  const fallsBack =
    "the player searches the whole document instead, never inside a shadow root";
  const base = {
    ...row("F4-89", s),
    evidence: [...evidence, `${at}: ${read.brokenHost.cause}`],
  };
  if (rescued(s, read)) {
    return [
      {
        ...base,
        label: `${s.where}: ${at} opens no root, but the shadow-DOM fallback searches open shadow roots`,
        status: "info",
        reason: `With ${at} opening no root, ${fallsBack}; the Injected player's shadow-DOM fallback then searches every open shadow root, where the selector matches ${read.openMatches} element(s), and takes the first.`,
      },
    ];
  }
  if (found(read.state)) {
    return [
      {
        ...base,
        label: `${s.where}: ${at} opens no root, so the player takes an element from the document`,
        status: "unknown",
        candidate: true,
        reason: `With ${at} opening no root (${CAUSE_TEXT[read.brokenHost.cause]}), ${fallsBack}, and finds an element there, which is probably not the one picked inside the shadow root.`,
        fix:
          read.brokenHost.cause === "closed"
            ? CLOSED_FIX
            : "In 4.x Studio, re-select the step's element on this page so its shadow hosts are recorded again, publish and reload.",
      },
    ];
  }
  if (read.brokenHost.cause === "closed") {
    return [
      {
        ...base,
        label: `${s.where}: ${at} has a closed shadow root the player cannot open`,
        status: "fail",
        reason: `${s.where}: ${at} is on the page, but its shadow root is closed. The player opens hosts through host.shadowRoot, which is null for a closed root, so ${fallsBack}, finds nothing there, and no 4.x lookup reaches the element; ${s.missing}.`,
        fix: CLOSED_FIX,
      },
    ];
  }
  if (read.brokenHost.cause === "notUpgraded") {
    return [
      {
        ...base,
        label: `${s.where}: ${at} is a custom element not defined yet, so it has no shadow root yet`,
        status: "unknown",
        candidate: true,
        reason: `${at} is on the page, but the page has not defined its custom element yet, so no shadow root is attached and ${fallsBack}. The player checks again every second, so the step shows once the page's script defines it; if it never does, ${s.missing}.`,
        fix: "Check again once the page has finished loading; if the host stays undefined, the script that defines it failed (see the console).",
      },
    ];
  }
  if (
    read.brokenHost.cause === "missing" &&
    read.openMatches === 0 &&
    read.closedMatches > 0
  ) {
    return [
      {
        ...base,
        label: `${s.where}: ${at} matches nothing, and the element sits behind a closed shadow root`,
        status: "fail",
        reason: `${s.where}: ${at} matches nothing on this page, so ${fallsBack}; the selector matches ${read.closedMatches} element(s), all behind a closed shadow root, which no 4.x lookup can open; ${s.missing}.`,
        fix: CLOSED_FIX,
      },
    ];
  }
  const why =
    read.brokenHost.cause === "noRoot"
      ? `${at} finds an element that has no shadow root, so it now points at another element`
      : `${at} matches nothing on this page${read.openMatches > 0 ? `, yet the selector matches ${read.openMatches} element(s) inside open shadow roots, so the host was probably renamed` : "; the host may not be rendered yet, or it was renamed"}`;
  return [
    {
      ...base,
      label:
        read.brokenHost.cause === "noRoot"
          ? `${s.where}: ${at} finds an element with no shadow root`
          : `${s.where}: ${at} matches nothing`,
      status: "fail",
      reason: `${s.where}: ${why}. Then ${fallsBack}; ${s.missing}.`,
      fix: "If the host shows only after a click or a load, check again once it shows; otherwise re-select the step's element in 4.x Studio so its shadow hosts are recorded, publish and reload.",
    },
  ];
}

/**
 * F4-90: a CSS step whose element the document lookup misses, found
 * inside a shadow root instead. Undefined when no shadow root holds it.
 */
export function cssShadowRow4x(s: StepShadow4x): Finding | undefined {
  const read = s.read;
  if (!read || read.state !== "absent") return undefined;
  if (read.openMatches > 0) {
    if (deepSearch(s)) {
      return {
        ...row("F4-90", s),
        label: `${s.where}: CSS selector matches only inside a shadow root, which the shadow-DOM fallback searches`,
        status: "info",
        reason: `The document lookup finds nothing, so the Injected player's shadow-DOM fallback searches every open shadow root, where the selector matches ${read.openMatches} element(s), and takes the first.`,
        evidence: [`open shadow-root matches: ${read.openMatches}`],
      };
    }
    return {
      ...row("F4-90", s),
      label: `${s.where}: CSS selector matches only inside a shadow root the player does not search`,
      status: "unknown",
      candidate: true,
      reason: `${s.where}'s CSS selector matches nothing in the document but ${read.openMatches} element(s) inside open shadow roots. A CSS step is looked up in the document only; the 4.x player searches shadow roots only in Injected mode with the ShadowRootsPlayer flag on, and ${s.mode === "injected" ? "that flag is off" : s.mode === "extension" ? "this page runs the Extension player" : "the player's mode was not read"}. So ${s.missing}.`,
      fix: "In 4.x Studio, select the step's element with the element picker so the step records its shadow hosts, publish and reload.",
      evidence: [`open shadow-root matches: ${read.openMatches}`],
    };
  }
  if (read.closedMatches > 0) {
    return {
      ...row("F4-90", s),
      label: `${s.where}: CSS selector matches only behind a closed shadow root`,
      status: "unknown",
      candidate: true,
      reason: `${s.where}'s CSS selector matches nothing in the document and ${read.closedMatches} element(s) only behind a closed shadow root, which no 4.x lookup can open; ${s.missing}.`,
      fix: CLOSED_FIX,
      evidence: [`closed shadow-root matches: ${read.closedMatches}`],
    };
  }
  return undefined;
}

/** The player finds the step's element inside an open shadow root. */
export function livesInShadow4x(s: StepShadow4x): boolean {
  const read = s.read;
  if (!read) return false;
  const type = Number(s.step.elementIdentificationType);
  if (type === 1 && hosts(s.step).length > 0) {
    return read.brokenHost ? rescued(s, read) : found(read.state);
  }
  return type === 3 && read.state === "absent" && rescued(s, read);
}

/**
 * F4-91: steps whose element lives in a shadow root, with shadow DOM
 * support off. The player then sees no change inside shadow roots and
 * re-checks a step only on its 1-2 s poll (services/play-flow.service.ts:258-260),
 * so an element there that renders late or is replaced can be missed, or
 * keep a stale advance listener, until a refresh. Undefined when app-data
 * was not read or no step's element is in a shadow root.
 */
export function shadowSupportRow4x(
  subject: string,
  places: readonly string[],
  support: boolean | undefined,
  /** Before `from` the top page's player likely misses the setting (IGNORE_DOM_FROM). */
  heard: { change: Change4x; release: string | undefined; from: string },
): Finding | undefined {
  if (support === undefined || places.length === 0) return undefined;
  const listed = places.slice(0, 5).join(", ");
  const base = {
    ruleId: "FL4-F4-91" as const,
    condition: "F4-91",
    group: "Element" as const,
    subject,
    evidence: [
      `app-data.json: config.customConfig.isShadowDOMSupportEnabled = ${String(support)}`,
    ],
  };
  if (support && heard.change === "before") {
    return {
      ...base,
      label: `${listed}: element in a shadow root, and shadow DOM support likely does not apply`,
      status: "unknown",
      candidate: true,
      reason: `Shadow DOM support is on, but on Client ${heard.release} the player in the top page starts listening for this setting after it was sent (fixed in ${heard.from}), so it likely sees no change inside shadow roots and re-checks a step only on its 1-2 s poll.`,
      fix: `Move the application to Client ${heard.from} or later.`,
    };
  }
  return support
    ? {
        ...base,
        label: `${listed}: element in a shadow root, and changes there are watched`,
        status: "pass",
      }
    : {
        ...base,
        label: `${listed}: element in a shadow root, but shadow DOM support is off`,
        status: "unknown",
        candidate: true,
        reason: `With shadow DOM support off the 4.x player sees no change inside shadow roots and re-checks a step only on its 1-2 s poll, so an element there that renders late or is replaced can be missed, or keep a stale advance listener, until the page is refreshed.`,
        fix: "If the flow works only after a refresh, turn on Enable shadow DOM support in the application's general settings in 4.x Admin, publish and reload.",
      };
}
