/**
 * The static checks on one customer script (SE flow WP16, item 2): SCR-01
 * empty or an error page, SCR-02 does not parse with the player's wrapper,
 * SCR-03 async where the player reads the result at once, SCR-04 returns
 * nothing where a result is needed, SCR-05 uses `apty` where there is none,
 * SCR-06 reads page globals from the isolated world, SCR-07 sets a page
 * global from it, SCR-14 returns what cannot be sent to the player (4.x
 * segment-js) or merged (5.x DOM_CHANGE), SCR-15 a 5.x `domConfig` function
 * that does not parse, SCR-20 a 4.x `letzNavApi` call that throws or goes
 * nowhere, SCR-23 a 5.x script the player stops waiting for, SCR-24 an
 * element script whose result is never one element, SCR-25 a 4.x API name
 * in a 5.x script. No row prints the script.
 */
import { LOCAL_ONLY_KEYS } from "../local-only.js";
import { hasRedactionPlaceholder } from "../redaction-placeholder.js";
import { type Change5x, RULE_FAILS_ALONE_FROM } from "../releases.js";
import { SVAL_FROM, WINDOW_VARIABLES_FROM } from "../releases-4x.js";
import type { ScriptEntry } from "./inventory.js";
import { parseScript, WRAPPERS } from "./parse.js";
import {
  type ApiCall,
  type NotElementReturn,
  type ScriptFacts,
  staticFacts,
} from "./static-refs.js";

export type ScriptRuleId =
  | "SCR-01"
  | "SCR-02"
  | "SCR-03"
  | "SCR-04"
  | "SCR-05"
  | "SCR-06"
  | "SCR-07"
  | "SCR-14"
  | "SCR-15"
  | "SCR-20"
  | "SCR-23"
  | "SCR-24"
  | "SCR-25";

export interface ScriptVerdict {
  ruleId: ScriptRuleId | "SCR-OK";
  /** `unknown`: the text was not the customer's whole script, so it was not judged. */
  status: "pass" | "fail" | "unknown";
  /** "Rule "Is manager" → custom script". */
  subject: string;
  summary: string;
  fix?: string;
  evidence: string[];
  /** The ✗ rests on an inference (SCR-03/5x, SCR-14/4x): a candidate, never an issue. */
  inferred?: true;
}

const ERROR_PAGE =
  /^\s*(?:\{\s*"(?:message|status)"\s*:|<\?xml|<Error>|<!doctype html|<html)/i;

const SCRIPT_TIMEOUT_5X_MS = 5000;
// Bounded within one statement, so a long customer script cannot make it backtrack.
const DELAY = /\bsetTimeout\s*\([^;]{0,200}?,\s*(\d[\d_]{0,9})\s*\)/g;

/** The longest literal setTimeout delay in a script that awaits, in ms; 0 when there is none. */
function longestDelayMs(source: string): number {
  if (!/\bawait\b|\.then\s*\(/.test(source)) return 0;
  let longest = 0;
  for (const match of source.matchAll(DELAY)) {
    const ms = Number((match[1] ?? "0").replace(/_/g, ""));
    if (ms > longest) longest = ms;
  }
  return longest;
}

/**
 * SCR-24: what the players do with an element script's result. 4.x reads its
 * box in a try that logs the error and returns null, so anything but an
 * element reads as no element (apty-assist `player3.0/src/shared/helpers/element-identification.helpers.ts:29-41`,
 * `element-helpers.ts:82-108@149cfc0`); 5.x hands it on unchecked and reads
 * `element.tagName` (apty-dap `libs/client/element-identification/src/element-identification.ts:81-94`,
 * `tool-items-content-script/src/common/element-identification/element-identification.service.ts:78-107@719b998a`).
 */
const NOT_ELEMENT: Record<NotElementReturn, string> = {
  list: "a list of elements (querySelectorAll or getElementsBy…)",
  jquery: "a jQuery object",
  primitive: "a plain value",
  array: "an array",
};

const RESULT_MISSING: Record<NonNullable<ScriptEntry["result"]>, string> = {
  boolean: "the rule is false",
  element: "no element is found",
  object: "there is no segment data",
};

/** 4.x `letzNavApi` calls whose literal argument throws or goes nowhere (letznav-api.helpers.ts:6-27, 45-50; play-flow.effects.ts:605-613@bbb4cbc). */
function apiCallProblems(
  calls: readonly ApiCall[],
  entry: ScriptEntry,
): { summary: string; fix: string }[] {
  if (entry.version !== "4.x") return [];
  const out: { summary: string; fix: string }[] = [];
  for (const call of calls) {
    if (entry.kind === "app" && call.name !== "sendUserAction") {
      out.push({
        summary: `letzNavApi.flow.${call.name} throws: the application script's letzNavApi has sendUserAction alone, so the script stops there.`,
        fix: "Move the call to the script of the workflow step it belongs to, and publish.",
      });
      continue;
    }
    if (call.name === "pauseFlow" || call.name === "fail") continue;
    if (call.arg.kind === "computed") continue;
    const value = call.arg.kind === "literal" ? call.arg.value : undefined;
    if (call.name === "sendUserAction") {
      if (typeof value === "string" && /[a-zA-Z0-9]{6}/.test(value)) continue;
      out.push({
        summary:
          "letzNavApi.sendUserAction throws: its code must be a string with 6 letters or digits in a row, so the script stops there.",
        fix: "Pass the action's code as a string of at least 6 letters or digits.",
      });
      continue;
    }
    if (typeof value !== "number" || !Number.isInteger(value)) {
      out.push({
        summary:
          "letzNavApi.flow.goto throws: its step number must be an integer, so the script stops there.",
        fix: "Pass the step's number, counted from 1.",
      });
      continue;
    }
    const steps = entry.flowSteps;
    if (value < 1 || (steps !== undefined && value > steps)) {
      out.push({
        summary: `letzNavApi.flow.goto goes nowhere: it counts the flow's steps from 1, skipping decision points${steps !== undefined ? `, and this flow has ${steps} ${steps === 1 ? "such step" : "such steps"}` : ""}, so the step number is out of range.`,
        fix: "Count the steps from 1, leaving out decision points.",
      });
    }
  }
  return out;
}

const SEGMENT_KEYS_EMPTY =
  "the segments' keys and Custom user IDs read nothing";

/**
 * 4.x Extension mode: a segment script that throws or whose result
 * `postMessage` refuses runs again as the inline copy, and where that is
 * missing the reply is `{}` (apty-assist `player3.0/window.var.js:33-53@bbb4cbc`).
 */
const SEGMENT_FALLBACK = (what: string): string =>
  `${what}, so the player runs the inline copy of it instead; where the page blocks inline scripts, the segments see an empty object and ${SEGMENT_KEYS_EMPTY}.`;

/** The 4.x scripting API's names. The player hands scripts only `letzNavApi`; the others are what migrated scripts also try. */
const API_NAMES_4X = ["letzNavApi", "LetsNav", "LetzNav"];

/** SCR-25: the 4.x API names a script reads, bare or through `window`, and whether each bare one is tested with typeof first. */
export function apiReads4x(
  facts: ScriptFacts,
  names: readonly string[] = API_NAMES_4X,
): {
  names: string[];
  throws: boolean;
} {
  const bare = names.filter((n) => facts.globalReads.includes(n));
  const viaWindow = API_NAMES_4X.filter((n) => facts.windowReads.includes(n));
  return {
    names: [...new Set([...bare, ...viaWindow])],
    throws: bare.some((n) => !facts.guardedReads.includes(n)),
  };
}

/** SCR-25's fix, shared with the 5.x validators, which are read with their item. */
export const NO_API_5X_FIX =
  "Remove the 4.x API call: 5.x has no script API that starts or moves a workflow. Start content with a launcher, an auto-trigger or a link set up in Studio, and publish.";

/**
 * SCR-23: how long the 5.x player waits for a script. A rule's script is
 * asked for across the page with a 500 ms limit, 15 times, one second apart,
 * and each try runs it again
 * (player-rule-evaluation.bindings.ts:38,98-102, chrome-window-transport.ts:60-102@3f3adba);
 * every other script gets ScriptRunner's 5 s and is then read as null
 * (script-runner.ts:31-58@3f3adba).
 */
const RULE_TRY_MS = 500;

const RULE_UNANSWERED: Record<Change5x, string> = {
  after: "the rule is then not met",
  before:
    "the check of every rule then stops, so no rule on the page gets a new result",
  unknown: `the rule is then not met from ${RULE_FAILS_ALONE_FROM} on, and before it no rule on the page gets a new result`,
};

function waitVerdicts(
  entry: ScriptEntry,
  facts: ScriptFacts,
  fail: (
    ruleId: ScriptRuleId,
    summary: string,
    fix: string,
    evidence: string[],
  ) => ScriptVerdict,
): ScriptVerdict[] {
  if (entry.wrapper !== "async-5x") return [];
  const rule = entry.kind === "rule";
  const limitMs = rule ? RULE_TRY_MS : SCRIPT_TIMEOUT_5X_MS;
  const limit = rule ? "500 ms" : "5 s";
  const gaveUp = rule
    ? `the player asks for a rule script's answer 15 times, gives each try 500 ms and starts the script again each time, so no answer ever comes: ${RULE_UNANSWERED[entry.ruleFailsAlone ?? "unknown"]}`
    : "the player stops waiting after 5 s and reads its result as null";
  const waits = longestDelayMs(entry.source);
  const inferred = (summary: string, fix: string, evidence: string) => ({
    ...fail("SCR-23", summary, fix, [evidence]),
    inferred: true as const,
  });
  const polls =
    facts.awaitsInLoop &&
    (facts.awaitsInOpenWhile || /\bsetTimeout\s*\(/.test(entry.source));
  if (!polls && facts.boundedLoopWaitMs >= limitMs) {
    const seconds = Math.round(facts.boundedLoopWaitMs / 100) / 10;
    return [
      fail(
        "SCR-23",
        `the script's loop waits about ${seconds} s in all (its passes times its setTimeout delay), but ${gaveUp}.`,
        `Finish within ${limit}: fewer passes or a shorter wait, and publish.`,
        [`loop passes × delay ≈ ${facts.boundedLoopWaitMs} ms`],
      ),
    ];
  }
  if (waits >= limitMs) {
    // Whether that delay is awaited before the result is read from the text, not run.
    return [
      inferred(
        `the script waits ${waits / 1000} s (setTimeout ${waits} ms), but ${gaveUp}.`,
        `Finish within ${limit}: read the value without waiting, or wait less, and publish.`,
        `setTimeout: ${waits} ms`,
      ),
    ];
  }
  if (polls) {
    // How many rounds the loop runs depends on the page, so this is read from the text, not run.
    return [
      inferred(
        `the script waits in a loop for as long as the page takes, but ${gaveUp}.`,
        `Bound the loop so it ends within ${limit}, or read the value once without waiting, and publish.`,
        facts.awaitsInOpenWhile
          ? "await inside a while loop with no fixed bound"
          : "await inside a loop, with setTimeout",
      ),
    ];
  }
  return facts.boundedLoopWaitUnknown
    ? [
        inferred(
          `the script waits in a loop, and how long each pass waits is not given as a number; ${gaveUp}.`,
          `Make sure the loop ends within ${limit}, or read the value once without waiting, and publish.`,
          "await inside a bounded loop, with a delay the Agent cannot read",
        ),
      ]
    : [];
}

/** The content host's answer for a file it does not hold, exactly as the 4.x Client compares it (send-request.ts:68-76@bbb4cbc). */
function isNotFoundAnswer(source: string): boolean {
  try {
    const body = JSON.parse(source);
    return body?.message === "No data found" && body?.status === 404;
  } catch {
    return false;
  }
}

/**
 * SCR-01 for a 4.x script file that holds the not-found answer. In Extension
 * mode the Client reads it as no script (background-scripts/send-request.ts:68-85@bbb4cbc);
 * the injected player has no such test (api/requests/send-request.ts:84-90).
 * An application without an application script has no custom-js.js, so there
 * it is no fault.
 */
function notFoundVerdict(
  entry: ScriptEntry,
  subject: string,
  fail: (ruleId: ScriptRuleId, summary: string, fix: string) => ScriptVerdict,
): ScriptVerdict {
  if (entry.kind === "app") {
    return {
      ruleId: "SCR-01",
      status: "pass",
      subject,
      summary: `${subject}: no application script is published${entry.notFoundBlanked ? ", and the player runs none" : "; the injected player still tries the not-found answer as code and logs one script error, which changes nothing"}.`,
      evidence: [`${entry.file}: ${entry.field}`],
    };
  }
  return fail(
    "SCR-01",
    entry.notFoundBlanked
      ? "the file holds the content host's not-found answer, which the player reads as no script, so there is no segment data."
      : "the file holds the content host's not-found answer; the injected player tries it as code, so there is no segment data.",
    "If the application should have this script, save it in Studio and publish again.",
  );
}

/** The checks for one script, worst first; one ✓ row when nothing is wrong. */
export function scriptVerdicts(entry: ScriptEntry): ScriptVerdict[] {
  const subject = `${entry.owner} → ${entry.field}`;
  const fail = (
    ruleId: ScriptRuleId,
    summary: string,
    fix: string,
    evidence: string[] = [],
  ): ScriptVerdict => ({
    ruleId,
    status: "fail",
    subject,
    summary: `${subject}: ${summary}`,
    fix,
    evidence: [`${entry.file}: ${entry.field}`, ...evidence],
  });

  if (entry.notText) {
    return [
      fail(
        "SCR-01",
        "the published script is not text, so the player drops it with a warning in the console and never runs it.",
        "Enter the script in Studio and publish again.",
      ),
    ];
  }
  if (
    entry.notFoundBlanked !== undefined &&
    (isNotFoundAnswer(entry.source) ||
      (entry.kind === "app" && entry.source.trim() === ""))
  ) {
    return [notFoundVerdict(entry, subject, fail)];
  }
  if (entry.source.trim() === "" || ERROR_PAGE.test(entry.source)) {
    return [
      fail(
        "SCR-01",
        entry.source.trim() === ""
          ? "the script is empty."
          : "it holds an error page instead of a script; the player runs that text as code, so it fails.",
        "Enter the script in Studio, or republish the file, and publish again.",
      ),
    ];
  }

  const wrapper = WRAPPERS[entry.wrapper];
  const parsed = parseScript(entry.source, wrapper);
  if (!parsed.ok) {
    if (hasRedactionPlaceholder(entry.source)) {
      return [
        {
          ruleId: entry.kind === "domConfig" ? "SCR-15" : "SCR-02",
          status: "unknown",
          subject,
          summary: `${subject}: redaction replaced part of it before it was read, so whether it parses as the player runs it is not known.`,
          // The secret pass blanks a token field in every mode, Off included.
          fix: LOCAL_ONLY_KEYS.has(entry.field)
            ? "Read the function in Studio: the extension blanks this field in every redaction mode."
            : "Check again with redaction set to Off in Settings, or read the script in Studio.",
          evidence: [`${entry.file}: ${entry.field} (redacted)`],
        },
      ];
    }
    // A top-level `await` in a script the player runs as a sync function.
    if (!wrapper.async && /\bawait\b/.test(entry.source)) {
      const asAsync = parseScript(entry.source, {
        ...WRAPPERS["async-5x"],
        ecmaVersion: wrapper.ecmaVersion,
      });
      if (asAsync.ok) {
        return [
          fail(
            "SCR-03",
            entry.kind === "segment" && entry.sentToPlayer
              ? SEGMENT_FALLBACK(
                  "the script uses await, so it does not run as a plain function",
                )
              : "the script uses await, but the player runs it as a plain function, so it does not run at all.",
            "Remove await and return the result directly.",
            [`line ${parsed.line}, column ${parsed.column}`],
          ),
        ];
      }
    }
    if (entry.kind === "domConfig") {
      return [
        fail(
          "SCR-15",
          `does not parse as the player revives it (line ${parsed.line}, column ${parsed.column}: ${parsed.message}). The player revives it outside any try on every element lookup, so no step finds its element.`,
          "Fix the function in the application's DOM settings in Studio and publish again.",
          [`line ${parsed.line}, column ${parsed.column}`],
        ),
      ];
    }
    return [
      fail(
        "SCR-02",
        `does not parse as the player runs it (line ${parsed.line}, column ${parsed.column}: ${parsed.message}), so it never runs.`,
        entry.version === "4.x" && wrapper.ecmaVersion === 9
          ? "Fix the syntax in Studio. The 4.x player reads ES2018: no ?. or ?? operators."
          : "Fix the syntax in Studio and publish again.",
        [`line ${parsed.line}, column ${parsed.column}`],
      ),
    ];
  }

  const facts = staticFacts(parsed.body, entry.version);
  const out: ScriptVerdict[] = [];
  if (entry.engineUnknown) {
    const inSval = parseScript(entry.source, WRAPPERS["sval-4x"]);
    if (!inSval.ok) {
      out.push({
        ruleId: "SCR-02",
        status: "unknown",
        subject,
        summary: `${subject}: it parses in the page, but from Client ${SVAL_FROM} the injected 4.x player reads ES2018 and it would never run (line ${inSval.line}, column ${inSval.column}: ${inSval.message}). The Client version is not known, or was not checked for this.`,
        fix: "Write the script without ?. and ??, which every 4.x Client reads.",
        evidence: [`line ${inSval.line}, column ${inSval.column}`],
      });
    }
  }
  if (entry.sync && (facts.awaits || facts.returnKinds.includes("promise"))) {
    const promise = fail(
      "SCR-03",
      entry.kind === "segment"
        ? entry.sentToPlayer
          ? SEGMENT_FALLBACK(
              "the script returns a Promise, which the player cannot send",
            )
          : "the script returns a Promise, so the player gets no segment data."
        : entry.result === "boolean"
          ? "the script returns a Promise, which the player reads as always true."
          : entry.result === "element"
            ? "the script returns a Promise, not an element, so the element is never found."
            : "the script is async, but the player does not wait for it.",
      "Return the result directly, without async, await or .then.",
    );
    // 5.x: what a returned Promise does is read from code, not verified (SCR-03/5x).
    out.push(
      entry.version === "5.x" ? { ...promise, inferred: true } : promise,
    );
  }
  if (entry.result && !facts.returnsValue) {
    out.push(
      fail(
        "SCR-04",
        `the script returns nothing, so ${RESULT_MISSING[entry.result]}.`,
        "Add a return statement with the result.",
      ),
    );
  }
  // A null result is skipped without a word, any other non-record with a
  // warning (player-rule-evaluation.bindings.ts:158-169@3f3adba).
  if (
    entry.mergedAsRecord &&
    facts.returnKinds.every((kind) => kind === "null")
  ) {
    out.push({
      ...fail(
        "SCR-04",
        `the script returns ${facts.returnsValue ? "null" : "nothing"}, so the player merges no key into window.aptyAugmentation, and logs nothing about it.`,
        "If a rule or the user ID reads a value from this script, return it as an object of augmentation keys, such as { tier: 'gold' }.",
      ),
      // A script that only changes the page needs no result.
      inferred: true,
    });
  }
  const notElement =
    entry.result === "element" ? facts.notElementReturns[0] : undefined;
  if (notElement) {
    // Only every path returning a non-element is certain; a script that also
    // returns what may be an element finds it on that path (R1-M2).
    const mixed = facts.mayReturnElement;
    const verdict = fail(
      "SCR-24",
      entry.version === "4.x"
        ? `${mixed ? "on one path " : ""}the script returns ${NOT_ELEMENT[notElement]}, not one element; the player cannot read its box, logs the error and finds no element${mixed ? " on that path" : ""}.`
        : `${mixed ? "on one path " : ""}the script returns ${NOT_ELEMENT[notElement]}, not one element; the player uses the result as the element without checking it, so the step's element is not found${mixed ? " on that path" : ""}.`,
      notElement === "primitive"
        ? "Return the element itself, not its selector or a value: for example return document.querySelector('…')."
        : "Return one element: take the first with [0] (or .get(0) for jQuery), or use document.querySelector.",
      [
        `returns: ${facts.notElementReturns.map((k) => NOT_ELEMENT[k]).join(", ")}`,
        ...(mixed ? ["another return may be the element"] : []),
      ],
    );
    out.push(mixed ? { ...verdict, inferred: true } : verdict);
  }
  // apty-dap element-identification.ts:86 passes `false ?? null` on as the
  // element; element-identification.service.ts:93 checks only `=== null`, and
  // element-visibility.service.ts:68 then calls `false.checkVisibility` and
  // throws, before any frame is asked (ipc.service.ts:286-296).
  if (
    entry.version === "5.x" &&
    entry.result === "element" &&
    facts.falsyReturns.length > 0 &&
    !notElement
  ) {
    const mixed = facts.mayReturnElement;
    const verdict = fail(
      "SCR-24",
      `when it finds no element the script returns ${facts.falsyReturns.join(" or ")}, and the 5.x player throws on it instead of reading it as no element (it checks only for null), so an element inside a frame is then never looked for.`,
      "Return null when the element is missing.",
      [`returns: ${facts.falsyReturns.join(", ")}`],
    );
    out.push(mixed ? { ...verdict, inferred: true } : verdict);
  }
  if (entry.aptyAbsent && facts.usesApty) {
    out.push(
      fail(
        "SCR-05",
        `the script uses apty, but the player runs ${entry.kind === "element" ? "element scripts" : entry.kind === "validator" ? "validators" : "rule scripts"} without it, so it throws.`,
        "Read the value without apty (a DOM read), or move the logic to a DOM_CHANGE script that sets an augmentation key.",
      ),
    );
  }
  if (entry.aptyTopOnly && facts.usesApty && !facts.guardsApty) {
    // Whether the page has a frame the player runs in is the page's.
    out.push({
      ...fail(
        "SCR-05",
        "the script uses apty, which only its run in the top page gets: the player runs it again in each iframe without apty, so there it throws.",
        "Start the script with if (window.top !== window) return; so that only the top page runs it, and publish.",
      ),
      inferred: true,
    });
  }
  // In the Apty frame and in the page, Sval copies top and parent as the
  // live windows (sval 0.4.8): only the isolated world misses them.
  const liveTop = entry.aptyFrame || entry.worldUnknown;
  const api =
    entry.version === "5.x"
      ? apiReads4x(
          facts,
          entry.kind === "validator"
            ? [...API_NAMES_4X, "context"]
            : API_NAMES_4X,
        )
      : undefined;
  const notApi = (name: string) => !api?.names.includes(name);
  if (api && api.names.length > 0) {
    const verdict = fail(
      "SCR-25",
      api.throws
        ? `the script uses ${api.names[0]}, which 5.x does not have, so that call throws.`
        : `the script reads ${api.names[0]}, which 5.x does not have, so the part that needs it does not work.`,
      api.names[0] === "context"
        ? "Rewrite the validator to use field and, for other fields, to read their values from the page; then publish."
        : NO_API_5X_FIX,
      [`4.x API names: ${api.names.join(", ")}`],
    );
    out.push(api.throws ? verdict : { ...verdict, inferred: true });
  }
  if (entry.windowGiven) {
    const bare = facts.globalReads;
    const allGuarded = bare.every((read) => facts.guardedReads.includes(read));
    if (bare.length > 0) {
      const verdict = fail(
        "SCR-06",
        `the script reads ${bare[0]}${bare.length > 1 ? " and more" : ""} by its bare name. From Client ${entry.kind === "segment" ? WINDOW_VARIABLES_FROM : SVAL_FROM} the injected player runs it in its own frame and passes it the page's window and document, so a bare page name is undefined.`,
        `Read it through window: window.${bare[0]}.`,
        [`page globals: ${bare.slice(0, 5).join(", ")}`],
      );
      out.push(allGuarded ? { ...verdict, inferred: true } : verdict);
    }
  }
  const pageReads = [
    ...facts.windowReads.filter(notApi).map((name) => `window.${name}`),
    ...(liveTop ? [] : facts.topReads),
    ...facts.globalReads.filter(notApi),
  ];
  if (entry.worldUnknown && pageReads.length > 0) {
    out.push({
      ruleId: "SCR-06",
      status: "unknown",
      subject,
      summary: `${subject}: the script reads ${pageReads[0]}${pageReads.length > 1 ? " and more" : ""}. With its isolation bundle the injected player runs step scripts in its own frame, where the page's own variables are undefined; whether this page uses that bundle was not read.`,
      fix: "Open the page with the player started and check again, or read the value from the DOM.",
      evidence: [`page globals: ${pageReads.slice(0, 5).join(", ")}`],
    });
  }
  if (entry.isolated && pageReads.length > 0) {
    // Sval puts only `$` in scope, never the page's own jQuery (sval-interpreter.ts:16-24, deserialize.helpers.ts:10-15).
    const jquery = facts.globalReads.includes("jQuery")
      ? " Use $, the jQuery the player gives scripts, in place of jQuery."
      : "";
    // letznav-api.helpers.ts:71-76@bbb4cbc: the API is the parameter `letzNavApi`, never a page global.
    const api4x = pageReads.some((read) =>
      /^(?:window\.)?Let[sz]Nav$/.test(read),
    )
      ? entry.kind === "step" || entry.kind === "app"
        ? ` LetsNav is not a name the player gives scripts: ${entry.kind === "app" ? "the application script" : "a step script"} calls letzNavApi.`
        : " LetsNav is not a name the player gives scripts, and this kind of script gets no letzNavApi either: move the call to a step script."
      : "";
    const world = entry.aptyFrame
      ? "the injected player's own frame"
      : "the extension's isolated world";
    // Every read guarded by typeof: the script does not throw, but its guarded branch never runs.
    const allGuarded = pageReads.every((read) =>
      facts.guardedReads.includes(read),
    );
    const verdict = fail(
      "SCR-06",
      allGuarded
        ? `the script tests ${pageReads[0]} with typeof before reading it, so it does not throw, but it runs in ${world}, where the page's own variables are undefined, so the guarded branch never runs.`
        : `the script reads ${pageReads[0]}${pageReads.length > 1 ? " and more" : ""}, but it runs in ${world}, where the page's own variables are undefined.`,
      (entry.aptyFrame
        ? "Reach the page through parent, which the player's frame keeps as the live page window: for example parent.g_form, or parent.document.querySelector('…') for its elements."
        : entry.version === "4.x"
          ? "Read the value from the DOM, or use the rule's window-variable input, which the player reads in the page."
          : "In a DOM_CHANGE or click script, read the data with apty.getWindowVar('path.to.value'): it returns a copy without functions, so a page method taking arguments (g_form.getValue('x')) cannot be called through it. Or read the value from the DOM.") +
        jquery +
        api4x,
      [`page globals: ${pageReads.slice(0, 5).join(", ")}`],
    );
    out.push(allGuarded ? { ...verdict, inferred: true } : verdict);
  }
  if (
    (entry.aptyFrame || entry.worldUnknown) &&
    facts.usesDocument &&
    pageReads.length === 0
  ) {
    const fix =
      "Use window.parent.document: from the player's own frame it is the page's document, and in the top page window.parent is the page itself.";
    out.push(
      entry.aptyFrame
        ? fail(
            "SCR-06",
            "the script uses document, but this injected player runs it in its own frame, whose document is not the page's, so it finds none of the page's elements.",
            fix,
          )
        : {
            ruleId: "SCR-06",
            status: "unknown",
            subject,
            summary: `${subject}: the script uses document. With its isolation bundle the injected player runs it in its own frame, whose document is not the page's; whether this page uses that bundle was not read.`,
            fix,
            evidence: [`${entry.file}: ${entry.field}`],
          },
    );
  }
  out.push(...waitVerdicts(entry, facts, fail));
  if (entry.writesIsolated && facts.windowWrites.length > 0) {
    out.push(
      fail(
        "SCR-07",
        `the script sets window.${facts.windowWrites[0]}${facts.windowWrites.length > 1 ? " and more" : ""}, but in Extension mode it runs in the extension's isolated world, so the page's own code never sees it.`,
        "Put the value where the page can read it (localStorage, sessionStorage or a DOM attribute); for Apty rules, return it from a DOM_CHANGE script as an augmentation key.",
        [`window: ${facts.windowWrites.slice(0, 5).join(", ")}`],
      ),
    );
  }
  for (const problem of apiCallProblems(facts.apiCalls, entry)) {
    out.push(fail("SCR-20", problem.summary, problem.fix));
  }
  if (entry.sentToPlayer) {
    const bad = facts.returnKinds.find(
      (k) =>
        k === "function" || k === "dom" || k === "primitive" || k === "null",
    );
    if (bad) {
      const verdict = fail(
        "SCR-14",
        bad === "function"
          ? `the script returns a function, which the player replaces with an empty object, so no segment data arrives: ${SEGMENT_KEYS_EMPTY}.`
          : bad === "dom"
            ? "the script returns a page object, which cannot be sent to the player: with the inline copy of the script on the page both posts fail and no reply comes, so the widget may wait for good (D-01); otherwise the segments see an empty object."
            : bad === "null"
              ? "the script returns null, which the player passes on instead of an object of segment data, so no segment key has a value."
              : `the script returns a plain value, which the player replaces with an empty object, so no segment data arrives: ${SEGMENT_KEYS_EMPTY}.`,
        "Return a plain object of segment data, such as { role: 'sales' }.",
      );
      // A non-object becoming {} is verified (window.var.js:89-92@bbb4cbc); a
      // non-cloneable result giving no reply, and what null does next, are inferred (SCR-14/4x).
      out.push(
        bad === "dom" || bad === "null"
          ? { ...verdict, inferred: true }
          : verdict,
      );
    }
  }
  if (entry.mergedAsRecord) {
    const bad = facts.returnKinds.find(
      (k) =>
        k === "function" || k === "dom" || k === "primitive" || k === "array",
    );
    if (bad) {
      // The player merges any object (isRecord, guards.ts:1), a list too, and
      // logs a warning for anything else (player-rule-evaluation.bindings.ts:158-163).
      const verdict = fail(
        "SCR-14",
        bad === "array"
          ? "the script returns a list, which the player merges into window.aptyAugmentation as numbered keys (0, 1, …), so no named key gets a value."
          : `the script returns ${bad === "function" ? "a function" : bad === "dom" ? "a page object" : "a plain value"}, not a record of keys, so the player does not merge it into window.aptyAugmentation (it only logs a warning).`,
        "Return a plain object of augmentation keys, such as { tier: 'gold' }.",
      );
      out.push(bad === "dom" ? { ...verdict, inferred: true } : verdict);
    }
  }
  return out.length > 0
    ? out
    : [
        {
          ruleId: "SCR-OK",
          status: "pass",
          subject,
          summary: `${subject}: parses as the player runs it, and no static problem is seen.`,
          evidence: [`${entry.file}: ${entry.field}`],
        },
      ];
}
