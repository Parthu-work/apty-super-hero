/**
 * Check pack for "what do the logs say", from the Console texts the RAG
 * cards name: the player's no-active-application log (JA 1496645690), its
 * fetch and parse errors (JA 1496253321), the loader's missing-version and
 * failed-snippet logs (JA 1496678479), CSP violations (JA 1496612958), failed content requests
 * (JA 1496351651) and suspected Apty 404s (JA 1496645781). Every rule is from
 * 5.x code at 4c406d5 or support cases, not runtime-verified, so a finding
 * is never more certain than "likely". The messages from LOG-08 on are read
 * from the player's code at the lines each one names.
 *
 * It reads three sources and names each one it could not read: the Apty
 * Client's service-worker logs, the Client's own calls, and the console the
 * page-world bridge buffered in the user's tab. The bridge sees the page's
 * own scripts (Apty in Injected mode), CSP violations and resources that
 * failed to load; it cannot see what Apty logs in the page in Extension mode,
 * nor CORS blocks, which the browser does not report to the page.
 */

import {
  NONCE_FROM,
  PROD_LOGS_FROM,
  USER_FILE_RETRIED_FROM,
  VERIFIED_ON,
  versionOfContentHost,
} from "@apty/agent-core";
import { cardOf, ownCard } from "./cards.js";
import { PAGE_5X } from "./cards-5x.js";
import { CHECK_PACK_FILES } from "./pack-files.js";
import {
  connectionProblem,
  makeGate,
  playerVersionOfFiles,
  quotedErrorText,
} from "./pack-kit.js";
import type {
  Cause,
  DiagnosisResult,
  GateId,
  GateReason,
  GateResult,
  GateStatus,
  LogEvidence,
  LogLine,
  NextCheck,
  NotChecked,
  Params,
  RuleId,
  Verdict,
} from "./types.js";

const LOGS_CARD = PAGE_5X.widget;
const CARD_APP_URLS = PAGE_5X.appUrls;
const CARD_CDN = PAGE_5X.cdn;
const CARD_CSP = PAGE_5X.csp;
const CARD_NOT_REACHING = PAGE_5X.notReaching;
const CARD_404 = PAGE_5X.notFound;
const MAX_EXCERPTS = 3;
const MAX_EXCERPT_CHARS = 160;

interface KnownMessage {
  /** The player that logs it; none for one both do. */
  version?: "4.x" | "5.x";
  /** The first release that logs it. */
  since?: string;
  ruleId: RuleId;
  reason: GateReason;
  cardPageId: string;
  pattern: RegExp;
  /** A line with this belongs to a more precise row. */
  unless?: RegExp;
  summary: string;
  fix: string;
}

const KNOWN: KnownMessage[] = [
  {
    ruleId: "LOG-01",
    reason: "noActiveApplication",
    cardPageId: LOGS_CARD,
    pattern:
      /No active application found|No active environment found|Error registering IoC/i,
    summary:
      "Apty found no environment whose URL pattern matches the page, so nothing loads there.",
    fix: 'Ask "the widget is not appearing" in the tab of that page to see which pattern misses it, then add the page\'s host to the right environment in Admin and publish.',
  },
  {
    ruleId: "LOG-02",
    reason: "fetchOrParseError",
    cardPageId: CARD_APP_URLS,
    pattern: /Error fetching data|Error parsing response/i,
    summary:
      "A content file failed to load or failed its schema check, and Apty then treats it as empty.",
    fix: "Read that file's status code next; if one entry is malformed, fix it in Admin and publish.",
  },
  {
    // `widget-snippet.service.ts:74-81@3f3adba`: app-urls.json was read, and
    // no environment pattern in it matches the page.
    ruleId: "LOG-03a",
    reason: "noMatchingVersion",
    cardPageId: CARD_CDN,
    pattern: /No matching version found for the current URL/i,
    summary:
      "The injected loader found no environment for this URL: this is URL matching, not whitelisting.",
    fix: 'Check the environments\' URL patterns (ask "the widget is not appearing" here), and that the matching environment has a client version for Injected mode.',
  },
  {
    // `widget-snippet.service.ts:27-30,82-84@3f3adba`: the fetch of
    // app-urls.json, or its JSON.parse, threw before any pattern was tried.
    ruleId: "LOG-03b",
    reason: "snippetLoadFailed",
    cardPageId: CARD_APP_URLS,
    pattern: /Failed to load widget snippet/i,
    summary:
      "The injected loader could not read app-urls.json, so it never compared this URL with the environments: the request failed (network, proxy or the page's CSP), or the answer was not JSON.",
    fix: "Look at the app-urls.json request in the Network tab, and at the read of app-urls.json and the Content Security Policy rows here; allow the content host in the page's connect-src and in the proxy, then reload.",
  },
  {
    // `workflow-engine.service.ts:519-535@3f3adba`; the message ends with
    // what asked for it: WIDGET, PERMALINK, ANNOUNCEMENT, LAUNCHER,
    // AUTO_TRIGGER and others.
    ruleId: "LOG-08",
    version: "5.x",
    reason: "workflowUnavailable",
    cardPageId: ownCard("5.x", "LOG-08") ?? LOGS_CARD,
    pattern:
      /Workflow \S+ is unavailable \([^)]*\).{1,3}activation from \w+ aborted/i,
    summary:
      "The player was asked to start a workflow and turned it down: at that moment the workflow's content was not there or its visibility rules were not met, so the click or trigger did nothing.",
    fix: "The message names the workflow and what asked for it. Ask why that workflow is not visible on this page: a launcher, announcement or link starts it only where its own segment and rules hold, and only once it is published to this environment.",
  },
  {
    // `user-preference.service.ts:44-53@7136bd4` (rc-5.2.5); an older player
    // saves over the file instead, without a message.
    ruleId: "LOG-09",
    version: "5.x",
    since: USER_FILE_RETRIED_FROM,
    reason: "userPreferenceNotSaved",
    cardPageId: ownCard("5.x", "LOG-09") ?? LOGS_CARD,
    pattern: /User preference not saved: the stored one could not be read/i,
    summary:
      "The player could not read the user's saved progress, so it did not save what the user has just seen or completed: announcements and automatic starts come back on the next load.",
    fix: "In the Network tab, look at the request for the user's own file: fix what fails there (access, the proxy or the network), then reload. Until it is read, nothing the user completes is remembered.",
  },
  {
    // `window-ipc.service.ts:105-134@3f3adba`, from rc-5.2.1; sticky until
    // the page is loaded again.
    ruleId: "LOG-10",
    version: "5.x",
    reason: "windowScriptSilent",
    cardPageId: ownCard("5.x", "LOG-10") ?? LOGS_CARD,
    pattern: /Window script is not responding/i,
    summary:
      "The player's script in the page's own JavaScript world does not answer, so window variables cannot be read until the page is loaded again: every segment and rule that uses one goes without its value.",
    fix: "Reload and see whether the message comes back. If it does, send Apty support the console lines from the start of the page load, and base the segment or rule on something other than a window variable for now.",
  },
  {
    // `script-runner.ts:18-28,48-60@3f3adba`: a script gets `apty` or
    // nothing; the error is logged with "Application script failed", or
    // `element-identification.ts:88` for an element script.
    ruleId: "LOG-13",
    version: "5.x",
    reason: "letzNavApiMissing",
    cardPageId: ownCard("5.x", "LOG-13") ?? LOGS_CARD,
    pattern: /letzNavApi is not defined/i,
    summary:
      "A script written for the 4.x player uses letzNavApi, which the 5.x player does not have, so it stops there and does nothing.",
    fix: "Rewrite the script without letzNavApi: read page data with apty.getWindowVar where the player gives it, and start or move content with Studio's own settings, then publish.",
  },
  {
    // `script-runner.ts:30-58@3f3adba`: always 5000 ms.
    ruleId: "LOG-14",
    version: "5.x",
    reason: "scriptTimedOut",
    cardPageId: ownCard("5.x", "LOG-14") ?? LOGS_CARD,
    pattern: /Script did not finish within \d+ ms/i,
    summary:
      "A script took longer than the 5 seconds the player waits for one, so its result was read as empty; the script itself may still finish later.",
    fix: "The same line holds the script. Make it answer at once from what is on the page, without waiting or polling, and publish.",
  },
  {
    // `script-runner.ts:48-60@3f3adba`: the same runner serves application,
    // rule, click and announcement scripts.
    ruleId: "LOG-12",
    version: "5.x",
    reason: "applicationScriptFailed",
    cardPageId: ownCard("5.x", "LOG-12") ?? LOGS_CARD,
    pattern: /Application script failed/i,
    unless: /letzNavApi is not defined|Script did not finish within/i,
    summary:
      "A script published in Apty threw an error, and the player read its result as empty: a rule that uses it is not met, and a click or page-load script stopped where it failed.",
    fix: "The same line holds the script and its error. Correct the script where it is written, try it in the console of the same page, and publish.",
  },
  {
    // `chrome-window-transport.ts:84-102`,
    // `chrome-port-transport.ts:133,139@3f3adba`; a rule's element and script
    // calls use it with 500 ms a try
    // (`player-rule-evaluation.bindings.ts:38`).
    ruleId: "LOG-11",
    version: "5.x",
    reason: "operationGaveUp",
    cardPageId: ownCard("5.x", "LOG-11") ?? LOGS_CARD,
    pattern: /Operation failed after 15 attempts/i,
    summary:
      "One part of the player asked another 15 times (the page script, an iframe or the Extension's background) and got no answer, so what it asked for was given up. A rule whose script or element lookup takes longer than half a second in any frame ends like this.",
    fix: "If a rule on this page uses a custom script, make it answer within half a second in the page and in every iframe. Otherwise reload the page; if the message comes back, send Apty support the console lines from the start of the page load.",
  },
  {
    // `rule-engine.service.ts:240-250@bbb4cbc`; "compiling" is logged from
    // rc-4.29.5 (:255-262).
    ruleId: "LOG-15",
    version: "4.x",
    reason: "ruleScriptFailed",
    cardPageId: ownCard("4.x", "LOG-15") ?? LOGS_CARD,
    pattern: /error while (?:compiling|executing) script for rule/i,
    summary:
      "A rule's custom script did not compile or threw an error, so the player reads it as false and the rule is decided without it.",
    fix: "The error follows the message. Correct the script in the rule: it must return its answer, in JavaScript the page's own browser runs, and must allow for elements that are not there yet. Then publish.",
  },
  {
    // `window.var.js:37-46@bbb4cbc`: its result is then an empty object.
    ruleId: "LOG-16",
    version: "4.x",
    reason: "segmentScriptFailed",
    cardPageId: ownCard("4.x", "LOG-16") ?? LOGS_CARD,
    pattern: /Error while segmentation script execution/i,
    summary:
      "The application's segment script (segment-js.js) threw an error, so the player has none of the values it returns: a segment that uses one does not match.",
    fix: "The error follows the message. Correct the segment script in Admin so that it copes with a page where the value is not there yet, try it in the page's console, and publish.",
  },
  {
    // `segments.effects.ts:50-76@bbb4cbc`: the active segments stay as they
    // were.
    ruleId: "LOG-17",
    version: "4.x",
    reason: "segmentsNotDetected",
    cardPageId: ownCard("4.x", "LOG-17") ?? LOGS_CARD,
    pattern: /@Apty: Cannot Detect Active Segments/i,
    summary:
      "The player hit an error while it worked out which segments the user is in, so it kept the ones it had: right after a page load there may be none, and content limited to a segment then stays hidden.",
    fix: "The error follows the message. Look for a segment whose condition cannot be read (a pattern that does not compile, or a value of another kind than expected), correct it in Admin and publish.",
  },
  {
    // `play-flow.effects.ts:336@rc-4.29.12`: written beside the error the
    // user sees.
    ruleId: "LOG-18",
    version: "4.x",
    since: PROD_LOGS_FROM,
    reason: "stepElementNotFound",
    cardPageId: ownCard("4.x", "LOG-18") ?? LOGS_CARD,
    pattern: /workflow step failed: element not found within threshold/i,
    summary:
      "The player looked for a step's element for as long as the workflow's settings allow and did not find it, so the user saw the workflow error.",
    fix: "The line holds the flow and step ids. Ask why that step's element is not found, on the page and in the state where the step should show.",
  },
  {
    // `flows.effects.ts:632-637@rc-4.29.12`.
    ruleId: "LOG-19",
    version: "4.x",
    since: PROD_LOGS_FROM,
    reason: "stepsUnavailable",
    cardPageId: ownCard("4.x", "LOG-19") ?? LOGS_CARD,
    pattern: /workflow steps unavailable at play time/i,
    summary:
      "A workflow was started, but its steps could not be read or there are none, so the player stopped it at once and nothing was shown.",
    fix: "The line holds the flow id. Look at the request for that flow's own file (flow-<id>.json) in the Network tab: publish the flow again if it is missing or empty, or fix what blocks it.",
  },
  {
    // `http.ts:302-311@rc-4.29.12`.
    ruleId: "LOG-20",
    version: "4.x",
    since: PROD_LOGS_FROM,
    reason: "cdnFallback",
    cardPageId: ownCard("4.x", "LOG-20") ?? LOGS_CARD,
    pattern: /CDN request failed, using fallback content/i,
    summary:
      "A request for published content failed, and the player went on as if that file were empty.",
    fix: "The line holds the address and the error. Open that address: a 401 or 403 points to access, a 404 to content not published to this environment, no answer to the network, the proxy or a blocked domain.",
  },
  {
    // `effects/index.ts:97-103`, `main.bootstrap.ts:273-280,556`,
    // `resolver.effects.ts:149-151@rc-4.29.12`.
    ruleId: "LOG-21",
    version: "4.x",
    since: PROD_LOGS_FROM,
    reason: "playerCrashed",
    cardPageId: ownCard("4.x", "LOG-21") ?? LOGS_CARD,
    pattern:
      /player (?:root saga|bootstrap) crashed|content prefetch failed|error before bootstrap could start/i,
    summary:
      "The player stopped on an error while it started or ran, so some or all Apty content is missing until the page is loaded again.",
    fix: "The error follows the message. Reload once; if it comes back, send Apty support the line with the error and the Client version, and try the newest Client.",
  },
];

function gate(
  id: GateId,
  status: GateStatus,
  ruleId: RuleId,
  reason: GateReason,
  detail: string,
  params: Params = {},
  evidence: string[] = [],
  cardPageId = LOGS_CARD,
): GateResult {
  return makeGate(
    cardPageId,
    id,
    status,
    ruleId,
    reason,
    detail,
    params,
    evidence,
  );
}

/** A line as the card may quote it: no URL, at most a few words. */
function excerpt(line: LogLine): string {
  const text = line.message.replace(/\bhttps?:\/\/[^\s)"']+/g, "[url]");
  return text.length > MAX_EXCERPT_CHARS
    ? `${text.slice(0, MAX_EXCERPT_CHARS)}…`
    : text;
}

/** Which reader a line came from, for the card to name in the user's language. */
const sourceOf = (where: string) =>
  where === "page console" ? "page" : "client";

/** Lines another gate reports on its own: CSP violations and failed loads. */
const OWN_GATE = new Set(["csp-violation", "resource-error"]);

/** The known messages a source's lines carry, each once, with how often it appears. */
function knownIn(
  lines: LogLine[],
  where: string,
  version: "4.x" | "5.x" | "unknown",
) {
  return KNOWN.flatMap((known) => {
    if (version !== "unknown" && (known.version ?? version) !== version)
      return [];
    const hits = lines.filter(
      (l) => known.pattern.test(l.message) && !known.unless?.test(l.message),
    );
    if (hits.length === 0) return [];
    const phrase = known.pattern.exec(hits[0]?.message ?? "")?.[0] ?? "";
    const cause: Cause = {
      ruleId: known.ruleId,
      cardPageId: known.cardPageId,
      params: { where, source: sourceOf(where), phrase, count: hits.length },
      summary: known.summary,
      fix: known.fix,
      evidence: [
        `${where}: "${phrase}" (${hits.length}×)${known.since ? `, logged from player ${known.since} on` : ""}`,
      ],
    };
    return [cause];
  });
}

function errorLines(lines: LogLine[]) {
  return lines.filter(
    (l) => l.level === "error" && !OWN_GATE.has(l.source ?? ""),
  );
}

function sourceGate(
  id: GateId,
  where: string,
  lines: LogLine[],
  causes: Cause[],
): GateResult {
  if (causes.length > 0) {
    return gate(
      id,
      "fail",
      causes[0]?.ruleId ?? "LOG-01",
      KNOWN.find((k) => k.ruleId === causes[0]?.ruleId)?.reason ??
        "noActiveApplication",
      causes.map((c) => c.summary).join(" "),
      { where, source: sourceOf(where), count: causes.length },
      causes.flatMap((c) => c.evidence),
      causes[0]?.cardPageId,
    );
  }
  const errors = errorLines(lines);
  if (errors.length > 0) {
    const distinct = [...new Set(errors.map(excerpt))].slice(0, MAX_EXCERPTS);
    return gate(
      id,
      "info",
      "LOG-00",
      "errorsLogged",
      `${where}: ${errors.length} error(s), none of them a message the KB cards name.`,
      { where, source: sourceOf(where), count: errors.length },
      distinct.map((m) => `${where}: ${m}`),
    );
  }
  return gate(
    id,
    "pass",
    "LOG-00",
    "noKnownMessage",
    `${where}: ${lines.length} line(s), no error and no message the KB cards name.`,
    { where, source: sourceOf(where), count: lines.length },
  );
}

const describeCall = (c: LogEvidence["calls"][number]) =>
  `${c.name}: ${c.failed ? (c.errorText ? quotedErrorText(c.errorText) : "failed") : `HTTP ${c.status}`}`;

function callsStep(
  evidence: LogEvidence,
  about404: boolean,
): { gates: GateResult[]; causes: Cause[] } {
  const failed = evidence.calls.filter(
    (c) => c.failed || (c.status !== undefined && c.status >= 400),
  );
  const content = failed.filter((c) => CHECK_PACK_FILES.includes(c.name));
  const other = failed.filter((c) => !CHECK_PACK_FILES.includes(c.name));
  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  if (content.length > 0) {
    const lines = [...new Set(content.map(describeCall))];
    const cause: Cause = {
      ruleId: "LOG-05",
      cardPageId: CARD_NOT_REACHING,
      params: { files: [...new Set(content.map((c) => c.name))].join(", ") },
      summary: `The Apty Client's request for ${[...new Set(content.map((c) => c.name))].join(", ")} failed, so the content in it does not reach the player.`,
      fix: "Fix the failing request first: a 401 or 403 points to access, a 404 to content not published to this environment, a net:: error to the network or a blocked domain.",
      evidence: lines,
    };
    causes.push(cause);
    gates.push(
      gate(
        "client-calls",
        "fail",
        "LOG-05",
        "contentCallsFailed",
        cause.summary,
        cause.params,
        lines,
        CARD_NOT_REACHING,
      ),
    );
  }
  if (other.length > 0) {
    gates.push(
      gate(
        "client-calls",
        "info",
        "LOG-05",
        "otherCallsFailed",
        `${other.length} other call(s) of the Apty Client failed.`,
        { count: other.length },
        [...new Set(other.map(describeCall))].slice(0, MAX_EXCERPTS * 2),
        CARD_NOT_REACHING,
      ),
    );
  }
  if (about404) {
    const apty404 = evidence.calls.filter((c) => c.status === 404);
    gates.push(
      apty404.length > 0
        ? gate(
            "client-calls",
            "info",
            "LOG-07",
            "apty404s",
            `${apty404.length} of the Apty Client's own calls returned 404.`,
            { count: apty404.length },
            [...new Set(apty404.map(describeCall))],
            CARD_404,
          )
        : gate(
            "client-calls",
            "unknown",
            "LOG-07",
            "no404FromApty",
            "None of the Apty Client's calls returned 404. The application's 404s are probably not Apty's: do the removal test before concluding.",
            {},
            [],
            CARD_404,
          ),
    );
  }
  if (gates.length === 0) {
    gates.push(
      gate(
        "client-calls",
        "pass",
        "LOG-05",
        "callsOk",
        `None of the Apty Client's ${evidence.calls.length} call(s) failed.`,
        { count: evidence.calls.length },
        [],
        CARD_NOT_REACHING,
      ),
    );
  }
  return { gates, causes };
}

/** CSP violations and failed resources in the page, attributed to Apty only by the Client's own hosts. */
function pageStep(
  lines: LogLine[],
  contentHosts: Set<string>,
  is4x: boolean,
): { gates: GateResult[]; causes: Cause[] } {
  const hostOf = (text: string) => {
    const url = /\bhttps?:\/\/[^\s)"']+/.exec(text)?.[0];
    try {
      return url ? new URL(url).host : undefined;
    } catch {
      return undefined;
    }
  };
  const isApty = (l: LogLine) => {
    const host = hostOf(l.message);
    return (
      host !== undefined &&
      (contentHosts.has(host) ||
        versionOfContentHost(`https://${host}`) !== undefined)
    );
  };
  const csp = lines.filter((l) => l.source === "csp-violation");
  const failedLoads = lines.filter((l) => l.source === "resource-error");
  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  const aptyCsp = csp.filter(isApty);
  if (aptyCsp.length > 0) {
    const directives = [
      ...new Set(
        aptyCsp.map(
          (l) => /CSP violation: (\S+)/.exec(l.message)?.[1] ?? "unknown",
        ),
      ),
    ].join(", ");
    const cause: Cause = {
      ruleId: "LOG-04",
      cardPageId: CARD_CSP,
      params: {
        count: aptyCsp.length,
        directives,
        ...(is4x ? { variant: "4x", nonceFrom: NONCE_FROM } : {}),
      },
      summary: `The page's Content Security Policy blocked ${aptyCsp.length} load(s) from Apty's hosts (${directives}).`,
      fix: is4x
        ? `Whitelist the Apty domains in the application's CSP. If the Console text mentions a nonce or an inline script, use Client ${NONCE_FROM} or later and have the application set window.__APTY_CSP_CONFIG__ = { nonce: "<the page's CSP nonce>" } before the Apty snippet: an older Client puts no nonce on its scripts.`
        : "Whitelist the Apty domains in the application's CSP. If the Console text mentions a nonce, the player needs a version with nonce support: contact support.",
      evidence: [`page: ${aptyCsp.length} CSP violation(s) for Apty's hosts`],
    };
    causes.push(cause);
    gates.push(
      gate(
        "page-console",
        "fail",
        "LOG-04",
        "cspBlockedApty",
        cause.summary,
        cause.params,
        cause.evidence,
        CARD_CSP,
      ),
    );
  } else if (csp.length > 0) {
    gates.push(
      gate(
        "page-console",
        "unknown",
        "LOG-04",
        "cspBlockedOther",
        `The page's CSP blocked ${csp.length} load(s), none from a host the Apty Client uses. In Injected mode, check whether any of them is Apty's.`,
        { count: csp.length },
        [],
        CARD_CSP,
      ),
    );
  }
  const aptyLoads = failedLoads.filter(isApty);
  if (aptyLoads.length > 0) {
    const cause: Cause = {
      ruleId: "LOG-06",
      cardPageId: CARD_CDN,
      params: { count: aptyLoads.length },
      summary: `${aptyLoads.length} resource(s) from Apty's hosts failed to load in the page.`,
      fix: "Ask the customer to whitelist the Apty CDN domains in their network or CSP policy, then reload.",
      evidence: [`page: ${aptyLoads.length} failed load(s) from Apty's hosts`],
    };
    causes.push(cause);
    gates.push(
      gate(
        "page-console",
        "fail",
        "LOG-06",
        "aptyResourceFailed",
        cause.summary,
        cause.params,
        cause.evidence,
        CARD_CDN,
      ),
    );
  }
  return { gates, causes };
}

/** The files the Client asked for say whose cards apply. */
const clientVersionOf = (evidence: LogEvidence) => {
  const called = playerVersionOfFiles(evidence.calls.map((c) => c.name));
  return called === "unknown" ? (evidence.version ?? called) : called;
};
const is4xClient = (evidence: LogEvidence) =>
  clientVersionOf(evidence) === "4.x";

function finish5x(
  evidence: LogEvidence,
  gates: GateResult[],
  verdict: Verdict,
): DiagnosisResult {
  const notChecked: NotChecked[] = ["extension-page-console", "cors"];
  return {
    packId: "logs-and-errors",
    cardPageId: LOGS_CARD,
    verifiedOn: VERIFIED_ON.logs,
    subject: { kind: "logs", matched: [] },
    gates,
    verdict,
    confidence: verdict.status === "no_data" ? "unknown" : "likely",
    files: [],
    notChecked: verdict.status === "no_data" ? [] : notChecked,
  };
}

/** A 4.x Client's result cites the 4.x cards. */
function finish(
  evidence: LogEvidence,
  gates: GateResult[],
  verdict: Verdict,
): DiagnosisResult {
  const result = finish5x(evidence, gates, verdict);
  if (!is4xClient(evidence)) return result;
  const recite = <T extends { ruleId: RuleId }>(row: T) => ({
    ...row,
    cardPageId: cardOf("4.x", row.ruleId),
  });
  return {
    ...result,
    cardPageId: cardOf("4.x", "LOG-00"),
    gates: result.gates.map(recite),
    verdict: {
      ...result.verdict,
      causes: result.verdict.causes.map(recite),
    },
  };
}

/** Runs the pack on the logs, calls and console the loader read. */
export function diagnoseLogsAndErrors(
  evidence: LogEvidence,
  about404 = false,
): DiagnosisResult {
  // The page's console needs no Client: without one it is all there is to read.
  if (!evidence.connection.ok && !evidence.page?.ok) {
    const { message, failure } = evidence.connection;
    const data = gate(
      "data",
      "fail",
      "LOG-00",
      connectionProblem({ failure, message }).reason,
      connectionProblem({ failure, message }).detail,
      { message, failure },
    );
    return finish(evidence, [data], {
      status: "no_data",
      headline: data.detail,
      causes: [],
      nextCheck: connectionProblem({ failure, message }).next,
    });
  }

  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  const nexts: NextCheck[] = [];
  const version = clientVersionOf(evidence);

  if (evidence.clientLogs.ok) {
    const found = knownIn(
      evidence.clientLogs.lines,
      "Apty Client logs",
      version,
    );
    causes.push(...found);
    gates.push(
      sourceGate(
        "client-logs",
        "Apty Client logs",
        evidence.clientLogs.lines,
        found,
      ),
    );
  } else {
    gates.push(
      gate(
        "client-logs",
        "unknown",
        "LOG-00",
        "logsUnavailable",
        `The Apty Client's logs could not be read: ${evidence.clientLogs.message}`,
        {
          message: evidence.clientLogs.message,
          failure: evidence.clientLogs.failure,
        },
      ),
    );
  }

  if (evidence.connection.ok) {
    const calls = callsStep(evidence, about404);
    gates.push(...calls.gates);
    causes.push(...calls.causes);
  } else if (about404) {
    nexts.push("removalTest");
  }

  const page = evidence.page;
  if (page?.ok) {
    const found = knownIn(page.lines, "page console", version);
    causes.push(...found);
    gates.push(sourceGate("page-console", "page console", page.lines, found));
    const contentHosts = new Set(evidence.calls.map((c) => c.host));
    const pageFindings = pageStep(
      page.lines,
      contentHosts,
      is4xClient(evidence),
    );
    gates.push(...pageFindings.gates);
    causes.push(...pageFindings.causes);
    if (pageFindings.gates.some((g) => g.reason === "cspBlockedOther")) {
      nexts.push("readConsoleText");
    }
  } else {
    gates.push(
      gate(
        "page-console",
        "unknown",
        "LOG-00",
        page ? "pageConsoleUnavailable" : "noPageConsole",
        page
          ? `The page's console could not be read: ${page.message}`
          : "No web page is open in this tab, so its console was not read.",
        page ? { message: page.message, failure: page.code } : {},
      ),
    );
    nexts.push("openAppPage");
  }
  if (gates.some((g) => g.reason === "no404FromApty"))
    nexts.unshift("removalTest");

  const open = gates.some((g) => g.status === "unknown");
  const verdict: Verdict =
    causes.length > 0
      ? {
          status: "cause_found",
          headline: causes[0]?.summary ?? "",
          causes,
          ...(open ? { nextCheck: "openItems" as const } : {}),
        }
      : open
        ? {
            status: "candidates",
            headline:
              "No message the KB cards name, and no failed Apty request, in what could be read.",
            causes: [],
            nextCheck: nexts[0] ?? "openItems",
          }
        : {
            status: "no_cause_in_data",
            headline:
              "No message the KB cards name, and no failed Apty request, in the logs, the calls or the page's console.",
            causes: [],
            nextCheck: "sendSupport",
          };
  return finish(evidence, gates, verdict);
}
