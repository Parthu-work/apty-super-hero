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
 * - D-23: the injected config is cached for 1 h in `localStorage.apty_config`
 *   (`src/inject/config.ts:29-34,96-121`).
 * - D-24: `data-self-hosted` and `data-reg-exp-url` are read with
 *   `Boolean(getAttribute(...))` (`src/shared/helpers/injected.helpers.ts:354-355`).
 * - D-25: the version-control snippet picks `clientVersion` itself
 *   (`src/inject-template.js:136-148,162-169`).
 * - D-26: a 401 answer is passed on as the file's content
 *   (`src/background-scripts/send-request.ts:77-110`, `src/api/http.ts:278-284`).
 * - D-27: widget SSO tries 5 times, 60 s apart, before the player starts
 *   (`src/shared/helpers/sso.helpers.ts:18-19,84-101`, `src/main.bootstrap.ts:186-197`).
 */
import {
  type AptyVersion,
  type CheckGroup,
  groupsForVersion,
  type SymptomId,
  wildcardMatches,
} from "@apty/agent-core";
import { card4x } from "./cards-4x.js";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { textOrder } from "./load-4x.js";
import { isRec, jsonOf, type Rec, records, text } from "./pack-kit.js";
import type { PageFacts4x } from "./page-facts-4x.js";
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

const playerOnPage = (page: PageFacts4x) =>
  page.playerRoot === "rendered" || page.playerRoot === "isolated";

/** An SSO-gated tenant (A4, P4-11): the Agent's requests carry no SSO token. */
const ssoGated = (input: Platform4xInput) => {
  const tenant = jsonOf(input.evidence, "tenant-config.json");
  const sso = isRec(tenant) ? tenant.widgetSSOConfig : undefined;
  return (
    flagOn(flags(input), "widgetSSO") && isRec(sso) && sso.enabled === true
  );
};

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
function hostedContentUrlOf(
  evidence: GroupInputBase["evidence"],
  pageUrl: string,
): string | undefined {
  for (const app of records(jsonOf(evidence, "app-urls.json"))) {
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

function hostedContentRow(input: Platform4xInput): Finding | undefined {
  const page = input.page;
  const selfHosted =
    page.selfHosted === true || flagOn(flags(input), "selfHosted");
  if (page.mode !== "extension" || !selfHosted || !page.url) return undefined;
  const hosted = hostedContentUrlOf(input.evidence, page.url);
  let url: URL;
  try {
    url = new URL(hosted ?? "");
  } catch {
    return undefined;
  }
  const host = url.protocol === "https:" ? url.host : `${url.host} over HTTP`;
  const base = {
    ...row("LD4-D-20", "D-20", "Platform", "hosted-content"),
    evidence: [`app-urls.json: hostedContentUrl ${host}`],
  };
  if (inHostPermissions(url)) {
    return {
      ...base,
      label: `The self-hosted content host ${host} is one the Client may fetch`,
      status: "pass",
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

function loaderCspRow(page: PageFacts4x): Finding | undefined {
  if (page.mode !== "injected") return undefined;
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
  if (inline === false) {
    return {
      ...base,
      label: "The page CSP blocks the injected loader's inline script",
      status: "fail",
      reason:
        "The injected 4.x loader writes an inline script into its own frame before the player's bundle. This page's Content-Security-Policy allows no inline script, so the frame gets no player (inferred from code).",
      fix: "Allow 'unsafe-inline' in the page's script-src for the Apty loader, or use the Apty Client extension on this application.",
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
  const base = {
    ...row("LD4-D-26", "D-26", "Load", "unauthorized"),
    evidence: denied.slice(0, 5).map((name) => `${name}: HTTP 401`),
  };
  if (ssoGated(input)) {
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
      "The 4.x player passes a 401 answer on as the file itself (its JSON body plus status 401), not as an error, so it finds no flows, segments or settings in it; a body that is not JSON gives empty content.",
    fix: "Make the content host serve these files without authentication, or set up widget SSO for the tenant, then reload.",
  };
}

function ssoDelayRow(input: Platform4xInput): Finding | undefined {
  if (!ssoGated(input)) return undefined;
  return {
    ...row("LD4-D-27", "D-27", "Load", "sso-retries"),
    label: "With widget SSO the player may appear minutes later",
    status: "info",
    reason:
      "The 4.x player tries the SSO login up to 5 times, 60 s apart, before it starts. A blocked prompt or popup delays it, and if every try fails no player loads.",
  };
}

/** @internal */
export function runPlatform4x(input: Platform4xInput): GroupOutput {
  const wanted = new Set(groupsForVersion(input.symptoms, V));
  const page = input.page;
  const all = [
    oneXRow(page),
    firefoxRow(page),
    hostedContentRow(input),
    selfHostedOffRow(input),
    loaderCspRow(page),
    configCacheRow(input),
    ...snippetAttributeRows(page),
    snippetVersionRow(input),
    unauthorizedRow(input),
    ssoDelayRow(input),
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
  groups: ["Platform", "Load"],
  files: (version: AptyVersion, _symptom: SymptomId) =>
    version === "4.x"
      ? ["feature-flag.json", "tenant-config.json", "app-urls.json"]
      : [],
  run: runPlatform4x,
};
