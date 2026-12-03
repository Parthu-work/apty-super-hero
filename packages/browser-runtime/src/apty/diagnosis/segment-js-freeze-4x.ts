/**
 * D-01 / SCR-13, the 4.x segment-js freeze (Extension mode): the resolver
 * hides the whole UI until UPDATE_ACTIVE_SEGMENTS, and with no active
 * segment that waits for the segment-js reply (apty-assist @bbb4cbc
 * `resolver.tsx:19-21`, `resolver.effects.ts:60-71,160-171`,
 * `segments.effects.ts:58-71`, `advanced-js.effects.ts:20-26`). No reply
 * means nothing renders.
 *
 * "Matched application, not injected, no widget element" fits other causes
 * too: the Client is not on the page (C-8), a 4.x isolation build, a failed
 * SSO login (none inject `window.var.js`, AUDIT-CORRECTIONS A12), or a
 * player still starting. So the freeze is a confirmed cause only when
 * `segment-js.js` is published non-empty for the environment AND either the
 * page CSP blocks `unsafe-eval` and inline scripts (SCR-12) or the script's
 * result cannot reach the player (SCR-14). Otherwise it is "?" listing the
 * possible reasons. Nothing here runs the customer's script.
 */
import type { Finding } from "./check-group.js";

export interface SegmentJsFreezeInput {
  /** The page's URL matches one of the tenant's applications (W4X-02). */
  matchesApp: boolean;
  injected: boolean;
  /** `<letznav-app-player>`: absent, rendered, or an isolation build's container. */
  playerRoot: "none" | "rendered" | "isolated";
  /** The Client's `window.var.js` loaded (it runs segment-js in the page). */
  windowVarJs: boolean;
  /** The Client answered or was detected; false when it is known to be absent. */
  clientFound?: boolean;
  /** The tenant's content is behind SSO (A4, `ssoGated`). */
  ssoGated: boolean;
  segmentJs:
    | { status: "ok"; source: string }
    | { status: "empty" | "missing" | "unread" };
  /** The page CSP blocks both `unsafe-eval` and inline scripts; undefined when the CSP could not be read. */
  cspBlocksEval?: boolean;
}

/**
 * SCR-14 (and SCR-03 for segment-js): a result that cannot be posted to the
 * player, evident from the source alone: an async script (the player gets a
 * Promise), or a DOM node, a function or a non-object returned.
 * @internal
 */
export function segmentJsResultProblem(source: string): string | undefined {
  if (/\basync\b|\bawait\b/.test(source)) {
    return "it is async, so the player gets a Promise and no reply";
  }
  if (/\breturn\s+(?:document\b|window\b|\w+\.querySelector)/.test(source)) {
    return "it returns a DOM object, which cannot be sent to the player";
  }
  if (/\breturn\s+(?:\([^)]*\)\s*=>|function\b|\w+\s*=>)/.test(source)) {
    return "it returns a function, which cannot be sent to the player";
  }
  if (/\breturn\s+(?:["'`]|\d|true\b|false\b)/.test(source)) {
    return "it returns a plain value, not an object of segment data";
  }
  return undefined;
}

export function segmentJsFreezeFinding(
  input: SegmentJsFreezeInput,
): Finding | undefined {
  if (!input.matchesApp || input.injected) return undefined;
  if (input.playerRoot !== "none") return undefined;
  const source =
    input.segmentJs.status === "ok" ? input.segmentJs.source.trim() : "";
  const problem = source ? segmentJsResultProblem(source) : undefined;
  const confirmed =
    source !== "" &&
    (input.cspBlocksEval === true || problem !== undefined) &&
    input.clientFound !== false &&
    !input.ssoGated;
  if (confirmed) {
    const why =
      input.cspBlocksEval === true
        ? "the page's CSP blocks unsafe-eval and inline scripts, so segment-js.js cannot run"
        : `segment-js.js ${problem}`;
    return {
      ruleId: "LD4-SCR-13",
      condition: "D-01",
      group: "Load",
      label: "The player waits for segment-js forever: nothing renders",
      status: "fail",
      reason: `The 4.x player shows nothing until segment-js.js replies, and it never will: ${why}. This blocks every flow and the widget.`,
      fix:
        input.cspBlocksEval === true
          ? "Allow the Client's script in the page CSP (unsafe-eval, or inline scripts for the fallback), or remove segment-js.js and publish."
          : "Make segment-js.js synchronous and return a plain object of segment data, publish and reload.",
      evidence: [
        "<letznav-app-player>: absent",
        `window.var.js: ${input.windowVarJs ? "loaded" : "not loaded"}`,
        "segment-js.js: published, not empty",
        ...(input.cspBlocksEval === true
          ? ["page CSP: no unsafe-eval, no inline scripts"]
          : [`segment-js.js: ${problem}`]),
      ],
      subject: "segment-js.js",
    };
  }
  const reasons = [
    ...(input.clientFound === true || input.windowVarJs
      ? []
      : ["the Apty Client is not running on this page (C-8)"]),
    ...(input.windowVarJs ? [] : ["a 4.x isolation build"]),
    ...(input.ssoGated || !input.windowVarJs
      ? ["the SSO login has not finished"]
      : []),
    "the player is still starting",
    input.segmentJs.status === "ok" && source
      ? "segment-js.js never replied (D-01 freeze)"
      : input.segmentJs.status === "unread"
        ? "segment-js.js never replied (D-01 freeze; the file was not read)"
        : "",
  ].filter(Boolean);
  return {
    ruleId: "LD4-SCR-13",
    condition: "D-01",
    group: "Load",
    label: "The page matches, but no 4.x widget is on it",
    status: "unknown",
    candidate: true,
    reason: `The page matches an application in Extension mode, but no <letznav-app-player> is on it. Possible reasons: ${reasons.join("; ")}.`,
    fix: "Reload the page and wait a few seconds; if the widget stays away, check that the Apty Client is enabled with site access on this site.",
    evidence: [
      "<letznav-app-player>: absent",
      `window.var.js: ${input.windowVarJs ? "loaded" : "not loaded"}`,
      `segment-js.js: ${input.segmentJs.status === "ok" ? (source ? "published" : "empty") : input.segmentJs.status}`,
    ],
    subject: "segment-js.js",
  };
}
