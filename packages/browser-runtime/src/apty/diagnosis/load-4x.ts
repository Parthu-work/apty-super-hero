/**
 * The 4.x Load and Widget groups, and the locale row (SE flow WP9, rule
 * prefix LD4). The environment, player and audience rows keep the W4X
 * pack's rules (`widget-not-visible-4x.ts`); the rest mirror apty-assist
 * `player3.0/src/` at `bbb4cbc`, cited per row. Each row names its
 * coverage-manifest condition.
 */

import {
  type AptyVersion,
  type CheckGroup,
  changedIn4x,
  groupsForVersion,
  IGNORE_DOM_FROM,
  mayHaveWidgetSso,
  PROD_LOGS_FROM,
  type SymptomId,
  wildcardMatches,
} from "@apty/agent-core";
import { card4x, WIDGET_MISSING_EVERYWHERE } from "./cards-4x.js";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { frameCoverageFinding } from "./frame-coverage.js";
import {
  fileOf,
  isRec,
  jsonOf,
  localJsonOf,
  type Rec,
  records,
  text,
} from "./pack-kit.js";
import {
  asksClient,
  clientVersionOf4x,
  type PageFacts4x,
  pickLocale4x,
  unknownRelease4x,
} from "./page-facts-4x.js";
import { flagsRead4x } from "./publishing-4x.js";
import { regexOutcomeOf } from "./regex-outcomes.js";
import { segmentJsFreezeFinding } from "./segment-js-freeze-4x.js";
import type { GateResult, RuleId } from "./types.js";
import {
  diagnoseWidgetNotVisible4x,
  type EnvResolution4x,
  flagOn,
  resolveEnvironment4x,
} from "./widget-not-visible-4x.js";

interface Load4xInput extends GroupInputBase {
  page: PageFacts4x;
}

const V: AptyVersion = "4.x";

/** The W4X rule each environment and audience gate keeps, with its manifest condition. */
const W4X_CONDITION: Partial<Record<RuleId, string>> = {
  "W4X-00": "P4-07",
  "W4X-01": "P4-07",
  "W4X-02": "P4-07",
  "W4X-03": "F4-80",
  "W4X-04": "P4-08",
  "W4X-05": "P4-15",
  "W4X-06": "P4-12",
};

function w4xFindings(input: Load4xInput): {
  findings: Finding[];
  widgetHidden: GateResult["status"] | undefined;
} {
  const result = diagnoseWidgetNotVisible4x(input.evidence, input.page.url);
  const causes = new Map(result.verdict.causes.map((c) => [c.ruleId, c]));
  let widgetHidden: GateResult["status"] | undefined;
  const findings = result.gates.map((g): Finding => {
    if (g.ruleId === "W4X-05") widgetHidden = g.status;
    // A file the Agent could not read decides nothing about the content.
    const status =
      g.ruleId === "W4X-00" && g.status === "fail" ? "unknown" : g.status;
    return {
      ruleId: g.ruleId,
      condition: W4X_CONDITION[g.ruleId] ?? "P4-07",
      group: g.ruleId === "W4X-05" ? "Widget" : "Load",
      label: g.detail,
      status,
      evidence: g.evidence,
      ...(g.status === "fail" ? { reason: g.detail } : {}),
      ...(causes.get(g.ruleId)?.fix ? { fix: causes.get(g.ruleId)?.fix } : {}),
      subject: g.reason,
      cardPageId: g.cardPageId,
      ...(g.status === "unknown" && g.ruleId === "W4X-05"
        ? { candidate: true }
        : {}),
    };
  });
  return { findings, widgetHidden };
}

/** `Object.keys(...).map(Number).sort()`: text order, so "10" before "2" (`app.helper.ts:81-87`). */
export const textOrder = (keys: string[]) =>
  keys
    .map(Number)
    .map(String)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const numberOrder = (keys: string[]) =>
  keys
    .map(Number)
    .sort((a, b) => a - b)
    .map(String);

/**
 * P4-06 (`app.helper.ts:81-87`, `injected.helpers.ts:24-49`): when several
 * environments of the first matching application match the page, the
 * player takes the first in text order, which may not be the one an
 * admin expects from the numbers.
 */
export function envOrderFinding(input: Load4xInput): Finding | undefined {
  const url = input.page.url;
  if (!url) return undefined;
  const regexFlag = flagOn(
    jsonOf(input.evidence, "feature-flag.json"),
    "regExpUrl",
  );
  for (const app of records(jsonOf(input.evidence, "app-urls.json"))) {
    const envs = isRec(app.environments) ? app.environments : {};
    const matches = (id: string) => {
      const pattern = text((envs[id] as Rec | undefined)?.url);
      if (!pattern) return false;
      if (
        regexFlag &&
        regexOutcomeOf(input.evidence, pattern, url) === "match"
      ) {
        return true;
      }
      return wildcardMatches(pattern, url);
    };
    const keys = Object.keys(envs);
    const byText = textOrder(keys).find(matches);
    if (!byText) continue;
    const byNumber = numberOrder(keys).find(matches);
    const name = (id: string) =>
      text((envs[id] as Rec | undefined)?.name) ?? `environment ${id}`;
    if (byNumber && byNumber !== byText) {
      return {
        ruleId: "LD4-P4-06",
        condition: "P4-06",
        group: "Load",
        label: `Environment order: ${name(byText)} is picked, not ${name(byNumber)}`,
        status: "fail",
        reason: `Both ${name(byText)} (${byText}) and ${name(byNumber)} (${byNumber}) match this page; the 4.x player sorts environment IDs as text, so ${name(byText)} wins and its content is loaded.`,
        fix: "In 4.x Admin, make the environments' URL patterns not overlap, publish and reload.",
        evidence: [`environment order: ${textOrder(keys).join(", ")}`],
        subject: String(app.id),
      };
    }
    return undefined;
  }
  return undefined;
}

/** P4-10 (`main.bootstrap.ts:75-86,365-376`): `flagsRead4x` says whether the player has the defaults too. */
function flagsFinding(input: Load4xInput): Finding | undefined {
  const flags = fileOf(input.evidence, "feature-flag.json");
  const read = flagsRead4x(flags);
  if (read === "read") return undefined;
  const how = flags.httpStatus
    ? flags.httpStatus === 200
      ? ": it is not valid JSON"
      : ` (HTTP ${flags.httpStatus})`
    : flags.detail
      ? ` (${flags.detail})`
      : "";
  const base = {
    ruleId: "LD4-P4-10" as RuleId,
    condition: "P4-10",
    group: "Load" as const,
    label: "Feature flags: defaults apply",
    fix: "Publish the tenant's feature flags again so feature-flag.json loads, then reload.",
    evidence: [`feature-flag.json: ${flags.status}`],
    subject: "feature-flag.json",
  };
  if (read === "defaults") {
    return {
      ...base,
      status: "fail",
      reason: `feature-flag.json could not be loaded${how}, so the 4.x player uses its defaults: every flag off except the session tracker and custom tab order, so publishing is off and no flow is listed.`,
    };
  }
  const agentFailed =
    flags.status === "failed" ||
    flags.status === "http_error" ||
    flags.status === "too_large_to_redact" ||
    flags.status === "not_read";
  return agentFailed
    ? {
        ...base,
        status: "unknown",
        candidate: true,
        reason: `The Agent's read of feature-flag.json failed${how}; the player's may not have. If the player's failed too, it uses its defaults: publishing off and no flow listed.`,
      }
    : {
        ...base,
        status: "unknown",
        reason:
          "feature-flag.json was not read, so which flags the player uses is not known.",
      };
}

/**
 * D-41 (`main.bootstrap.ts:75-86,365-376`): the extension merges the file one
 * level over the defaults, so a flag given as an object without a boolean
 * `status` replaces its default whole and reads as off; `clientVersion` is a
 * string, not an object. `widgetSessionTracker` is masked by its name, so it
 * is read from the value kept local for this check alone (owner A3).
 */
function partialFlagsFinding(input: Load4xInput): Finding | undefined {
  const flags = localJsonOf(fileOf(input.evidence, "feature-flag.json"));
  if (!flags || typeof flags !== "object" || Array.isArray(flags)) {
    return undefined;
  }
  // A value flag's status is a number or an object, and flags the player
  // has no default for (the server's value flags) are never read by it.
  const partial = Object.entries(flags as Rec)
    .filter(
      ([name, value]) =>
        FLAGS_4X.has(name) &&
        value !== null &&
        typeof value === "object" &&
        !("status" in (value as Rec)),
    )
    .map(([name]) => name);
  if (partial.length === 0) return undefined;
  const lostTrue = partial.filter((name) => DEFAULT_ON_4X.has(name));
  return {
    ruleId: "LD4-D-41",
    condition: "D-41",
    group: "Load",
    label: `Feature flags present but partial: ${partial.join(", ")}`,
    ...(lostTrue.length > 0
      ? { status: "fail" as const }
      : partial.includes("publishingSystem")
        ? { status: "unknown" as const, candidate: true as const }
        : { status: "info" as const }),
    reason: `feature-flag.json gives ${partial.join(", ")} without a status, so each reads as off${lostTrue.length > 0 ? `, though ${lostTrue.join(" and ")} default to on` : ", which is also its default"}.`,
    fix: "Publish the tenant's feature flags again with each flag's status set, then reload.",
    evidence: partial.map((name) => `feature-flag.json: ${name} has no status`),
    subject: "feature-flag.json",
  };
}

/** The flags the 4.x player has a default for (`player3.0/src/components/Technical/feature-flag/feature-flag.types.ts:95`, `AllFeatureFlags`); `clientVersion` is a string. */
const FLAGS_4X = new Set(
  "urlRegex publishingSystem errorInsightsConfig disableInsightsAnalytics disableAssistAnalytics thirdPartyAnalytics detectLocaleOnDomChange disableServerCalls invokeStepAfterFramesUpdate draggablePlayer zindexAppConfig enableFrameCheck ignoreSegmentationCheck selfHosted brokenWorkflowRecovery enhancedActivities aptyBranding whiteLabeling clientMostUsedContent clientFavoriteContent clientGroupContent wfAutoScrollBehaviour hideAptyWidgetWhenNoContent customValidationIcon domChangeDebounce aptyElementSelect aptyElementSelectTest regExpUrl eventsApi inHouseFeatureFlags shadowRootsPlayer widgetSessionTracker endWorkflowOnBrowserClose contentAnalytics sendAnalyticsToProxyService contentAggregation customTabOrder ignoreDuplicateBadgeDisplayEventsInASession pulse widgetSSO".split(
    " ",
  ),
);

/** The flags on by default (`feature-flag.types.ts:95-260`). */
const DEFAULT_ON_4X = new Set(["widgetSessionTracker", "customTabOrder"]);

/** A4, P4-11 (`main.bootstrap.ts:186-197`, `sso.helpers.ts:108-174`). */
export function ssoGated(evidence: GroupInputBase["evidence"]): boolean {
  const tenant = jsonOf(evidence, "tenant-config.json");
  const sso = isRec(tenant)
    ? (tenant.widgetSSOConfig as Rec | undefined)
    : undefined;
  return (
    flagOn(jsonOf(evidence, "feature-flag.json"), "widgetSSO") &&
    sso?.enabled === true
  );
}

function ssoFinding(input: Load4xInput): Finding | undefined {
  if (!ssoGated(input.evidence)) return undefined;
  const release = clientVersionOf4x(input.evidence, input.page);
  if (!mayHaveWidgetSso(release)) {
    return {
      ruleId: "LD4-P4-11",
      condition: "P4-11",
      group: "Load",
      label: `Widget SSO is set up, but Client ${release} has no widget SSO`,
      status: "unknown",
      candidate: true,
      reason: `The tenant's settings turn widget SSO on, but this page runs Client ${release}, which has no such login: the player asks for its files without a token. If the content host asks for one, the player gets no content.`,
      fix: "If the content host asks for a login, serve the content without one, or ask Apty which Client version supports widget SSO.",
      evidence: [
        "feature-flag.json: widgetSSO on",
        "tenant-config.json: widgetSSOConfig.enabled = true",
      ],
      subject: "sso",
    };
  }
  return {
    ruleId: "LD4-P4-11",
    condition: "P4-11",
    group: "Load",
    label: "Content is login-protected (widget SSO)",
    status: "unknown",
    candidate: true,
    reason:
      "This tenant's content is login-protected (widget SSO); the Agent sends no cookies, so the flow, segment and rule files may not be readable here. If the SSO login fails in the browser, the 4.x player does not load at all.",
    fix: "Check that the user is signed in to the tenant's SSO in this browser, then reload.",
    evidence: [
      "feature-flag.json: widgetSSO on",
      "tenant-config.json: widgetSSOConfig.enabled = true",
    ],
    subject: "sso",
  };
}

/**
 * app-urls.json without its disabled environments: the embedded copy and a
 * Rebuild keep only enabled ones (applications.helper.repo.ts:31), while
 * some saves publish them all (applications.handlers.ts:495-500) (R1-m3).
 */
function enabledOnly(apps: unknown): unknown {
  return records(apps).map((app) => {
    const environments = isRec(app.environments) ? app.environments : {};
    return {
      ...app,
      environments: Object.fromEntries(
        Object.entries(environments).filter(
          ([, env]) => !(isRec(env) && env.enableEnvironment === false),
        ),
      ),
    };
  });
}

/**
 * ADM4-02: the page's config carries its own app-urls (config.json in
 * Extension mode, the hook's data-app-urls in Injected mode), which the 4.x
 * player matches before app-urls.json; an empty one falls back to the file
 * (main.bootstrap.ts:276-285). A Rebuild in Admin rewrites both.
 */
export function embeddedUrlsFinding(
  input: Pick<Load4xInput, "evidence" | "page">,
): Finding | undefined {
  const embedded = input.page.embeddedAppUrls;
  const url = input.page.url;
  if (!url || !Array.isArray(embedded) || embedded.length === 0) {
    return undefined;
  }
  const base = {
    ruleId: "LD4-ADM4-02" as RuleId,
    condition: "ADM4-02",
    group: "Load" as CheckGroup,
    subject: "embedded-app-urls",
  };
  const where =
    input.page.mode === "injected"
      ? "the page's injected hook"
      : "the installed Apty Client";
  if (input.page.embeddedAppUrlsCut) {
    return {
      ...base,
      label: "The page's own app-urls list is too long to compare",
      status: "unknown",
    };
  }
  const own = resolveEnvironment4x(input.evidence, embedded, url);
  const file = fileOf(input.evidence, "app-urls.json");
  if (file.status !== "ok") return undefined;
  const published = resolveEnvironment4x(
    input.evidence,
    enabledOnly(file.json),
    url,
  );
  if (own === "open" || published === "open") {
    return {
      ...base,
      label:
        "Whether the page's own app-urls list matches app-urls.json is open",
      status: "unknown",
      reason:
        "A URL pattern was not evaluated as a regular expression in time, so the environment one of the lists picks is not known.",
    };
  }
  const text = (r: EnvResolution4x) =>
    r === "invalid"
      ? "no application (a URL pattern that is not a valid regular expression stops the search)"
      : typeof r === "string"
        ? "no match"
        : r.label;
  const evidence = [
    `${where}'s app-urls: ${text(own)}`,
    `app-urls.json: ${text(published)}`,
  ];
  // Neither list resolves the page: nothing loads either way, which the
  // environment-match rows already say (R1-m4).
  if (typeof own === "string" && typeof published === "string") {
    return undefined;
  }
  const same =
    typeof own !== "string" &&
    typeof published !== "string" &&
    own.app === published.app &&
    own.env === published.env;
  if (same) {
    return {
      ...base,
      label:
        "The page's own app-urls list and app-urls.json pick the same environment",
      status: "pass",
      evidence,
    };
  }
  const fix =
    input.page.mode === "injected"
      ? "In 4.x Admin, choose “Rebuild & Push” (offered after an application's URLs change; it rewrites the injected hook's app-urls), or replace the page's injected hook with the current one from Admin; do not edit the hook by hand."
      : "In 4.x Admin, choose “Rebuild & Push” (offered after an application's URLs change), then make sure users get the new Apty Client: the installed package still carries the old environment URLs.";
  if (own === "none" || own === "invalid") {
    return {
      ...base,
      label:
        own === "invalid"
          ? `${where === "the page's injected hook" ? "The injected hook's" : "The installed Client's"} app-urls has a URL pattern that stops the player's search`
          : `${where === "the page's injected hook" ? "The injected hook" : "The installed Client"} carries old environment URLs, which do not match this page`,
      status: "fail",
      reason: `The 4.x player matches the page against ${where}'s own app-urls before app-urls.json. That copy gives ${text(own)} here, while app-urls.json gives ${text(published)}, so nothing loads on this page.`,
      fix,
      evidence,
    };
  }
  if (published === "none" || published === "invalid") {
    return {
      ...base,
      label:
        "The page's own app-urls list matches this page; app-urls.json does not",
      status: "info",
      reason: `The 4.x player uses ${where}'s copy, which matches ${text(own)}. The published app-urls.json no longer matches this page, so the next Rebuild would drop it.`,
      evidence,
    };
  }
  return {
    ...base,
    label:
      "The page's own app-urls list picks another environment than app-urls.json",
    status: "fail",
    reason: `The 4.x player uses ${where}'s copy and picks ${text(own)}, while app-urls.json picks ${text(published)}: users here get the other environment's content.`,
    fix,
    evidence,
  };
}

/** The highest layer the 4.x player adds to its base z-index (constants.ts ZINDEX_INCREASE, LEVEL7). */
const TOP_LAYER = 7;
const MAX_Z = 2147483647;

/**
 * ADM4-05: Admin's Max Z-Index (`customConfig.zindex`). When truthy the 4.x
 * player uses it as the base of every layer instead of the page's highest
 * z-index, and stops scanning the page (zindex.selectors.ts:24-34,
 * zindex.enroll.ts:16-21).
 */
function zIndexFinding(input: Load4xInput): Finding | undefined {
  const appData = jsonOf(input.evidence, "app-data.json");
  const zindex = (
    (isRec(appData) ? (appData.config as Rec | undefined) : undefined)
      ?.customConfig as Rec | undefined
  )?.zindex;
  if (typeof zindex !== "number" || zindex === 0) return undefined;
  const base = {
    ruleId: "LD4-ADM4-05" as RuleId,
    condition: "ADM4-05",
    group: "Widget" as CheckGroup,
    subject: "zindex",
    evidence: [`app-data.json: config.customConfig.zindex = ${zindex}`],
  };
  const release = clientVersionOf4x(input.evidence, input.page);
  const applied = changedIn4x(release, IGNORE_DOM_FROM);
  const missed = `before Client ${IGNORE_DOM_FROM} the player in the top page starts listening for this setting after it was sent, so it likely keeps using the page's own highest z-index`;
  const applies =
    applied === "after"
      ? ""
      : applied === "before"
        ? ` But ${missed} (this page runs ${release}).`
        : ` This depends on the Client version${unknownRelease4x(release)}: ${missed}.`;
  const fix =
    "In 4.x Admin, Manage Application → General Settings → Customize → Advanced Options → Max Z-Index, set a value just above the application's highest overlay (and below 2147483640), publish and reload.";
  if (zindex < 0) {
    return {
      ...base,
      ...asksClient(applied, release, input.page.mode),
      label: "Max Z-Index is negative",
      ...(applied === "after"
        ? { status: "fail" as const }
        : { status: "unknown" as const, candidate: true }),
      reason: `Max Z-Index is ${zindex}, so the 4.x player places its widget, balloons and messages below the page: they can be hidden behind it.${applies}`,
      fix,
    };
  }
  if (zindex + TOP_LAYER > MAX_Z) {
    return {
      ...base,
      label: "Max Z-Index is too close to the browser's limit",
      status: "unknown",
      candidate: true,
      reason: `Max Z-Index is ${zindex}; the 4.x player stacks its layers up to ${TOP_LAYER} above it, and the browser caps z-index at ${MAX_Z}, so its balloons, messages and widget share one level and can cover each other.${applies}`,
      fix,
    };
  }
  return {
    ...base,
    label: `Max Z-Index set to ${zindex}`,
    ...(applied === "before"
      ? {
          status: "unknown" as const,
          candidate: true,
          fix: `Move to Client ${IGNORE_DOM_FROM} or later if the application covers Apty.`,
        }
      : { status: "pass" as const }),
    reason: `The 4.x player stacks its layers on this value instead of the page's highest z-index.${applies}`,
  };
}

function baseTagFinding(input: Load4xInput): Finding | undefined {
  const appData = jsonOf(input.evidence, "app-data.json");
  const baseTag = text(
    (
      (isRec(appData) ? (appData.config as Rec | undefined) : undefined)
        ?.customConfig as Rec | undefined
    )?.baseTag,
  );
  if (!baseTag) return undefined;
  const injected = input.page.mode === "injected";
  const present = input.page.baseTagPresent;
  // index.tsx:183-191: the container is attached only inside the first
  // <baseTag>; without one it stays detached, and so does everything it
  // renders (F4-81).
  if (present === true) {
    return {
      ruleId: "LD4-P4-13",
      condition: "P4-13",
      group: "Widget",
      label: `Base tag <${baseTag}> is on the page`,
      status: "pass",
      source: "page",
      subject: baseTag,
    };
  }
  if (present === false) {
    return {
      ruleId: injected ? "LD4-F4-81" : "LD4-P4-13",
      condition: injected ? "F4-81" : "P4-13",
      group: "Widget",
      label: `Base tag <${baseTag}> is not on the page`,
      status: injected ? "unknown" : "fail",
      candidate: injected,
      source: "page",
      reason: injected
        ? `app-data.json names the base tag <${baseTag}>, which is not on this page; in injected mode the player likely fails to attach and shows nothing (read from code, not confirmed).`
        : `app-data.json names the base tag <${baseTag}>, which is not on this page, so the 4.x player never attaches its container: no widget, balloon or error message can show.`,
      fix: "In 4.x Admin, set the application's base tag to an element this page has (or clear it), publish and reload.",
      evidence: [`app-data.json: config.customConfig.baseTag = ${baseTag}`],
      subject: baseTag,
    };
  }
  return {
    ruleId: "LD4-P4-13",
    condition: "P4-13",
    group: "Widget",
    label: `Base tag <${baseTag}>: not read from the page`,
    status: "unknown",
    reason: "Whether the page has this element was not read.",
    evidence: [`app-data.json: config.customConfig.baseTag = ${baseTag}`],
    subject: baseTag,
  };
}

/**
 * P4-14 (`index.tsx:143-165`): the player hides the container when
 * `restrictURLs.find(matches)` is truthy, so the first matching entry
 * decides; an invalid one is skipped, and an empty one matches every page
 * but is falsy, so when it is the first match nothing is restricted.
 */
function restrictFinding(input: Load4xInput): Finding | undefined {
  const patterns = restrictPatterns4x(input);
  if (patterns.length === 0) return undefined;
  const url = input.page.url;
  const base = {
    ruleId: "LD4-P4-14" as RuleId,
    condition: "P4-14",
    group: "Widget" as CheckGroup,
    subject: "restrictURLs",
  };
  if (!url) {
    return {
      ...base,
      label: "Restricted URLs: page address not read",
      status: "unknown",
    };
  }
  const outcomes = patterns.map((p) => ({
    p,
    o: p === "" ? ("match" as const) : regexOutcomeOf(input.evidence, p, url),
  }));
  const first = outcomes.findIndex((x) => x.o === "match");
  const hit = outcomes[first];
  if (hit && hit.p !== "") {
    return {
      ...base,
      label: "This page is a restricted URL",
      status: "fail",
      reason: `app-data.json's restricted URL "${hit.p}" matches this page, so the 4.x player hides its container: no widget and no flow balloon here.`,
      fix: "In 4.x Admin, remove or narrow the restricted URL, publish and reload.",
      evidence: [`app-data.json: restrictURLs contains ${hit.p}`],
    };
  }
  const open = outcomes
    .slice(0, hit ? first : outcomes.length)
    .filter((x) => x.o === "timeout" || x.o === "unavailable");
  if (open.length > 0) {
    return {
      ...base,
      label: "Restricted URLs: not all could be evaluated",
      status: "unknown",
      reason: `${open.length} restricted URL pattern(s) could not be evaluated as regular expressions here.`,
    };
  }
  const evidence = [
    ...(outcomes.some((x) => x.o === "invalid")
      ? ["an invalid pattern is skipped by the player"]
      : []),
    ...(hit
      ? [
          "an empty restricted URL is the first to match; the player reads it as no match, so later entries never restrict",
        ]
      : []),
  ];
  return {
    ...base,
    label: "No restricted URL matches this page",
    status: "pass",
    ...(evidence.length > 0 ? { evidence } : {}),
  };
}

function restrictPatterns4x(input: Load4xInput): string[] {
  const appData = jsonOf(input.evidence, "app-data.json");
  return (
    isRec(appData) && Array.isArray(appData.restrictURLs)
      ? appData.restrictURLs
      : []
  ).filter((p): p is string => typeof p === "string");
}

/** P4-14: Admin takes the entries as regular expressions, so a wildcard-looking `*` is not one. */
function restrictGlobFinding(input: Load4xInput): Finding | undefined {
  const globs = restrictPatterns4x(input).filter((p) => /^\*|\/\*/.test(p));
  if (globs.length === 0) return undefined;
  return {
    ruleId: "LD4-P4-14",
    condition: "P4-14",
    group: "Widget",
    subject: "restrictURLs-wildcard",
    label: "Restricted URLs: a pattern looks like a wildcard",
    status: "info",
    reason: `The 4.x player reads each restricted URL as a regular expression, where "*" repeats the character before it: ${globs.map((p) => `"${p}"`).join(", ")} ${globs.length === 1 ? "does" : "do"} not work as a wildcard (one that starts with "*" is invalid and skipped; "https://*.example.com" never matches a subdomain). Use ".*" for any text.`,
    evidence: globs.map((p) => `app-data.json: restrictURLs contains ${p}`),
  };
}

function oneXFinding(input: Load4xInput): Finding | undefined {
  if (input.page.mode !== "extension") return undefined;
  // main.bootstrap.ts:432-447: with IS_APTY_ONE_X the player boots with no widget.
  const oneX = input.page.oneX;
  return {
    ruleId: "LD4-P4-02",
    condition: "P4-02",
    group: "Widget",
    label:
      oneX === true
        ? "OneX mode: the widget is not rendered"
        : oneX === false
          ? "Not in OneX mode"
          : "OneX mode: not readable",
    status: oneX === true ? "fail" : oneX === false ? "pass" : "unknown",
    ...(oneX === true
      ? {
          reason:
            "The Client is in OneX mode (IS_APTY_ONE_X), so the 4.x player starts with no widget.",
          fix: "Turn OneX mode off for this browser if the widget should show.",
        }
      : oneX === undefined
        ? {
            reason:
              "Only the Apty Client can read chrome.storage IS_APTY_ONE_X.",
          }
        : {}),
    subject: "onex",
  };
}

/**
 * The matched environment's hostedContentUrl, env keys in the player's text
 * order. The player walks the Client's own app-urls list first and
 * app-urls.json only when it is empty (main.bootstrap.ts:141, 276-285).
 */
export function hostedContentUrlOf(
  evidence: GroupInputBase["evidence"],
  pageUrl: string,
  embedded?: unknown,
): string | undefined {
  const apps =
    Array.isArray(embedded) && embedded.length > 0
      ? embedded
      : jsonOf(evidence, "app-urls.json");
  for (const app of records(apps)) {
    const envs = isRec(app.environments) ? app.environments : {};
    for (const id of textOrder(Object.keys(envs))) {
      const env = envs[id];
      const pattern = isRec(env) ? text(env.url) : undefined;
      if (pattern && wildcardMatches(pattern, pageUrl)) {
        return isRec(env) ? text(env.hostedContentUrl) : undefined;
      }
    }
  }
  return undefined;
}

/**
 * P4-05: the tenant's selfHosted flag skips the system config, user file,
 * activities and session tracking (main.bootstrap.ts:220-222), but content
 * moves to the environment's hostedContentUrl only for a self-hosted Client
 * build (`config.isSelfHosted`, main.bootstrap.ts:139-150).
 */
function selfHostedFinding(input: Load4xInput): Finding {
  const base = {
    ruleId: "LD4-P4-05" as RuleId,
    condition: "P4-05",
    group: "Load" as CheckGroup,
    subject: "self-hosted",
  };
  const client = input.page.selfHosted;
  if (client === false) {
    return {
      ...base,
      label: "SelfHosted flag on, but this Client is not a self-hosted build",
      status: "unknown",
      candidate: true,
      reason:
        "The tenant's SelfHosted feature flag is on while this Apty Client is a regular build, so content still comes from Apty's CDN but the 4.x player skips the system config, the user file, activities and session tracking.",
      fix: "If this tenant is not self-hosted, ask Apty to turn the SelfHosted feature flag off (it is not an Admin setting), then reload.",
      evidence: [
        "feature-flag.json: selfHosted on",
        "Apty Client config: isSelfHosted false",
      ],
    };
  }
  if (client === true) {
    const hosted = input.page.url
      ? hostedContentUrlOf(
          input.evidence,
          input.page.url,
          input.page.embeddedAppUrls,
        )
      : undefined;
    return {
      ...base,
      label: hosted
        ? `Self-hosted: content comes from ${hosted}`
        : "Self-hosted: content comes from the Client's own content URL",
      status: "info",
    };
  }
  return {
    ...base,
    label:
      "SelfHosted flag on; whether this Client is a self-hosted build was not read",
    status: "info",
  };
}

function selfHostedFindings(input: Load4xInput): Finding[] {
  if (!flagOn(jsonOf(input.evidence, "feature-flag.json"), "selfHosted")) {
    return [];
  }
  return [
    selfHostedFinding(input),
    {
      ruleId: "LD4-P4-04",
      condition: "P4-04",
      group: "Load",
      label: "Self-hosted test extension: not checked",
      status: "unknown",
      // D-19: the Client asks chrome.management, which its manifest does not
      // grant, so the lookup gives null (extension-management.helpers.ts:1-14,
      // manifest.json:13@bbb4cbc): inferred, so a candidate.
      candidate: true,
      reason:
        "If the self-hosted configuration names a test extension that is enabled in this browser, the 4.x player does not load; the Agent cannot see the browser's extensions without asking. This check likely never stops the player: the Client lacks the management permission it needs to see other extensions.",
      subject: "test-extension",
    },
  ];
}

/** G4-01, F4-07 (`tool-list.selectors.ts:50-60`, `tool-list.component.tsx:116-119`). */
function publishingFinding(input: Load4xInput): Finding | undefined {
  const flags = fileOf(input.evidence, "feature-flag.json");
  if (flags.status !== "ok") return undefined;
  const on = flagOn(flags.json, "publishingSystem");
  return {
    ruleId: "LD4-G4-01",
    condition: "G4-01",
    group: "Widget",
    label: on ? "Publishing is on" : "Publishing is off: no flow is listed",
    status: on ? "pass" : "fail",
    ...(on
      ? {}
      : {
          reason:
            "This tenant's publishing flag is off, so the 4.x widget list drops every flow (they are listed without a visibility result). flow.json still drives auto-trigger, permalinks and launchers.",
          fix: "Turn the tenant's publishing system flag on (or publish through the legacy server), then reload.",
          evidence: ["feature-flag.json: publishingSystem off"],
        }),
    subject: "publishing",
  };
}

/** P4-17 (`banner.component.tsx:140-150,195-207`). */
function noContentFinding(input: Load4xInput): Finding | undefined {
  if (
    !flagOn(
      jsonOf(input.evidence, "feature-flag.json"),
      "hideAptyWidgetWhenNoContent",
    )
  ) {
    return undefined;
  }
  const flows = fileOf(input.evidence, "flow.json");
  const empty =
    flows.status === "empty" ||
    (flows.status === "ok" && records(flows.json).length === 0);
  return {
    ruleId: "LD4-P4-17",
    condition: "P4-17",
    group: "Widget",
    label: empty
      ? "No flows: the widget may hide itself"
      : "Hide-when-no-content is on, and there are flows",
    status: empty ? "unknown" : "pass",
    candidate: empty,
    ...(empty
      ? {
          reason:
            "The hide-the-widget-when-there-is-no-content flag is on and flow.json lists no flow; unless knowledge content is listed, the widget icon is hidden.",
          fix: "Publish content to this environment, or turn the flag off.",
          evidence: [
            "feature-flag.json: hideAptyWidgetWhenNoContent on",
            "flow.json: 0 flows",
          ],
        }
      : {}),
    subject: "no-content",
  };
}

/** P4-16 / F4-65 and F4-64: a segment-hidden widget hides the balloons and stops the DOM checks. */
function hiddenWidgetFindings(
  input: Load4xInput,
  widget: GateResult["status"] | undefined,
): Finding[] {
  const playing = input.symptoms.some((s) =>
    ["S-AUTO", "S-LAUNCH", "S-STEP"].includes(s),
  );
  if (!playing || (widget !== "fail" && widget !== "unknown")) return [];
  const hidden = widget === "fail";
  const findings: Finding[] = [
    {
      ruleId: "LD4-F4-65",
      condition: "F4-65",
      group: "Widget",
      label: "Hidden widget stops the player's page checks",
      status: hidden ? "fail" : "unknown",
      candidate: !hidden,
      reason: `While the widget is ${hidden ? "" : "possibly "}hidden for this user, the 4.x player stops reacting to page changes: the user ID is not read, rules are not re-run, and steps and frames are not re-checked, so flows do not auto-start and milestone steps never show.`,
      fix: "Show the widget to this user (widget display settings in 4.x Admin), publish and reload.",
      subject: "dom-changed",
      cardPageId: WIDGET_MISSING_EVERYWHERE,
    },
  ];
  if (input.page.mode !== "injected") {
    findings.push({
      ruleId: "LD4-F4-64",
      condition: "F4-64",
      group: "Widget",
      label: "Hidden widget hides balloons and error messages",
      status: hidden ? "fail" : "unknown",
      candidate: !hidden,
      reason:
        "In extension mode the flow's balloons, the error message and launchers render inside the widget's root, which is hidden with the widget.",
      fix: "Show the widget to this user, publish and reload.",
      subject: "player-root",
      cardPageId: WIDGET_MISSING_EVERYWHERE,
    });
  }
  return findings;
}

function localeFinding(input: Load4xInput): Finding {
  const locale = pickLocale4x(
    jsonOf(input.evidence, "langs.json"),
    jsonOf(input.evidence, "app-data.json"),
    input.page,
  );
  return {
    ruleId: "LD4-G4-04",
    condition: "G4-04",
    group: "Context",
    label: locale
      ? `Language: ${locale.code ?? locale.id} (locale ${locale.id}, ${LOCALE_BY[locale.by]})`
      : "Language: not decided from the page",
    status: locale ? "info" : "unknown",
    source: "page",
    subject: "locale",
  };
}

const LOCALE_BY = {
  stored: "chosen in the player",
  playerDefault: "the application's player default",
  language: "the page's language",
  default: "the default locale",
  first: "the first locale",
} as const;

/** The locale the 4.x player uses here, for the flow-name rows. */
export const locale4x = (input: Load4xInput) =>
  pickLocale4x(
    jsonOf(input.evidence, "langs.json"),
    jsonOf(input.evidence, "app-data.json"),
    input.page,
  );

function infoFindings(input: Load4xInput): Finding[] {
  const out: Finding[] = [
    {
      ruleId: "LD4-P4-01",
      condition: "P4-01",
      group: "Load",
      label:
        "The 4.x player starts only in the top window (or the injected main frame)",
      status: "info",
      subject: "top-window",
    },
    {
      ruleId: "LD4-F4-80",
      condition: "F4-80",
      group: "Load",
      label: "Start-up waits not visible to the Agent",
      status: "unknown",
      reason:
        "The player's start waits on its background's reply and, in a popup, on the opener window; neither can be read from outside.",
      subject: "resolver",
    },
    consoleFinding(input),
  ];
  if (input.symptoms.includes("S-STEP")) {
    out.push({
      ruleId: "LD4-P4-18",
      condition: "P4-18",
      group: "Platform",
      label: "Frames the player skips",
      status: "info",
      reason:
        "The player runs only in visible same-origin child frames, skipping editor frames (cke_wysiwyg_frame), ignored classes and sources, and zero-size frames.",
      subject: "ignored-frames",
    });
  }
  return out;
}

/** D-01 / SCR-13 from the page facts; `segment-js.js` is not in the 4.x catalogue yet, so it reads as unread. */
function freezeFinding(
  input: Load4xInput,
  w4x: Finding[],
): Finding | undefined {
  const page = input.page;
  if (!page?.playerRoot || page.mode === "injected") return undefined;
  const file = fileOf(input.evidence, "segment-js.js");
  return segmentJsFreezeFinding({
    matchesApp: w4x.some((f) => f.ruleId === "W4X-02" && f.status === "pass"),
    injected: false,
    playerRoot: page.playerRoot,
    windowVarJs: page.windowVarJs === true,
    ssoGated: ssoGated(input.evidence),
    segmentJs:
      file.status === "ok"
        ? { status: "ok", source: file.text ?? "" }
        : file.status === "empty"
          ? { status: "empty" }
          : file.status === "http_error" && file.httpStatus === 404
            ? { status: "missing" }
            : { status: "unread" },
    ...(page.cspBlocksEval !== undefined
      ? { cspBlocksEval: page.cspBlocksEval }
      : {}),
  });
}

const SILENT_CONSOLE =
  "start-up, file, segment, link and validation errors never reach the console in production";
const LOG_SWITCH = `run localStorage.setItem("apty_player_logs", "true") and localStorage.setItem("apty_player_logs_console", "all") in the page's Console, reload, and look for lines that start with [Apty Player Logs]. While they are on the player also sends these logs to Apty's analytics, so remove both keys afterwards`;

/**
 * D-15: `letzConsole` prints only in development builds
 * (letzconsole.ts:1-5, main.bootstrap.ts:247-249@bbb4cbc). From 4.29.12 the
 * player also has production logs, off until two storage keys are set
 * (rc-4.29.12 `logger.constants.ts:4-5,16`; `diagnostic-logger/src/activation.ts:21-54`),
 * in Extension mode only (`logger.ts:41`).
 */
function consoleFinding(input: Load4xInput): Finding {
  const release = clientVersionOf4x(input.evidence, input.page);
  const injected = input.page.mode === "injected";
  const logs = injected ? "before" : changedIn4x(release, PROD_LOGS_FROM);
  // A row prints its reason only, so the steps are in it.
  const steps =
    logs === "before"
      ? ""
      : ` ${logs === "after" ? "To" : `On ${PROD_LOGS_FROM} or later, to`} see them, ${LOG_SWITCH}.`;
  return {
    ruleId: "LD4-D-15",
    condition: "D-15",
    group: "Platform",
    label: "A clean console proves nothing for the 4.x player",
    status: "unknown",
    reason: `${
      logs === "before"
        ? `The 4.x player logs only in development builds, so ${SILENT_CONSOLE} (${injected ? "Injected mode has no production logs in any version" : `this page runs ${release}`}).`
        : logs === "after"
          ? `This page runs ${release}, whose production logs are off until they are switched on.`
          : `This depends on the Client version${unknownRelease4x(release)}: before ${PROD_LOGS_FROM}, ${SILENT_CONSOLE}; from ${PROD_LOGS_FROM} the player has production logs that are off until they are switched on.`
    }${steps}`,
    subject: "console",
  };
}

/** @internal */
export function runLoad4x(input: Load4xInput): GroupOutput {
  const wanted = new Set(groupsForVersion(input.symptoms, V));
  const { findings: w4x, widgetHidden } = w4xFindings(input);
  const all: Finding[] = [
    localeFinding(input),
    ...infoFindings(input),
    ...w4x,
    ...[
      envOrderFinding(input),
      flagsFinding(input),
      partialFlagsFinding(input),
      freezeFinding(input, w4x),
      ssoFinding(input),
      oneXFinding(input),
      embeddedUrlsFinding(input),
      frameCoverageFinding({
        version: "4.x",
        evidence: input.evidence,
        mode: input.page.mode,
        frameUrls: input.page.frameUrls,
        symptoms: input.symptoms,
        onPath: (url) =>
          (input.page.frames ?? []).some(
            (frame) =>
              frame.url === url &&
              Object.values(frame.onPath ?? {}).includes(true),
          ),
      }),
      baseTagFinding(input),
      zIndexFinding(input),
      restrictFinding(input),
      restrictGlobFinding(input),
      input.symptoms.includes("S-LIST") ? publishingFinding(input) : undefined,
      noContentFinding(input),
    ].filter((f): f is Finding => f !== undefined),
    ...selfHostedFindings(input),
    ...hiddenWidgetFindings(input, widgetHidden),
  ];
  return collect(
    V,
    all
      .filter((f) => wanted.has(f.group))
      .map((f) => ({ ...f, cardPageId: f.cardPageId ?? card4x(f.ruleId) })),
  );
}

const LOAD_FILES_4X = [
  "feature-flag.json",
  "tenant-config.json",
  "app-urls.json",
  "app-data.json",
  "langs.json",
  "segments.json",
  // D-01: read as text, so a published script with a blocking CSP confirms the freeze.
  "segment-js.js",
];

export const load4x: CheckGroupPack<Load4xInput> = {
  id: "load-4x",
  version: V,
  groups: ["Context", "Platform", "Load", "Widget"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" &&
    groupsForVersion([symptom], V).some((g) => g === "Load" || g === "Widget")
      ? [...LOAD_FILES_4X, ...(symptom === "S-LIST" ? ["flow.json"] : [])]
      : version === "4.x" && symptom === "S-PAGE"
        ? // ADM4-01: the URLs the Client is built from.
          ["feature-flag.json", "app-urls.json", "app-data.json"]
        : [],
  run: runLoad4x,
};
