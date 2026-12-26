/**
 * SCR-09: each window path, storage key and segment variable a script, a
 * 4.x segment or a 4.x rule reads must exist in the world the player reads
 * it from. The case asks the page for each one's presence
 * (`probes/world-reads.ts`) and this module turns the answers into rows.
 * No value is read back, and no row prints a script.
 *
 * - 5.x scripts: `apty.getWindowVar` reads the page's own window
 *   (script-runner.ts:18-21@3f3adba); storage is shared with the page; a
 *   bare `window.x` read sees the page only in Injected mode (in Extension
 *   mode SCR-06 already covers it).
 * - 4.x segments: `WINDOW_VARIABLE`, `LOCAL_STORAGE` and `SESSION_STORAGE`
 *   conditions are read through the content script's `window.top`
 *   (segments.helpers.ts:92-120, localstorage.helper.ts:33-58@bbb4cbc;
 *   AUDIT-CORRECTIONS D6.8): the isolated world in Extension mode, the
 *   page's in Injected mode; storage is the page's either way. The read is
 *   inside the segment pass's try, so a read that throws stops it
 *   (segments.effects.ts:55-80@bbb4cbc).
 * - 4.x rules: a `windowPool` key goes through `window.var.js` in the page
 *   (rules-context-builder.service.ts:244-266@bbb4cbc), which only
 *   Extension mode adds (main.bootstrap.ts:203-207@bbb4cbc); the rule sees
 *   the value only when it is truthy.
 *
 * Reads are made on the top frame only.
 */
import {
  type AptyVersion,
  changedIn4x,
  parseScript,
  type ScriptEntry,
  type ScriptFacts,
  staticFacts,
  WINDOW_VARIABLES_FROM,
  WRAPPERS,
} from "@apty/agent-core";
import type { Finding, GroupInputBase } from "../diagnosis/check-group.js";
import { isRec, jsonOf, type Rec, records } from "../diagnosis/pack-kit.js";
import {
  asksClient,
  clientVersionOf4x,
  type PageFacts4x,
} from "../diagnosis/page-facts-4x.js";
import {
  type Presence,
  type WorldName,
  type WorldRead,
  type WorldReadRequest,
  type WorldReads,
  worldReadKey,
} from "../probes/world-reads.js";

type Evidence = GroupInputBase["evidence"];
type Mode = "extension" | "injected" | undefined;
type Row = Omit<Finding, "cardPageId">;

const MAX_NAME = 80;
const named = (s: string) =>
  s.length > MAX_NAME ? `${s.slice(0, MAX_NAME)}…` : s;

function factsOf(script: ScriptEntry): ScriptFacts | undefined {
  const parsed = parseScript(script.source, WRAPPERS[script.wrapper]);
  return parsed.ok ? staticFacts(parsed.body, script.version) : undefined;
}

const STORAGE_AREA: Record<string, "localStorage" | "sessionStorage"> = {
  LOCAL_STORAGE: "localStorage",
  SESSION_STORAGE: "sessionStorage",
};
const CATEGORY_PATH = /(?:WINDOW_VARIABLE|LOCAL_STORAGE|SESSION_STORAGE)\.(.*)/;

interface SegmentVariable {
  segment: string;
  category: string;
  /** The path the player walks, or undefined when its key names none (the read throws). */
  path: string | undefined;
  /** "not equals" or "is not in list": the player keeps the key with no value, and these hold then (segment-executor.helpers.ts:141-155). */
  holdsWhenMissing: boolean;
}

const HOLDS_WHEN_MISSING = new Set(["not_equals", "is_not_in_list"]);

/** The storage conditions of 4.x segments, with the path the player builds for each (segments.helpers.ts:92-120). */
function segmentVariables(evidence: Evidence): SegmentVariable[] {
  const seen = new Set<string>();
  return records(jsonOf(evidence, "segments.json")).flatMap((segment) => {
    const name = String(segment.name ?? segment.id ?? "?");
    const groups = Array.isArray(segment.conditions) ? segment.conditions : [];
    return groups
      .flat()
      .filter(isRec)
      .flatMap((condition): SegmentVariable[] => {
        const category = String(condition.category);
        if (category !== "WINDOW_VARIABLE" && !STORAGE_AREA[category]) {
          return [];
        }
        const key = typeof condition.key === "string" ? condition.key : "";
        const rest = CATEGORY_PATH.exec(key)?.[1];
        const area = STORAGE_AREA[category];
        const path = area ? `${area}.${rest}` : rest;
        const holdsWhenMissing = HOLDS_WHEN_MISSING.has(
          String(condition.relation),
        );
        const id = `${name}\n${category}\n${path}\n${holdsWhenMissing}`;
        if (seen.has(id)) return [];
        seen.add(id);
        return [{ segment: name, category, path, holdsWhenMissing }];
      });
  });
}

/** The 4.x rules' `windowPool` keys, with the rule's name. */
function ruleWindowKeys(evidence: Evidence): { rule: string; key: string }[] {
  return records(jsonOf(evidence, "rules.json")).flatMap((rule: Rec) => {
    const pool = isRec(rule.ruleContextPool)
      ? rule.ruleContextPool.windowPool
      : undefined;
    const name = String(rule.name ?? rule.id ?? "?");
    return isRec(pool)
      ? Object.keys(pool).map((key) => ({ rule: name, key }))
      : [];
  });
}

/** The 4.x scripts the player runs through `newFunction` (deserialize.helpers.ts:45-52). */
const SVAL_PAGE_KINDS: ReadonlySet<string> = new Set([
  "step",
  "rule",
  "element",
  "activity",
  "app",
]);

/** `top.x` or `parent.x` as a path on the top window, which the read runs in. */
const topPath = (path: string) => path.replace(/^(?:top|parent)\./, "");

/** What to ask the page for the case's scripts, segments and rules. */
export function worldReadRequest(
  version: AptyVersion,
  evidence: Evidence,
  entries: ScriptEntry[],
): WorldReadRequest {
  const isolated = new Map<string, WorldRead>();
  const main = new Map<string, WorldRead>();
  const add = (world: WorldName, read: WorldRead) =>
    (world === "main" ? main : isolated).set(worldReadKey(world, read), read);
  for (const script of entries) {
    const facts = factsOf(script);
    if (!facts) continue;
    for (const r of facts.storageReads)
      add("isolated", { kind: r.area, path: r.key });
    // R2-P1: a 4.x script injected without the isolation bundle reads the page through Sval's copy.
    if (version === "4.x" && !SVAL_PAGE_KINDS.has(script.kind)) continue;
    if (version === "5.x") {
      for (const path of facts.windowVarPaths)
        add("main", { kind: "path5x", path });
    }
    for (const name of facts.windowReads)
      add("main", { kind: "path5x", path: name });
    // R1-m12: bare names and top./parent. reads are page reads in Injected mode too.
    for (const name of facts.globalReads)
      add("main", { kind: "path5x", path: name });
    for (const path of facts.topReads)
      add("main", { kind: "path5x", path: topPath(path) });
  }
  if (version === "4.x") {
    for (const v of segmentVariables(evidence)) {
      if (v.path === undefined) continue;
      add("isolated", { kind: "segment4x", path: v.path });
      if (v.category === "WINDOW_VARIABLE") {
        add("main", { kind: "segment4x", path: v.path });
        add("main", { kind: "windowPath4x", path: v.path });
      }
    }
    for (const { key } of ruleWindowKeys(evidence)) {
      add("main", { kind: "windowVar4x", path: key });
    }
  }
  return { isolated: [...isolated.values()], main: [...main.values()] };
}

const UNREAD: Record<"getter" | "function", string> = {
  getter: "the value is behind a getter, which would run page code",
  function:
    "the player calls a function there, and the Agent runs no page code",
};

/**
 * One script's world reads. 4.x scripts are checked only in Extension mode,
 * where they run in the top frame's content script and share its storage;
 * their window reads there are SCR-06's.
 */
function scriptRows(
  version: AptyVersion,
  script: ScriptEntry,
  seen: WorldReads,
  mode: Mode,
): Row[] {
  // R2-P1: injected without the isolation bundle, 4.x scripts run in Sval's copy of the page's window.
  const svalPage4x =
    version === "4.x" && mode === "injected" && script.svalPage === true;
  if (version === "4.x" && mode !== "extension" && !svalPage4x) return [];
  const facts = factsOf(script);
  if (!facts) return [];
  const subject = `${script.owner} → ${script.field}`;
  const base = {
    ruleId: "SCR-09" as const,
    condition: version === "4.x" ? "SCR-09/4x" : "SCR-09/5x",
    group: "Scripts" as const,
    evidence: [`${script.file}: ${script.field}`],
  };
  const checks: {
    what: string;
    result: Presence | undefined;
    why: string;
    /** Read through Sval's copy of the page's window, made when the player loaded (R1-M3). */
    snapshot?: string;
  }[] = [
    ...facts.windowVarPaths.map((path) => ({
      what: `window.${named(path)} (apty.getWindowVar)`,
      result: seen[worldReadKey("main", { kind: "path5x", path })],
      why: "apty.getWindowVar reads the page's own window, which has no such value now, so the script gets undefined",
    })),
    ...(svalPage4x
      ? [
          ...facts.windowReads.map((name) => ({
            what: `window.${named(name)}`,
            result: seen[worldReadKey("main", { kind: "path5x", path: name })],
            why: "The page's own window has no such value now, so the script gets undefined",
            snapshot: name,
          })),
          ...facts.globalReads.map((name) => ({
            what: named(name),
            result: seen[worldReadKey("main", { kind: "path5x", path: name })],
            why: "The page's own window has no such value now, so reading the name throws",
            snapshot: name,
          })),
          ...facts.topReads.map((path) => ({
            what: named(path),
            result:
              seen[
                worldReadKey("main", { kind: "path5x", path: topPath(path) })
              ],
            why: "The top window has no such value now, so the script gets undefined",
          })),
        ]
      : []),
    ...(version === "5.x" && mode === "injected"
      ? [
          ...facts.windowReads.map((name) => ({
            what: `window.${named(name)}`,
            result: seen[worldReadKey("main", { kind: "path5x", path: name })],
            why: "In Injected mode the script reads the page's own window, which has no such value now, so it gets undefined",
            snapshot: name,
          })),
          ...facts.globalReads.map((name) => ({
            what: named(name),
            result: seen[worldReadKey("main", { kind: "path5x", path: name })],
            why: "In Injected mode the script reads the page's own window, which has no such value now, so reading the name throws",
            snapshot: name,
          })),
          // Sval's copy of the window holds top itself, the live window: no snapshot.
          ...facts.topReads.map((path) => ({
            what: named(path),
            result:
              seen[
                worldReadKey("main", { kind: "path5x", path: topPath(path) })
              ],
            why: "The top window has no such value now, so the script gets undefined",
          })),
        ]
      : []),
    ...facts.storageReads.map((r) => ({
      what: `${r.area} key "${named(r.key)}"`,
      result: seen[worldReadKey("isolated", { kind: r.area, path: r.key })],
      why: "Storage is shared with the page, which has no such key now, so getItem returns null",
    })),
  ];
  const out: Row[] = [];
  checks.forEach(({ what, result, why, snapshot }, index) => {
    const at = `${script.id}:SCR-09:${index}`;
    if (result?.state === "present" && snapshot !== undefined) {
      out.push({
        ...base,
        label: `${subject}: ${what} is set now, but the script sees page values only as they were when the player loaded`,
        status: "unknown",
        candidate: true,
        reason:
          version === "4.x"
            ? `${subject} reads ${what}. Injected without its isolation bundle, the 4.x player runs scripts in Sval, which copies the page's window once when the player loads (sval 0.4.8), so a value the page sets or changes after that is undefined or stale to the script.`
            : `${subject} reads ${what}. In Injected mode the 5.x player runs scripts in Sval, which copies the page's window once when the player loads, so a value the page sets or changes after that is undefined or stale to the script.`,
        fix:
          version === "4.x"
            ? `Read it through top (top.${named(snapshot)}): the player's copy of the window keeps top as the live page window. Or read it from the DOM, and publish again.`
            : `Read it with await apty.getWindowVar('${named(snapshot)}'), which reads the page's live value and returns a copy without functions: name the path down to the data itself, as a page method can be in the path only if it takes no arguments (a call such as ${named(snapshot)}.getValue('x') cannot go through it). Use it in a DOM_CHANGE or click script (rule scripts get no apty), or read the value from the DOM, and publish again.`,
        subject: at,
      });
      return;
    }
    if (!result || result.state === "present") return;
    if (result.state === "absent") {
      out.push({
        ...base,
        label: `${subject}: ${what} is not set on this page`,
        status: "fail",
        reason: `${subject} reads ${what}: ${why}.`,
        fix: "Check the name and when the page sets it, update the script in Studio and publish again.",
        subject: at,
      });
      return;
    }
    out.push({
      ...base,
      label: `${subject}: ${what} could not be read`,
      status: "unknown",
      reason:
        result.state === "unread"
          ? `${subject} reads ${what}, but ${UNREAD[result.why]}, so whether it is set was not checked.`
          : `${subject} reads ${what}, but the page blocks reading it here, so whether it is set was not checked.`,
      subject: at,
    });
  });
  if (facts.readsCookie) {
    out.push({
      ...base,
      label: `${subject}: reads document.cookie`,
      status: "unknown",
      reason: `${subject} reads document.cookie (shared with the page), but which cookie it needs is not named in a way the Agent reads, so it was not checked.`,
      subject: `${script.id}:SCR-09:cookie`,
    });
  }
  const checked = checks.filter((c) => c.result !== undefined).length;
  if (out.length === 0 && checked > 0) {
    out.push({
      ...base,
      label: `${subject}: the page values it reads are set on this page`,
      status: "pass",
      subject: `${script.id}:SCR-09`,
    });
  }
  return out;
}

const MISSING_IN_ISOLATED =
  "In Extension mode the player reads it from its content script's window.top, where the page's own variables are probably undefined (inferred from code)";

/** SCR-09/4x: the segments' variables, each in the world the player reads it from. */
function segmentRows(
  evidence: Evidence,
  seen: WorldReads,
  mode: Mode,
  release: string | undefined,
): Row[] {
  const change = changedIn4x(release, WINDOW_VARIABLES_FROM);
  return segmentVariables(evidence).map((v, index): Row => {
    const kind =
      v.category === "WINDOW_VARIABLE" ? "window variable" : "storage value";
    const what = `${kind} ${named(v.path ?? "(none)")}`;
    const base = {
      ruleId: "SCR-09" as const,
      condition: "SCR-09/4x",
      group: "Scripts" as const,
      evidence: [`segments.json: segment "${v.segment}"`],
      subject: `segment-variable:${index}`,
    };
    const stops =
      "the segment check stops there, so no segment is detected on this page";
    if (v.path === undefined) {
      return {
        ...base,
        label: `Segment "${v.segment}" names no ${kind} path`,
        status: "fail",
        reason: `Segment "${v.segment}" has a ${v.category} condition whose key names no path after ${v.category}, so the player's read throws and ${stops}.`,
        fix: `Pick the ${kind} again in the segment's condition in 4.x Studio and publish.`,
      };
    }
    const extensionWindow =
      v.category === "WINDOW_VARIABLE" && mode === "extension";
    if (extensionWindow && change !== "before") {
      const now =
        seen[worldReadKey("main", { kind: "windowPath4x", path: v.path })];
      const reads =
        change === "after"
          ? `Client ${release} reads a segment's window variable from the page through window.var.js`
          : `From Client ${WINDOW_VARIABLES_FROM} a segment's window variable is read from the page; before that, from the content script, where the page's own variables are probably undefined. The version here${release ? `, ${release}, was not checked for this` : " is not known"}`;
      // The content script shares only the DOM with the page, so what it sees
      // there (document.title, a getter the page read leaves) the page has too.
      const shared =
        now?.state !== "absent" &&
        seen[worldReadKey("isolated", { kind: "segment4x", path: v.path })]
          ?.state === "present";
      if (now?.state === "present" || (now && shared)) {
        return change === "after" || shared
          ? {
              ...base,
              label: `Segment "${v.segment}" reads ${what}, which is set where the player reads it`,
              status: "pass",
            }
          : {
              ...base,
              condition: "D-03",
              ...asksClient(change, release, mode),
              label: `Segment "${v.segment}" reads ${what}: whether this Client sees it is not known`,
              status: "unknown",
              candidate: true,
              reason: `The page has ${what} now. ${reads}.`,
              fix: `Update the Client to ${WINDOW_VARIABLES_FROM} or later, or use a segment script (application_customData) or a storage value, and publish.`,
            };
      }
      if (now?.state === "absent" && !v.holdsWhenMissing) {
        return {
          ...base,
          label: `Segment "${v.segment}" reads ${what}, which is not set where the player reads it`,
          status: "fail",
          reason: `The page has no ${what} at the time of this check, so the condition does not match now in any Client version.`,
          fix: "Check the name and when the page sets it, fix the condition in 4.x Studio and publish.",
        };
      }
      if (now && now.state !== "absent") {
        return {
          ...base,
          label: `Segment "${v.segment}" reads ${what}: not read`,
          status: "unknown",
          reason: `${reads}, but the Agent could not read it here without running page code.`,
        };
      }
    }
    const world: WorldName | undefined = STORAGE_AREA[v.category]
      ? "isolated"
      : mode === "extension"
        ? "isolated"
        : mode === "injected"
          ? "main"
          : undefined;
    if (!world) {
      return {
        ...base,
        label: `Segment "${v.segment}" reads ${what}: the player's mode was not read`,
        status: "unknown",
        reason:
          "The player reads a window variable from its own window, which depends on its mode; the mode was not read, so the variable was not checked.",
      };
    }
    const result =
      seen[worldReadKey(world, { kind: "segment4x", path: v.path })];
    if (!result) {
      return {
        ...base,
        label: `Segment "${v.segment}" reads ${what}: not read`,
        status: "unknown",
        reason: "The page was not read for this value.",
      };
    }
    if (result.state === "present") {
      return {
        ...base,
        label: `Segment "${v.segment}" reads ${what}, which is set where the player reads it`,
        status: "pass",
      };
    }
    if (result.state === "unread") {
      return {
        ...base,
        label: `Segment "${v.segment}" reads ${what}: not read`,
        status: "unknown",
        reason:
          `${UNREAD[result.why]}, so whether it is set was not checked.`.replace(
            /^./,
            (c) => c.toUpperCase(),
          ),
      };
    }
    if (result.state === "throws") {
      return {
        ...base,
        label: `Segment "${v.segment}" reads ${what}, and the player's read throws here`,
        status: "fail",
        reason: `The player parses each step of ${what} that holds text as JSON; here one does not parse (or cannot be reached), so the read throws and ${stops}.`,
        fix: "Point the condition at a value the page stores as JSON all the way down, or at the plain value, and publish.",
      };
    }
    const isolatedWindow =
      world === "isolated" && v.category === "WINDOW_VARIABLE";
    if (v.holdsWhenMissing) {
      return {
        ...base,
        label: `Segment "${v.segment}" reads ${what}, which is not set now, and its condition holds then`,
        status: "info",
        reason: `The player keeps ${what} with no value, and a "not equals" or "is not in list" condition holds for no value, so this condition matches here now.`,
      };
    }
    return {
      ...base,
      // D-03: the player's own content-script read is inferred, so a candidate.
      ...(isolatedWindow ? { condition: "D-03" } : {}),
      label: `Segment "${v.segment}" reads ${what}, which is not set where the player reads it`,
      status: "fail",
      reason: isolatedWindow
        ? `${MISSING_IN_ISOLATED}, so the condition never sees ${what}.`
        : `The page has no ${what} at the time of this check, so the condition does not match now; the player reads it again on every page change.`,
      fix: isolatedWindow
        ? "Use a segment script (application_customData) or a storage value instead of a window variable in Extension mode, and publish."
        : "Check the name and when the page sets it, fix the condition in 4.x Studio and publish.",
    };
  });
}

/** SCR-09/4x: the rules' window variables, read through window.var.js. */
function ruleRows(
  evidence: Evidence,
  seen: WorldReads,
  mode: Mode,
  windowVarJs: boolean | undefined,
): Row[] {
  return ruleWindowKeys(evidence).map(({ rule, key }, index): Row => {
    const what = `window variable ${named(key)}`;
    const base = {
      ruleId: "SCR-09" as const,
      condition: "SCR-09/4x",
      group: "Scripts" as const,
      evidence: [`rules.json: rule "${rule}"`],
      subject: `rule-window:${index}`,
    };
    const open = (reason: string): Row => ({
      ...base,
      label: `Rule "${rule}" reads ${what}: not checked`,
      status: "unknown",
      reason,
    });
    if (mode === "injected") {
      return open(
        "In Injected mode the player does not add window.var.js, which answers a rule's window variable read, so whether anything answers it is not verified.",
      );
    }
    if (mode !== "extension") {
      return open(
        "The player's mode was not read, so the read was not checked.",
      );
    }
    if (windowVarJs === false) {
      return open(
        "window.var.js, which answers a rule's window variable read, is not on this page, so the read gets no answer.",
      );
    }
    const result =
      seen[worldReadKey("main", { kind: "windowVar4x", path: key })];
    if (!result) return open("The page was not read for this value.");
    if (result.state === "present") {
      return {
        ...base,
        label: `Rule "${rule}" reads ${what}, which is set on this page`,
        status: "pass",
      };
    }
    if (result.state === "unread") {
      return open(
        `${UNREAD[result.why]}, so whether it is set was not checked.`.replace(
          /^./,
          (c) => c.toUpperCase(),
        ),
      );
    }
    return {
      ...base,
      label: `Rule "${rule}" reads ${what}, which is not set on this page`,
      status: "fail",
      reason: `window.var.js reads ${what} from the page's own window, and the rule sees it only when it holds a value other than 0, false or empty text; here it does not, so the rule reads it as absent.`,
      fix: "Check the name and when the page sets it, fix the rule in 4.x Studio and publish.",
    };
  });
}

/** The SCR-09 rows; none when the page was not read. */
export function worldReadRows(
  version: AptyVersion,
  input: GroupInputBase & { page?: unknown },
  entries: ScriptEntry[],
  withSegmentsAndRules: boolean,
): Row[] {
  const page = input.page as
    | Pick<PageFacts4x, "mode" | "worldReads" | "windowVarJs" | "snippet">
    | undefined;
  const seen = page?.worldReads;
  if (!seen) return [];
  return [
    ...entries.flatMap((script) =>
      scriptRows(version, script, seen, page?.mode),
    ),
    ...(version === "4.x" && withSegmentsAndRules
      ? [
          ...segmentRows(
            input.evidence,
            seen,
            page?.mode,
            clientVersionOf4x(input.evidence, page ?? {}),
          ),
          ...ruleRows(input.evidence, seen, page?.mode, page?.windowVarJs),
        ]
      : []),
  ];
}
