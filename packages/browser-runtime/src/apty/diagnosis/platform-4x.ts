/**
 * WP17 platform rows for the 4.x symptoms (Block B-4), apty-assist
 * `player3.0/` @bbb4cbc:
 *
 * - D-17: with the Client's OneX key set, no player starts until the OneX
 *   app sends `startAptyPlayer` (`src/main.bootstrap.ts:432-454`).
 * - D-18: the Firefox manifest has no `storage` permission, but the
 *   Extension-mode player reads chrome.storage before it starts
 *   (`src/manifests/manifest-firefox.json:12-19`, `src/main.bootstrap.ts:432-454`).
 * - D-20: a self-hosted Client's content host comes from the environment's
 *   `hostedContentUrl` (`src/main.bootstrap.ts:139-149`); the background may
 *   fetch only `*.apty.io` and `localhost` without CORS
 *   (`src/manifests/manifest.json:12`), and a failed fetch silently gives
 *   empty content (`src/api/http.ts:249-276`).
 * - D-21: the `selfHosted` flag turns off the user file, activities, the
 *   session tracker and systemConfig
 *   (`src/components/app/user-identification/user-identification.effects.ts:412-423`,
 *   `src/components/tools-ui/activities/activities.effects.ts:110-117`,
 *   `src/services/services.bootstrap.ts:88-90`, `src/main.bootstrap.ts:220-222`).
 * - D-22: the injected loader writes an inline `<script>` into its frame
 *   (`src/inject/elements.ts:45-53`).
 * - LD4-CSP-01: Trusted Types, read in `csp-rows.ts`.
 * - D-23: the injected config is cached for 1 h in `localStorage.apty_config`
 *   (`src/inject/config.ts:29-34,96-121`).
 * - D-24: `data-self-hosted` and `data-reg-exp-url` are read with
 *   `Boolean(getAttribute(...))` (`src/shared/helpers/injected.helpers.ts:354-355`).
 * - D-25: the version-control snippet picks `clientVersion` itself
 *   (`src/inject-template.js:136-148,162-169`).
 * - D-26: a 401 answer is passed on as the file's content
 *   (`src/background-scripts/send-request.ts:77-110`, `src/api/http.ts:278-284`).
 *   The widget SSO Lambda asks every tenant for the `apty_client_token`
 *   cookie (`widget-authentication-lambda/src/services/tenant-config-service.ts:173-181`,
 *   `src/utils/env.ts:6`), so a 401 to the Agent, which sends no cookies,
 *   says nothing of the player's read whatever the SSO flags say.
 * - D-27: widget SSO tries 5 times, 60 s apart, before the player starts
 *   (`src/shared/helpers/sso.helpers.ts:18-19,84-101`, `src/main.bootstrap.ts:186-197`).
 * - D-04: `application_data` segment keys come from the application's own
 *   session, typed by app-data's `appTypeCode` or guessed from the page
 *   (`src/components/tools-ui/segments/segments.effects.ts:49-68`,
 *   `src/gazer/effects/segmentation/effects.ts:17-36`,
 *   `src/gazer/segmentation/config.helpers.ts:7-33`,
 *   `src/components/app/app.selectors.ts:38-40,62-68`).
 * - D-06: a rule's `windowPool` keys are asked of window.var.js and awaited
 *   with no timeout (`src/services/rule-engine.service.ts:275-311`,
 *   `src/services/rules-context-builder.service.ts:135-148,244-268`).
 * - D-30: the most-used and favourite sections, each behind its flag
 *   (`src/components/app/group-content/group-content.effects.ts:26-37`,
 *   `src/components/player-ui/body/content/tool-list/tool-list.selectors.ts:102-107`).
 * - D-31: search from 2 characters; with publishing on, a keyword is kept only
 *   with a name in the current locale (`src/shared/helpers/searchHelper.ts:92-118`,
 *   `src/components/app/keywords/keywords.selector.ts:7-21`,
 *   `src/components/app/keywords/keywords.effects.ts:16-27`).
 * - D-37: the shadow-root fallback runs in Injected mode only; dynamic element
 *   search has its own flag (`src/shared/helpers/element-identification.helpers.ts:123-128,254-287`;
 *   `ISOLATION_BUNDLE` is false in `config/webpack/chrome/chrome.common.js:8`
 *   and true in `config/webpack/injected/injected.common.js:8`).
 * - D-39: DetectLocaleOnDomChange, InvokeStepAfterFramesUpdate,
 *   DomChangeDebounce and WfAutoScrollBehaviour
 *   (`src/components/app/locales/locales.effects.ts:150-157`,
 *   `src/components/tools-ui/frames/frames.effects.ts:233-246`,
 *   `src/components/app/app.effects.ts:92-99`,
 *   `src/components/tools-ui/play-flow/play-flow.effects.ts:637-644`,
 *   `src/services/play-flow.service.ts:105-119`).
 */

import {
  ANY_HOST_FROM,
  ANY_HOST_OPTIONAL_FROM,
  type AptyVersion,
  type CheckGroup,
  changedIn4x,
  groupsForVersion,
  IGNORE_DOM_FROM,
  mayHaveWidgetSso,
  NONCE_FROM,
  type SymptomId,
  WINDOW_VARIABLES_FROM,
} from "@apty/agent-core";
import { card4x } from "./cards-4x.js";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { flowNames, resolveFlows } from "./content-not-visible-4x.js";
import { trustedTypes4xFinding } from "./csp-rows.js";
import { ignoreDomFindings4x } from "./ignore-dom.js";
import { hostedContentUrlOf, ssoGated } from "./load-4x.js";
import { isRec, jsonOf, type Rec, records, text } from "./pack-kit.js";
import {
  asksClient,
  clientVersionOf4x,
  type PageFacts4x,
  pickLocale4x,
  unknownRelease4x,
} from "./page-facts-4x.js";
import { openUnlessFlagsRead, publishing4x } from "./publishing-4x.js";
import { regexOutcomeOf, snippetPattern } from "./regex-outcomes.js";
import type { RuleId } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

interface Platform4xInput extends GroupInputBase {
  page: PageFacts4x;
}

const V: AptyVersion = "4.x";

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

const flags = (input: Platform4xInput) =>
  jsonOf(input.evidence, "feature-flag.json");

const clientOf = (input: Platform4xInput) => ({
  release: clientVersionOf4x(input.evidence, input.page),
  mode: input.page.mode,
});

const playerOnPage = (page: PageFacts4x) =>
  page.playerRoot === "rendered" || page.playerRoot === "isolated";

function oneXRow(page: PageFacts4x): Finding | undefined {
  if (page.mode !== "extension" || playerOnPage(page)) return undefined;
  return {
    ...row("LD4-D-17", "D-17", "Platform", "onex-start"),
    label: "OneX mode: whether the player waits for the OneX app is not known",
    status: "unknown",
    reason:
      "When the Client is in OneX mode, no 4.x player starts until the OneX app sends it startAptyPlayer. Only the Apty Client can read that setting, and no player is on this page.",
  };
}

function firefoxRow(page: PageFacts4x): Finding | undefined {
  if (page.firefox !== true || page.mode === "injected") return undefined;
  return {
    ...row("LD4-D-18", "D-18", "Platform", "firefox"),
    label: "Firefox: the 4.x Client likely starts no player",
    status: "fail",
    reason:
      "The 4.x Client's Firefox manifest has no storage permission, yet the player reads the extension's storage before it starts and stops when that fails. Read from code, NOT VERIFIED in Firefox.",
    fix: "Use the Apty Client in Chrome or Edge for this application.",
  };
}

/** `https://*.apty.io/*`, `http://*.apty.io/*` and `http://localhost/*` (manifest.json:12). */
const inHostPermissions = (url: URL) =>
  ((url.protocol === "https:" || url.protocol === "http:") &&
    (url.hostname === "apty.io" || url.hostname.endsWith(".apty.io"))) ||
  (url.protocol === "http:" && url.hostname === "localhost");

/** The first matching environment's `hostedContentUrl`, in the player's order (P4-05, P4-06). */
function hostedContentRow(input: Platform4xInput): Finding | undefined {
  const page = input.page;
  // main.bootstrap.ts:139-150: content moves to hostedContentUrl only for a self-hosted Client build.
  const selfHosted = page.selfHosted === true;
  if (page.mode !== "extension" || !selfHosted || !page.url) return undefined;
  const embedded =
    Array.isArray(page.embeddedAppUrls) && page.embeddedAppUrls.length > 0;
  const hosted = hostedContentUrlOf(
    input.evidence,
    page.url,
    page.embeddedAppUrls,
  );
  const published = embedded
    ? hostedContentUrlOf(input.evidence, page.url)
    : hosted;
  let url: URL;
  try {
    url = new URL(hosted ?? "");
  } catch {
    return undefined;
  }
  const host = url.protocol === "https:" ? url.host : `${url.host} over HTTP`;
  const base = {
    ...row("LD4-D-20", "D-20", "Platform", "hosted-content"),
    // ADM4-02: the Client matches its own app-urls list before app-urls.json.
    evidence: [
      `${embedded ? "The installed Apty Client's own app-urls list" : "app-urls.json"}: hostedContentUrl ${host}`,
      ...(published === hosted
        ? []
        : [
            `app-urls.json has ${published ? `hostedContentUrl ${published}` : "no hostedContentUrl"} for this page; the Client uses its own list until a Rebuild`,
          ]),
    ],
  };
  const { release, mode } = clientOf(input);
  const anyHost = changedIn4x(release, ANY_HOST_FROM);
  const optional = changedIn4x(release, ANY_HOST_OPTIONAL_FROM);
  if (
    inHostPermissions(url) ||
    (anyHost === "after" && optional === "before")
  ) {
    return {
      ...base,
      label: `The self-hosted content host ${host} is one the Client may fetch`,
      status: "pass",
    };
  }
  if (anyHost !== "before") {
    return {
      ...base,
      ...asksClient(anyHost, release, mode),
      label: `The Client may need CORS from the self-hosted content host ${host}`,
      status: "unknown",
      candidate: true,
      reason: `${
        anyHost === "after"
          ? `This page runs ${release}. From Client ${ANY_HOST_OPTIONAL_FROM} access to every site is a permission the browser grants separately, and the Agent cannot read whether this Client has it`
          : `This depends on the Client version${unknownRelease4x(release)}: from ${ANY_HOST_FROM} up to ${ANY_HOST_OPTIONAL_FROM} the Client may fetch any host, before that only *.apty.io and localhost, and from ${ANY_HOST_OPTIONAL_FROM} any host only once that access is granted`
      }. Without it, every content file from ${host} needs CORS headers for the Client extension, and a refused fetch silently gives empty content.`,
      fix: `Have ${url.host} allow the Apty Client extension with CORS, or grant the Client access to all sites, then reload.`,
    };
  }
  return {
    ...base,
    label: `The Client needs CORS from the self-hosted content host ${host}`,
    status: "fail",
    reason: `The 4.x Client's background may fetch only *.apty.io and localhost without CORS. This environment's content comes from ${host}, so every content file needs CORS headers for the Client extension; a refused fetch silently gives empty content, with no error shown.`,
    fix: `Have ${url.host} allow the Apty Client extension with CORS, then reload.`,
  };
}

function selfHostedOffRow(input: Platform4xInput): Finding | undefined {
  if (!flagOn(flags(input), "selfHosted")) return undefined;
  return {
    ...row("LD4-D-21", "D-21", "Platform", "self-hosted-off"),
    label:
      "Self-hosted: no user file, activities, session tracking or system config",
    status: "info",
    reason:
      "With the self-hosted flag the 4.x player loads no user file (no completions or favourites saved there), logs no activities, starts no session tracker and reads no systemConfig.",
  };
}

/**
 * D-22: from NONCE_FROM the loader's inline script carries the page's nonce
 * (`__APTY_CSP_CONFIG__`), so a policy with no 'unsafe-inline' may still let
 * it run.
 */
function loaderCspRow(input: Platform4xInput): Finding | undefined {
  const page = input.page;
  if (page.mode !== "injected") return undefined;
  const { release } = clientOf(input);
  const nonce = changedIn4x(release, NONCE_FROM);
  const inline = page.cspAllows?.inlineScript;
  const base = row("LD4-D-22", "D-22", "Load", "loader-csp");
  if (inline === true) {
    return {
      ...base,
      label: "The page CSP allows the injected loader's inline script",
      status: "pass",
    };
  }
  if (playerOnPage(page)) return undefined;
  if (inline === false && nonce !== "before") {
    return {
      ...base,
      label:
        "The page CSP blocks the injected loader's inline script unless the page gives it a nonce",
      status: "unknown",
      candidate: true,
      reason: `This page's Content-Security-Policy allows no plain inline script, and no player is on the page. ${nonce === "after" ? `The loader of Client ${release}` : `From Client ${NONCE_FROM} (the version here${release ? `, ${release}, was not checked for this` : " is not known"}) the loader`} puts the nonce from window.__APTY_CSP_CONFIG__.nonce on its inline script, so it runs only if the page sets that to the nonce in its policy. The Agent does not read that value.`,
      fix: `Have the application set window.__APTY_CSP_CONFIG__ = { nonce: "<the page's CSP nonce>" } before the Apty snippet, with Client ${NONCE_FROM} or later; or allow 'unsafe-inline' in script-src, or use the Apty Client extension.`,
    };
  }
  if (inline === false) {
    return {
      ...base,
      label: "The page CSP blocks the injected loader's inline script",
      status: "fail",
      reason:
        "The injected 4.x loader writes an inline script into its own frame before the player's bundle. This page's Content-Security-Policy allows no inline script, so the frame gets no player (inferred from code).",
      fix: `Move the application to Client ${NONCE_FROM} or later and set window.__APTY_CSP_CONFIG__ = { nonce: "<the page's CSP nonce>" } before the Apty snippet; or allow 'unsafe-inline' in the page's script-src, or use the Apty Client extension on this application.`,
    };
  }
  return {
    ...base,
    label:
      "Whether the page CSP allows the injected loader's inline script is not known",
    status: "unknown",
    reason: "Neither the page's CSP header nor a <meta> policy was read.",
  };
}

function configCacheRow(input: Platform4xInput): Finding | undefined {
  const page = input.page;
  if (page.mode !== "injected" || page.configValidTill === undefined) {
    return undefined;
  }
  const until =
    page.configValidTill === null
      ? Number.NaN
      : new Date(page.configValidTill).getTime();
  const minutes = Math.ceil((until - input.now) / 60_000);
  const base = row("LD4-D-23", "D-23", "Load", "apty-config");
  if (!(minutes > 0)) {
    return {
      ...base,
      label: "No live cached settings: the next load reads the flags afresh",
      status: "info",
    };
  }
  return {
    ...base,
    label: `The injected player reuses its cached settings for ${minutes} more min`,
    status: "info",
    reason:
      "The injected 4.x loader keeps the feature flags, client version and static files path in localStorage apty_config for an hour, so a flag change applies within an hour, or on the next load after apty_config is cleared.",
    evidence: ["localStorage apty_config: validTill"],
  };
}

/** `Boolean(getAttribute(...))`: any non-empty text turns the setting on. */
const SAYS_OFF = /^(false|0|no|off)$/i;

function snippetAttributeRows(page: PageFacts4x): Finding[] {
  if (page.mode !== "injected" || !page.snippet) return [];
  const attributes = [
    ["data-self-hosted", page.snippet.selfHosted, "self-hosting"],
    [
      "data-reg-exp-url",
      page.snippet.regExpUrl,
      "regular-expression URL matching",
    ],
  ] as const;
  return attributes.flatMap(([name, value, what]): Finding[] =>
    value != null && SAYS_OFF.test(value.trim())
      ? [
          {
            ...row("LD4-D-24", "D-24", "Load", name),
            label: `The snippet's ${name}="${value.trim()}" turns ${what} on`,
            status: "fail",
            reason: `The injected 4.x player reads ${name} as Boolean(attribute), so any text, "${value.trim()}" included, turns ${what} on.`,
            fix: `Remove ${name} from the Apty snippet (an absent attribute is off), then reload.`,
            evidence: [`#letznav-script: ${name}="${value.trim()}"`],
          },
        ]
      : [],
  );
}

const SNIPPET_FALLBACK = "4.16.0";

function snippetVersionRow(input: Platform4xInput): Finding | undefined {
  const url = input.page.url;
  if (input.page.mode !== "injected" || !url) return undefined;
  const apps = records(jsonOf(input.evidence, "app-urls.json"));
  if (apps.length === 0) return undefined;
  const base = row("LD4-D-25", "D-25", "Load", "snippet-version");
  const onPage = input.page.snippet?.clientVersion;
  const pageSays =
    onPage && onPage !== "" ? ` The page's snippet says ${onPage}.` : "";
  for (const app of apps) {
    const envs = isRec(app.environments) ? app.environments : {};
    const ids = Object.keys(envs)
      .map(Number)
      .sort((a, b) => a - b)
      .map(String);
    for (const id of ids) {
      const env = envs[id] as Rec | undefined;
      const pattern = text(env?.url);
      if (!pattern) continue;
      const name = text(env?.name) ?? `environment ${id}`;
      const outcome = regexOutcomeOf(
        input.evidence,
        snippetPattern(pattern),
        url,
      );
      if (outcome === "invalid") {
        return {
          ...base,
          label: `The Apty snippet may stop at ${name}'s URL pattern`,
          status: "unknown",
          candidate: true,
          reason: `The version-control snippet turns each * of an environment's URL into .* and tests it as a regular expression. ${name}'s pattern is then not a valid one, so the snippet throws there and adds no player.`,
          fix: "Fix the environment's URL pattern in 4.x Admin, publish and reload.",
        };
      }
      if (outcome !== "match" && outcome !== "no_match") {
        return {
          ...base,
          label: "Which client version the snippet loads is not known",
          status: "unknown",
          reason: `${name}'s URL pattern could not be tested as the snippet tests it.`,
        };
      }
      if (outcome === "no_match") continue;
      const version = text(env?.clientVersion);
      return {
        ...base,
        label: version
          ? `The snippet loads client ${version} (${name})`
          : `The snippet falls back to client ${SNIPPET_FALLBACK} (${name} sets no version)`,
        status: "info",
        reason: `The version-control snippet sorts environments by number and tests each URL pattern as an unanchored regular expression; the player then matches environments its own way, which can pick a different one.${pageSays}`,
      };
    }
  }
  return {
    ...base,
    label: `The snippet falls back to client ${SNIPPET_FALLBACK}: no environment matches`,
    status: "info",
    reason: `No environment's URL pattern matches this page the way the version-control snippet tests it, so it loads client ${SNIPPET_FALLBACK}.${pageSays}`,
  };
}

function unauthorizedRow(input: Platform4xInput): Finding | undefined {
  const denied = Object.values(input.evidence.files)
    .filter((f) => f.httpStatus === 401)
    .map((f) => f.name);
  if (denied.length === 0) return undefined;
  const sso = mayHaveWidgetSso(clientOf(input).release);
  const base = {
    ...row("LD4-D-26", "D-26", "Load", "unauthorized"),
    evidence: denied.slice(0, 5).map((name) => `${name}: HTTP 401`),
  };
  if (input.evidence.fromCdn) {
    return {
      ...base,
      label: `${denied.length} file(s) answered 401 to the Agent, which sends no cookies (apty_client_token)`,
      status: "unknown",
      reason:
        "The content host refused the Agent's own read. A host behind the widget SSO login asks for the apty_client_token cookie, which the Agent never sends, so the signed-in player may be served these files. If the player is refused too, it reads the 401 answer as the file itself.",
    };
  }
  if (sso && ssoGated(input.evidence)) {
    return {
      ...base,
      label: `${denied.length} file(s) answered 401 to the Agent, which has no SSO token`,
      status: "unknown",
      reason:
        "This tenant's content is login-protected; the player sends its SSO token and may be served these files. If its token is refused too, the player reads the 401 answer as the file itself.",
    };
  }
  return {
    ...base,
    label: `${denied.length} file(s) answered 401: the player reads the error as content`,
    status: "fail",
    reason:
      "The 4.x player passes a 401 answer on as the file itself (its JSON body), not as an error, so it finds no flows, segments or settings in it; a body that is not JSON gives empty content.",
    fix: `Make the content host serve these files without authentication${sso ? ", or set up widget SSO for the tenant" : ""}, then reload.`,
  };
}

function ssoDelayRow(input: Platform4xInput): Finding | undefined {
  if (!ssoGated(input.evidence) || !mayHaveWidgetSso(clientOf(input).release)) {
    return undefined;
  }
  return {
    ...row("LD4-D-27", "D-27", "Load", "sso-retries"),
    label: "With widget SSO the player may appear minutes later",
    ...(input.symptoms.includes("S-WIDGET")
      ? {
          status: "unknown" as const,
          candidate: true,
          fix: "Sign in to the SSO prompt, allow pop-ups for this site, and wait up to five minutes. If the widget then shows, the sign-in was holding it.",
        }
      : { status: "info" as const }),
    reason:
      "The 4.x player tries the SSO login up to 5 times, 60 s apart, before it starts. A blocked prompt or popup delays it, and if every try fails no player loads.",
  };
}

/** The flow the SE named, when exactly one matches. */
const namedFlow = (input: Platform4xInput): Rec | undefined => {
  if (!input.query) return undefined;
  const matches = resolveFlows(
    records(jsonOf(input.evidence, "flow.json")),
    input.query,
  );
  return matches.length === 1 ? matches[0] : undefined;
};

/** D-04: segment keys the player fills from the application's own session. */
function appSessionRows(input: Platform4xInput): Finding[] {
  const keys = new Map<string, string>();
  for (const segment of records(jsonOf(input.evidence, "segments.json"))) {
    const groups = Array.isArray(segment.conditions) ? segment.conditions : [];
    for (const condition of groups.flat().filter(isRec)) {
      const key = text(condition.key)?.replace(/^\$\.?/, "");
      if (key?.startsWith("application_data") && !keys.has(key)) {
        keys.set(key, text(segment.name) ?? String(segment.id ?? "?"));
      }
    }
  }
  if (keys.size === 0) return [];
  const appData = jsonOf(input.evidence, "app-data.json");
  const type = isRec(appData) ? text(appData.appTypeCode) : undefined;
  const from = type
    ? `the application type is ${type} (app-data.json)`
    : "the application sets no type, so the player guesses it from the page's title, origin and application-name meta (CA PPM, Salesforce Lightning or Workday)";
  return [...keys].slice(0, 5).map(([key, segment]) => ({
    ...row("FL4-D-04", "D-04", "Audience", `app-session:${key}`),
    label: `Segment "${segment}" reads ${key} from the application's session`,
    status: "unknown",
    reason: `The 4.x player fills application_data from the application's own user session (Workday, Salesforce or CA PPM), fetched within 10 s; after that the keys are empty. The Agent does not read that session. Here ${from}.`,
    evidence: [`segments.json: segment "${segment}"`],
  }));
}

/**
 * D-06: window-variable inputs need window.var.js. Before
 * WINDOW_VARIABLES_FROM they wait for it with no timeout; from then on the
 * read gives up after 2 s and the variable is undefined. The Agent learns Extension mode from window.var.js itself, so the
 * ✗ needs a context read before the page lost it.
 */
function windowPoolRows(input: Platform4xInput): Finding[] {
  const page = input.page;
  if (page.mode !== "extension" || page.windowVarJs === undefined) return [];
  const rules = records(jsonOf(input.evidence, "rules.json")).filter((r) => {
    const pool = isRec(r.ruleContextPool)
      ? r.ruleContextPool.windowPool
      : undefined;
    return isRec(pool) && Object.keys(pool).length > 0;
  });
  if (rules.length === 0) return [];
  const names = rules
    .slice(0, 3)
    .map((r) => `"${text(r.name) ?? String(r.id)}"`);
  if (page.windowVarJs) {
    return [
      {
        ...row("FL4-D-06", "D-06", "Rules", "window-pool"),
        label:
          "window.var.js is on this page, so a rule's window variable read gets an answer",
        status: "pass",
        evidence: ["window.var.js: loaded"],
      },
    ];
  }
  const { release, mode } = clientOf(input);
  const change = changedIn4x(release, WINDOW_VARIABLES_FROM);
  const forever =
    "waits on with no timeout, so the answer never comes and rule evaluation stops there";
  const twoSeconds =
    "waits on for 2 s, so each check is 2 s late and the rule reads the variable as not set";
  return [
    {
      ...row("FL4-D-06", "D-06", "Rules", "window-pool"),
      ...asksClient(change, release, mode),
      label:
        change === "before"
          ? "Rule evaluation waits forever: window.var.js is not on this page"
          : "A rule's window variable gets no answer: window.var.js is not on this page",
      status: "fail",
      reason: `Rule ${names.join(", ")}${rules.length > 3 ? " and more" : ""} read a window variable from window.var.js, which is not on this page. ${
        change === "before"
          ? `The player asks it and ${forever}.`
          : change === "after"
            ? `The player asks it and ${twoSeconds}.`
            : `What follows depends on the Client version${unknownRelease4x(release)}: before ${WINDOW_VARIABLES_FROM} the player ${forever}; from ${WINDOW_VARIABLES_FROM} it ${twoSeconds}.`
      }`,
      fix: "Reload the page so the Apty Client adds window.var.js; if it stays missing, check that the Client is enabled with site access here.",
      evidence: ["window.var.js: not loaded"],
    },
  ];
}

/** D-30: the most-used and favourite sections, each behind its flag. */
function contentSectionRows(input: Platform4xInput): Finding[] {
  const f = flags(input);
  const mostUsed = flagOn(f, "clientMostUsedContent");
  const favourites = flagOn(f, "clientFavoriteContent");
  return [
    {
      ...row("FL4-D-30", "D-30", "Item", "most-used"),
      label: mostUsed
        ? "Most-used section: on"
        : "Most-used section: does not apply (its flag is off)",
      status: "info",
    },
    favourites && flagOn(f, "selfHosted")
      ? {
          ...row("FL4-D-30", "D-30", "Item", "favourites"),
          label: "Favourites: not known (self-hosted, so no user file)",
          status: "unknown",
          reason:
            "Favourites come from the user's file, which a self-hosted 4.x player does not load.",
        }
      : {
          ...row("FL4-D-30", "D-30", "Item", "favourites"),
          label: favourites
            ? "Favourites: on, read from the user's file"
            : "Favourites: do not apply (their flag is off)",
          status: "info",
        },
  ];
}

/** D-31: search needs two characters; with publishing on a keyword needs a name in the language. */
function searchRows(input: Platform4xInput): Finding[] {
  const base = row("FL4-D-31", "D-31", "Item", "search");
  const out: Finding[] = [
    {
      ...base,
      label: "Search starts at 2 characters",
      status: "info",
    },
  ];
  const flow = namedFlow(input);
  const ids = Array.isArray(flow?.keywords) ? flow.keywords.map(String) : [];
  const publishing = publishing4x(input.evidence);
  if (!flow || ids.length === 0 || publishing === "off") return out;
  const open = (finding: Finding): Finding[] =>
    openUnlessFlagsRead([finding], publishing, "flow.json");
  const locale = pickLocale4x(
    jsonOf(input.evidence, "langs.json"),
    jsonOf(input.evidence, "app-data.json"),
    input.page,
  )?.id;
  const keywords = records(jsonOf(input.evidence, "keywords.json"));
  const name = flowNames(flow)[0] ?? String(flow.id);
  if (!locale || keywords.length === 0) {
    out.push({
      ...row("FL4-D-31", "D-31", "Item", `keywords:${String(flow.id)}`),
      label: `"${name}"'s keywords: not checked`,
      status: "unknown",
      reason: !locale
        ? "The page's language was not decided, and a keyword matches only by its name in that language."
        : "keywords.json was not read.",
    });
    return out;
  }
  const unnamed = ids.filter((id) => {
    const keyword = keywords.find((k) => String(k.id) === id);
    const names = isRec(keyword?.names) ? keyword.names : {};
    return !text(names[locale]);
  });
  out.push(
    ...open(
      unnamed.length === 0
        ? {
            ...row("FL4-D-31", "D-31", "Item", `keywords:${String(flow.id)}`),
            label: `"${name}"'s keywords all have a name in this language`,
            status: "pass",
          }
        : {
            ...row("FL4-D-31", "D-31", "Item", `keywords:${String(flow.id)}`),
            label: `${unnamed.length} of "${name}"'s ${ids.length} keywords have no name in this language`,
            status: "unknown",
            candidate: true,
            reason: `With publishing on, the 4.x player keeps a keyword only with a name for locale ${locale}, so searching for one of these words does not find "${name}".`,
            fix: "In 4.x Studio, translate the keywords, publish and reload.",
            evidence: unnamed
              .slice(0, 5)
              .map((id) => `keywords.json: keyword ${id}`),
          },
    ),
  );
  return out;
}

/** D-37: the shadow-DOM fallback (injected mode only) and dynamic element search. */
function elementSearchRows(input: Platform4xInput): Finding[] {
  const f = flags(input);
  const shadow = flagOn(f, "shadowRootsPlayer");
  const injected = input.page.mode === "injected";
  return [
    {
      ...row("FL4-D-37", "D-37", "Element", "shadow-roots"),
      label: !shadow
        ? "Shadow-DOM fallback: does not apply (its flag is off)"
        : injected
          ? "Shadow-DOM fallback: on, so a step's selector is also tried in shadow roots"
          : "Shadow-DOM fallback: on, but it runs only in Injected mode",
      status: "info",
      ...(shadow && !injected
        ? {
            reason:
              "In Extension mode the 4.x player does not search shadow roots for a step's element on its own: only a picked step's recorded shadow hosts lead into one, so a CSS step's element inside a shadow root is not found.",
          }
        : {}),
    },
    {
      ...row("FL4-D-37", "D-37", "Element", "dynamic-search"),
      label: flagOn(f, "aptyElementSelect")
        ? "Dynamic element search: on"
        : "Dynamic element search: off, so only the recorded selector is matched",
      status: "info",
    },
  ];
}

/** D-39: the behaviour flags, each with its effect. */
function behaviourFlagRows(input: Platform4xInput): Finding[] {
  const f = flags(input);
  const playing = input.symptoms.some(
    (s) => s === "S-LAUNCH" || s === "S-STEP",
  );
  const out: Finding[] = [];
  if (flagOn(f, "detectLocaleOnDomChange") && playing) {
    out.push({
      ...row("FL4-D-39", "D-39", "Platform", "detect-locale"),
      label: "The language is detected again on every page change",
      status: "info",
      reason:
        "With DetectLocaleOnDomChange the 4.x player re-reads the page's language after each DOM change; a change of language ends the running flow (F4-84).",
    });
  }
  if (!input.symptoms.includes("S-STEP")) return out;
  out.push({
    ...row("FL4-D-39", "D-39", "Steps", "invoke-after-frames"),
    label: flagOn(f, "invokeStepAfterFramesUpdate")
      ? "A milestone step is shown again when its frames update"
      : "A milestone step is not shown again when its frames update (its flag is off)",
    status: "info",
  });
  return out;
}

const NO_EFFECT_FIX = (flag: string) =>
  `This setting works only when Apty turns on the ${flag} feature flag for the tenant: ask Apty support, as feature flags are not Admin settings. 4.x Admin hides the setting while the flag is off, so it cannot be cleared there.`;

/**
 * ADM4-04: an Admin setting the 4.x player reads only when its feature flag
 * is on (app.effects.ts:92-104, play-flow.effects.ts:637-644,
 * analytics.effects.ts:105-108, main.bootstrap.ts:328-331). The step pairs
 * show for a step problem or an Admin audit; the analytics pairs only for an
 * Admin audit.
 */
function adminFlagRows(input: Platform4xInput): Finding[] {
  const admin = input.symptoms.includes("S-ADMIN");
  const steps = admin || input.symptoms.includes("S-STEP");
  if (!steps) return [];
  const f = flags(input);
  const appData = jsonOf(input.evidence, "app-data.json");
  const config = isRec(appData) && isRec(appData.config) ? appData.config : {};
  const custom = isRec(config.customConfig) ? config.customConfig : {};
  const out: Finding[] = [];
  const debounce =
    typeof custom.domChangeDebounce === "number" ? custom.domChangeDebounce : 0;
  if (debounce > 0) {
    const on = flagOn(f, "domChangeDebounce");
    const applied = changedIn4x(clientOf(input).release, IGNORE_DOM_FROM);
    out.push({
      ...row("LD4-ADM4-04", "ADM4-04", "Steps", "dom-change-debounce"),
      label: on
        ? `Page changes are debounced ${debounce} ms before steps are checked`
        : `Admin's ${debounce} ms DOM change debounce has no effect (its feature flag is off)`,
      status: "info",
      evidence: [
        `app-data.json: config.customConfig.domChangeDebounce = ${debounce}`,
        `feature-flag.json: domChangeDebounce ${on ? "on" : "off"}`,
      ],
      ...(on
        ? applied === "after"
          ? {}
          : {
              reason: `Before Client ${IGNORE_DOM_FROM} the player in the top page likely misses this setting: it starts listening after the settings were sent.`,
            }
        : { reason: NO_EFFECT_FIX("domChangeDebounce") }),
    });
  }
  const scrollFlag = flagOn(f, "wfAutoScrollBehaviour");
  const scrollSetting = custom.isWFAutoScrollSupportEnabled === true;
  if (scrollFlag || scrollSetting) {
    out.push({
      ...row("LD4-ADM4-04", "ADM4-04", "Steps", "auto-scroll"),
      label: !scrollFlag
        ? "“Reduce Workflow auto-scroll animation” has no effect (its feature flag is off)"
        : scrollSetting
          ? "Steps scroll into view at once, not smoothly"
          : "Instant step scrolling does not apply (app-data.json does not enable it)",
      status: "info",
      ...(scrollFlag ? {} : { reason: NO_EFFECT_FIX("wfAutoScrollBehaviour") }),
    });
  }
  if (!admin) return out;
  const thirdParty = isRec(config.thirdPartyAnalytics)
    ? config.thirdPartyAnalytics
    : undefined;
  if (thirdParty?.enabled === true && !flagOn(f, "thirdPartyAnalytics")) {
    out.push({
      ...row("LD4-ADM4-04", "ADM4-04", "Platform", "third-party-analytics"),
      label:
        "app-data.json enables third-party analytics, but nothing is sent (its feature flag is off)",
      status: "info",
      reason: NO_EFFECT_FIX("thirdPartyAnalytics"),
      evidence: [
        "app-data.json: config.thirdPartyAnalytics.enabled = true",
        "feature-flag.json: thirdPartyAnalytics off",
      ],
    });
  }
  if (
    isRec(appData) &&
    isRec(appData.pulseConfig) &&
    appData.pulseConfig.isEnabled === true &&
    !flagOn(f, "pulse")
  ) {
    out.push({
      ...row("LD4-ADM4-04", "ADM4-04", "Platform", "pulse"),
      label: "Pulse is on in Admin but never shows (its feature flag is off)",
      status: "info",
      reason: NO_EFFECT_FIX("pulse"),
      evidence: [
        "app-data.json: pulseConfig.isEnabled = true",
        "feature-flag.json: pulse off",
      ],
    });
  }
  return out;
}

/** window.var.js runs segment-js.js unless it is empty or the CDN's 404 JSON (`window.var.js:18-34`); undefined when the file was not read. */
function segmentScriptRuns(input: Platform4xInput): boolean | undefined {
  const file = input.evidence.files["segment-js.js"];
  if (file?.status === "empty") return false;
  if (file?.status !== "ok") return undefined;
  const code = (file.text ?? "").trim();
  if (!code) return false;
  try {
    const parsed = JSON.parse(code) as unknown;
    return !(isRec(parsed) && parsed.status === 404);
  } catch {
    return true;
  }
}

/** What stops or picks the player itself, for a question about the widget. */
export function widgetPlatformFindings4x(input: Platform4xInput): Finding[] {
  return [
    loaderCspRow(input),
    ...(input.page.mode === "injected"
      ? [
          trustedTypes4xFinding({
            ...input.page,
            playerShown: playerOnPage(input.page),
          }),
        ]
      : []),
    snippetVersionRow(input),
    ssoDelayRow(input),
  ].filter((f): f is Finding => f !== undefined);
}

/** @internal */
export function runPlatform4x(input: Platform4xInput): GroupOutput {
  const wanted = new Set(groupsForVersion(input.symptoms, V));
  const page = input.page;
  const listing = input.symptoms.includes("S-LIST");
  const stepping = input.symptoms.includes("S-STEP");
  const all = [
    oneXRow(page),
    firefoxRow(page),
    hostedContentRow(input),
    selfHostedOffRow(input),
    loaderCspRow(input),
    trustedTypes4xFinding({
      ...page,
      segmentScript: segmentScriptRuns(input),
      playerShown: playerOnPage(page),
    }),
    configCacheRow(input),
    ...snippetAttributeRows(page),
    snippetVersionRow(input),
    unauthorizedRow(input),
    ssoDelayRow(input),
    ...appSessionRows(input),
    ...windowPoolRows(input),
    ...(listing ? [...contentSectionRows(input), ...searchRows(input)] : []),
    ...(stepping ? elementSearchRows(input) : []),
    ...behaviourFlagRows(input),
    ...adminFlagRows(input),
    ...ignoreDomFindings4x(input.evidence, clientOf(input)),
  ].filter((f): f is Finding => f !== undefined);
  return collect(
    V,
    all
      .filter((f) => wanted.has(f.group))
      .map((f) => ({ ...f, cardPageId: f.cardPageId ?? card4x(f.ruleId) })),
  );
}

export const platform4x: CheckGroupPack<Platform4xInput> = {
  id: "platform-4x",
  version: V,
  groups: ["Platform", "Load", "Audience", "Rules", "Item", "Steps", "Element"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x"
      ? [
          "feature-flag.json",
          "tenant-config.json",
          "app-urls.json",
          "app-data.json",
          "segments.json",
          "rules.json",
          "segment-js.js",
          ...(symptom === "S-LIST"
            ? ["flow.json", "langs.json", "keywords.json"]
            : []),
        ]
      : [],
  run: runPlatform4x,
};
