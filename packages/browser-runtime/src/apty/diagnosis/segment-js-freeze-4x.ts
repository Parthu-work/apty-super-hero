/**
 * D-01 / SCR-13, the 4.x segment-js freeze (Extension mode): the resolver
 * hides the whole UI until UPDATE_ACTIVE_SEGMENTS, and with no active
 * segment that waits for the segment-js reply (apty-assist @bbb4cbc
 * `resolver.tsx:19-21`, `resolver.effects.ts:60-71,160-171`,
 * `segments.effects.ts:58-71`, `advanced-js.effects.ts:20-26`). No reply
 * means nothing renders.
 *
 * `window.var.js` answers almost every script (`player3.0/window.var.js:22-53,89-92@bbb4cbc`):
 * a non-object result becomes `{}`; a script that throws (a CSP block, a
 * top-level `await`) or a result `postMessage` refuses (a Promise) falls
 * back to the inline copy `CREATE_SEGMENT_SCRIPT` added
 * (`react.element.helper.ts:26-37`), and where that is missing too the
 * reply is `{}`. So those scripts do not freeze the player; the segments
 * see an empty object and their keys and Custom user IDs (D-38) read
 * nothing. No reply comes only when `window.var.js` is not on the page, or
 * when a result that cannot be cloned (a DOM object) fails both posts with
 * the inline copy present (inferred, SCR-14/4x).
 *
 * "Matched application, not injected, no widget element" fits other causes
 * too: the Client is not on the page (C-8), a 4.x isolation build, a failed
 * SSO login (none inject `window.var.js`, AUDIT-CORRECTIONS A12), or a
 * player still starting. So the row is always "?" listing the possible
 * reasons. Nothing here runs the customer's script.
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

/** What `window.var.js` sends back for a script, read from its source alone. @internal */
export interface SegmentJsReply {
  /** `empty`: the segments see `{}`; `fallback`: the inline copy runs instead; `none`: no reply (inferred). */
  kind: "empty" | "fallback" | "none";
  why: string;
}

/**
 * SCR-14 and SCR-03 for segment-js, as `window.var.js` handles each result
 * (`player3.0/window.var.js:22-53,89-92@bbb4cbc`).
 * @internal
 */
export function segmentJsReply(source: string): SegmentJsReply | undefined {
  if (/\breturn\s+(?:document\b|window\b|\w+\.querySelector)/.test(source)) {
    return {
      kind: "none",
      why: "returns a page object, which cannot be sent to the player; with the inline copy on the page both posts fail and no reply comes (inferred)",
    };
  }
  if (/\basync\b|\bawait\b/.test(source)) {
    return {
      kind: "fallback",
      why: "is async, so the player runs the inline copy of the script instead; where the page blocks inline scripts the segments see an empty object",
    };
  }
  if (/\breturn\s+(?:\([^)]*\)\s*=>|function\b|\w+\s*=>)/.test(source)) {
    return {
      kind: "empty",
      why: "returns a function, which the player replaces with an empty object",
    };
  }
  if (/\breturn\s+(?:["'`]|\d|true\b|false\b)/.test(source)) {
    return {
      kind: "empty",
      why: "returns a plain value, which the player replaces with an empty object",
    };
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
  const reply = source ? segmentJsReply(source) : undefined;
  const blocked = source !== "" && input.cspBlocksEval === true;
  const freeze = !input.windowVarJs
    ? "window.var.js is not on the page, so nothing answers segment-js and, with no segment active, the player waits for good (D-01)"
    : reply?.kind === "none" && !blocked
      ? `segment-js.js ${reply.why} (D-01)`
      : input.segmentJs.status === "unread"
        ? "segment-js.js returns something that cannot be sent to the player (D-01; the file was not read)"
        : "";
  const empty = !input.windowVarJs
    ? ""
    : blocked
      ? "the page's CSP blocks unsafe-eval and inline scripts, so segment-js.js cannot run and the player gets an empty object"
      : reply && reply.kind !== "none"
        ? `segment-js.js ${reply.why}`
        : "";
  const reasons = [
    ...(input.clientFound === true || input.windowVarJs
      ? []
      : ["the Apty Client is not running on this page (C-8)"]),
    ...(input.windowVarJs ? [] : ["a 4.x isolation build"]),
    ...(input.ssoGated || !input.windowVarJs
      ? ["the SSO login has not finished"]
      : []),
    "the player is still starting",
    freeze,
  ].filter(Boolean);
  const notFreeze = empty
    ? ` segment-js.js does not hold the widget back: ${empty}, so the segments' keys and Custom user IDs (D-38) read nothing.`
    : "";
  return {
    ruleId: "LD4-SCR-13",
    condition: "D-01",
    group: "Load",
    label: "The page matches, but no 4.x widget is on it",
    status: "unknown",
    candidate: true,
    reason: `The page matches an application in Extension mode, but no <letznav-app-player> is on it. Possible reasons: ${reasons.join("; ")}.${notFreeze}`,
    fix: "Reload the page and wait a few seconds; if the widget stays away, check that the Apty Client is enabled with site access on this site.",
    evidence: [
      "<letznav-app-player>: absent",
      `window.var.js: ${input.windowVarJs ? "loaded" : "not loaded"}`,
      `segment-js.js: ${input.segmentJs.status === "ok" ? (source ? "published, not empty" : "empty") : input.segmentJs.status}`,
      ...(blocked ? ["page CSP: no unsafe-eval, no inline scripts"] : []),
      ...(reply && !blocked ? [`segment-js.js: ${reply.why}`] : []),
    ],
    subject: "segment-js.js",
  };
}
