/**
 * The page's Content-Security-Policy against what each player loads from
 * the page itself. Every row reads the policy through one parser
 * (`page-csp.ts`), so the SCR-12 rows and these agree on one page.
 *
 * 5.x, apty-dap `packages/` @719b998a. Custom scripts run in Sval, so no
 * `'unsafe-eval'` is needed. Extension mode fetches through the Client's
 * background, and its content scripts run in an isolated world, whose own
 * CSP Chrome checks Trusted Types against, so no row is shown there.
 * Injected mode:
 * - The snippet first fetches `CONTENT_URL/tenant-…/app-urls.json` from the
 *   page and sets `__APTY_PLAYER_CONFIG__` only after that fetch and a URL
 *   match (`apps/core-service/src/dap/injected-snippet/widget-snippet.service.ts:27-30,58-84`).
 *   With the config on the page that fetch succeeded, so a policy that
 *   seems to block the content host is not the one that was in force; with
 *   only the snippet's own `widget-snippet.js` on the page, a blocked content
 *   host is why no config was set.
 * - script-src: the snippet adds `widget-script.js` and `tools-script.js`
 *   as `<script src>` with no nonce (`widget-snippet.service.ts:44-71`).
 * - connect-src: the player fetches from the page itself
 *   (`apps/player/src/main-content-script/cdn/cdn-reader-api.service.ts:38-44`):
 *   content files from `contentURL` (`libs/shared/cdn-api/src/cdn-reader-api.ts:62-72`),
 *   preference saves to `storageURL` (`libs/shared/storage-api/src/storage-api.ts:23-45`),
 *   analytics to `eventGatewayURL`
 *   (`apps/player/src/main-content-script/analytics/analytics-report.service.ts:19-25`,
 *   `analytics/analytics.service.ts:161`) and AI chat to `aiBackendURL`
 *   (`api-client/widget-chat-api-client.service.ts:43-68`), only while
 *   `widgetConfig.features.aiAssistant` is not false (`widget/home/HomePage.tsx:31`,
 *   `widget/launchers/NeedHelpLauncher.tsx:39`). A self-hosted player sends
 *   no saves, analytics or chat (platform-5x.ts C-6).
 * - frame-src: the storage frame `iframeLocalStorageURL`
 *   (`main-content-script/index-injected.tsx:14-44,63-72`): the widget starts
 *   only after its `load` (15 s timeout), and storage calls then fail
 *   (`storage/iframe-local-storage.service.ts:55-74`). Which of the two a
 *   refused frame causes is browser behaviour: inferred.
 * - style-src: Emotion's `<style>` elements and the fonts' `@font-face`
 *   `<style>`, with no nonce (`libs/client/tool-items-theme/src/WithEmotionCache.tsx:26-33`,
 *   `use-fonts.ts:8-35`). How Emotion's sheet behaves once refused is
 *   browser behaviour: inferred.
 * - font-src: the fonts load from `fontsURL`
 *   (`apps/player/src/main-content-script/themes/themes.service.ts:34`, `use-fonts.ts:26-27`).
 * - Trusted Types: the snippet sets `script.src` from a string
 *   (`widget-snippet.service.ts:46-47`), and every step balloon, tooltip,
 *   launcher, validation, popup, success and survey message renders through
 *   `BlockNoteContentDisplay`, which sets its `<style>` and the content with
 *   `dangerouslySetInnerHTML` (`libs/client/tool-items-components/src/common/block-note-editor/BlockNoteContentDisplay.tsx:14-20,44-47`;
 *   `workflow/AttachedWorkflowStepBalloon.tsx:114`, `tooltip/FloatingTooltip.tsx:131`,
 *   `launcher/Launcher.tsx:223`, `validation/Validation.tsx:292`,
 *   `popup/PopupBlockViews.tsx:148`, `workflow/WorkflowSuccessMessage.tsx:80`,
 *   `workflow/WorkflowSurveyMessage.tsx:108`), as do announcements and the
 *   broken-step balloon (`libs/client/tool-items-content-script/src/main/tool-items/announcements/AnnouncementContent.tsx:66`,
 *   `workflow/BrokenRecoveryStepBalloon.tsx:62`). The player creates no
 *   Trusted Types policy, and `sanitizeHTML` returns a string
 *   (`libs/client/utilities/src/dom/dom-sanitize.ts:65-66`).
 *
 * 4.x, apty-assist `player3.0/` @149cfc0, Trusted Types: the injected
 * loader sets script `src` with `setAttribute` and writes its frame with
 * `document.write` (`src/inject/elements.ts:19-28,45-53,61-76`,
 * `src/shared/helpers/element-helpers.ts:134-138`,
 * `src/shared/helpers/injected.helpers.ts:139-148`); step balloons, hover
 * messages, announcements, success messages, the broken-step widget and
 * smart canvas set HTML with `dangerouslySetInnerHTML` or `innerHTML`
 * (`src/components/tools-ui/play-flow/play-flow.component.tsx:608`,
 * `play-flow/floating-step/floating-step.component.tsx:387,394`,
 * `common/hover-message/hover-message.component.tsx:144`,
 * `announcements/announcements.tsx:572`, `play-flow/flow-success.component.tsx:73`,
 * `onboarding-success/onboarding-success.component.tsx:134`,
 * `step-broken-widget/broken-step-widget.component.tsx:334`,
 * `smart-canvas-template/smart-canvas-template.component.tsx:25-33`), and
 * themes with `innerHTML` (`src/services/custom-theme.service.ts:35`,
 * `src/shared/helpers/element-helpers.ts:171-207`). Custom scripts and the
 * isolated segment script run in Sval (`src/shared/helpers/deserialize.helpers.ts:45-51`),
 * which no Trusted Types sink sees. In Extension mode the player is a
 * content script, and only `window.var.js` runs in the page: segment-js
 * with an inline `<script>` and `new Function` (`window.var.js:65-74,89-90`).
 */
import type { CheckGroup } from "@apty/agent-core";
import {
  cspAllowsInlineStyle,
  cspAllowsUrl,
  cspTrustedTypes,
  FETCH_CHAINS,
  type PageCsp,
} from "../probes/page-csp.js";
import type { Finding } from "./check-group.js";
import type { RuleId } from "./types.js";

/** The URLs the 5.x Injected player loads from the page, from its config there. */
export interface InjectedUrls5x {
  contentURL?: string;
  tenantId?: string;
  widgetScript?: string;
  iframeLocalStorageURL?: string;
  storageURL?: string;
  aiBackendURL?: string;
  eventGatewayURL?: string;
  fontsURL?: string;
  /** No `__APTY_PLAYER_CONFIG__`: the content host is the snippet's own `widget-snippet.js` host. */
  fromSnippet?: boolean;
}

export interface CspPage5x {
  url?: string;
  mode?: "extension" | "injected";
  csp?: PageCsp;
  injectedUrls?: InjectedUrls5x;
  selfHosted?: boolean;
  widgetPresent?: boolean;
  /** app-data.json's `widgetConfig.features.aiAssistant`; undefined when the file was not read. */
  aiAssistant?: boolean;
}

const row = (ruleId: RuleId, condition: string, subject: string) => ({
  ruleId,
  condition,
  group: "Load" as CheckGroup,
  subject,
});

const parse = (url: string | undefined) => {
  if (!url) return undefined;
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
};

const hostOf = (url: URL) =>
  url.protocol === "https:" ? url.host : `${url.host} over HTTP`;

const NOT_READ =
  "Neither the page's CSP header nor a <meta> policy that limits this was read (the header is seen only for a page loaded after the Agent started).";

const unknownRow = (
  ruleId: RuleId,
  condition: string,
  subject: string,
  label: string,
  reason = NOT_READ,
): Finding => ({
  ...row(ruleId, condition, subject),
  label,
  status: "unknown",
  reason,
});

/** LD5-CSP-01: the snippet's `<script src>` for the player bundles. */
function scriptRow(page: CspPage5x): Finding {
  const at = (subject: string) => row("LD5-CSP-01", "CSP-5x-01", subject);
  const urls = page.injectedUrls ?? {};
  const url = parse(urls.widgetScript ?? urls.iframeLocalStorageURL);
  if (!url) {
    return unknownRow(
      "LD5-CSP-01",
      "CSP-5x-01",
      "script-src",
      "Whether the page CSP lets the injected player's scripts load is not known",
      "The page's player config names no script URL.",
    );
  }
  const host = hostOf(url);
  const decision = cspAllowsUrl(
    page.csp,
    FETCH_CHAINS.script,
    url.href,
    page.url,
    { trustedLoader: true },
  );
  if (decision.allowed === true) {
    return {
      ...at("script-src"),
      label: `The page CSP lets the injected player's scripts load from ${host}`,
      status: "pass",
    };
  }
  if (decision.allowed === undefined) {
    return unknownRow(
      "LD5-CSP-01",
      "CSP-5x-01",
      "script-src",
      `Whether the page CSP lets the injected player's scripts load from ${host} is not known`,
    );
  }
  const evidence = [`page CSP: ${decision.directive} does not allow ${host}`];
  if (page.widgetPresent === true) {
    return {
      ...at("script-src"),
      label: `The page CSP seems to block ${host}, yet the widget is on the page`,
      status: "unknown",
      reason:
        "The widget started, so its scripts loaded: another policy than the one read may be in force, or the page changed its policy after the load.",
      evidence,
    };
  }
  return {
    ...at("script-src"),
    label: `The page CSP blocks the injected player's scripts from ${host} (${decision.directive})`,
    status: "fail",
    reason: `The Apty snippet adds widget-script.js and tools-script.js from ${host} as <script src> with no nonce. This page's ${decision.directive} does not allow ${host}, so the browser refuses them and the widget never starts.`,
    fix: `Add ${url.origin} to the page's script-src, or give the snippet's own script tag the page's nonce and add 'strict-dynamic', then reload.`,
    evidence,
  };
}

type ConnectField =
  | "contentURL"
  | "storageURL"
  | "eventGatewayURL"
  | "aiBackendURL";

interface ConnectTarget {
  field: ConnectField;
  url: URL;
  use: string;
  breaks: string;
  /** Why a block would not be the cause: the row is unknown, not a fail. */
  doubt?: string;
}

const CONNECT: ReadonlyArray<{
  field: ConnectField;
  path: (tenantId: string) => string;
  use: string;
  breaks: string;
  selfHosted: boolean;
}> = [
  {
    field: "contentURL",
    path: (tenant) => `/tenant-${tenant}/app-urls.json`,
    use: "app-urls.json and every content file (app data, workflows, steps and the user's preferences)",
    breaks:
      "the snippet's own app-urls.json read fails before it sets the player's config, and the widget never loads",
    selfHosted: true,
  },
  {
    field: "storageURL",
    path: () => "/widget-storage-service/api/v1/storage",
    use: "saves of the user's preferences",
    breaks:
      "completions and auto-trigger records are not saved, so finished content shows again",
    selfHosted: false,
  },
  {
    field: "eventGatewayURL",
    path: () => "/analytics-service/api/v1/ingest",
    use: "analytics events",
    breaks: "this user's activity is missing from Apty analytics",
    selfHosted: false,
  },
  {
    field: "aiBackendURL",
    path: (tenant) => `/ai-service/api/v1/ai/${tenant}/widget/chat`,
    use: "the widget's AI chat",
    breaks: "the chat cannot reach its service",
    selfHosted: false,
  },
];

const CONTENT_FETCHED =
  "The player's config is on the page, and Apty's snippet sets it only after it fetched app-urls.json from this host, so the policy read is not the one that was in force (a stale header, or a <meta> policy added later), unless the snippet was customised to skip that read.";

const AI_UNREAD =
  "Whether this application uses the AI assistant is not known: app-data.json was not read. The chat is the only fetch to this host.";

/** Which hosts the page's own fetches reach, and why a block would not decide one. */
function connectWanted(page: CspPage5x): {
  field: ConnectField;
  doubt?: string;
}[] {
  if (page.injectedUrls?.fromSnippet) return [{ field: "contentURL" }];
  return CONNECT.filter((c) => !page.selfHosted || c.selfHosted)
    .filter((c) => c.field !== "aiBackendURL" || page.aiAssistant !== false)
    .map((c) => ({
      field: c.field,
      ...(c.field === "contentURL" ? { doubt: CONTENT_FETCHED } : {}),
      ...(c.field === "aiBackendURL" && page.aiAssistant === undefined
        ? { doubt: AI_UNREAD }
        : {}),
    }));
}

function blockedConnectRow(
  target: ConnectTarget,
  directive: string | undefined,
): Finding {
  const host = hostOf(target.url);
  const evidence = [
    `player config: ${target.field} ${host}`,
    `page CSP: ${directive} does not allow ${host}`,
  ];
  if (target.doubt) {
    return {
      ...row("LD5-CSP-02", "CSP-5x-02", `connect-src:${target.field}`),
      label: `The page CSP seems to block the injected player's fetches to ${host} (${directive})`,
      status: "unknown",
      reason: target.doubt,
      evidence,
    };
  }
  return {
    ...row("LD5-CSP-02", "CSP-5x-02", `connect-src:${target.field}`),
    label: `The page CSP blocks the injected player's fetches to ${host} (${directive})`,
    status: "fail",
    reason: `The injected player fetches ${target.use} from ${host} itself, not through an extension. This page's ${directive} does not allow ${host}, so ${target.breaks}.`,
    fix: `Add ${target.url.origin} to the page's connect-src, then reload.`,
    evidence,
  };
}

/** LD5-CSP-02: the hosts the injected player fetches from the page itself. */
function connectRows(page: CspPage5x): Finding[] {
  const urls = page.injectedUrls ?? {};
  const tenant = urls.tenantId ?? "tenant";
  const targets: ConnectTarget[] = [];
  const unnamed: string[] = [];
  for (const { field, doubt } of connectWanted(page)) {
    const c = CONNECT.find((entry) => entry.field === field);
    const base = urls[field];
    const url =
      c && base
        ? parse(`${base.replace(/\/$/, "")}${c.path(tenant)}`)
        : undefined;
    if (c && url) {
      targets.push({
        field,
        url,
        use: c.use,
        breaks: c.breaks,
        ...(doubt ? { doubt } : {}),
      });
    } else unnamed.push(field);
  }
  const decided = targets.map((t) => ({
    target: t,
    decision: cspAllowsUrl(
      page.csp,
      FETCH_CHAINS.connect,
      t.url.href,
      page.url,
    ),
  }));
  const blocked = decided.filter((d) => d.decision.allowed === false);
  const open = decided.filter((d) => d.decision.allowed === undefined);
  const out = blocked.map(({ target, decision }) =>
    blockedConnectRow(target, decision.directive),
  );
  if (open.length > 0 || unnamed.length > 0) {
    const hosts = open.map((d) => hostOf(d.target.url));
    out.push(
      unknownRow(
        "LD5-CSP-02",
        "CSP-5x-02",
        "connect-src",
        `Whether the page CSP lets the injected player fetch from ${[...hosts, ...unnamed].join(", ")} is not known`,
        [
          ...(hosts.length > 0 ? [NOT_READ] : []),
          ...(unnamed.length > 0
            ? [`The page's player config names no ${unnamed.join(", ")}.`]
            : []),
        ].join(" "),
      ),
    );
  } else if (blocked.length === 0 && decided.length > 0) {
    out.push({
      ...row("LD5-CSP-02", "CSP-5x-02", "connect-src"),
      label: `The page CSP lets the injected player fetch from ${[...new Set(decided.map((d) => hostOf(d.target.url)))].join(", ")}`,
      status: "pass",
    });
  }
  return out;
}

/** LD5-CSP-03: the storage frame. */
function frameRow(page: CspPage5x): Finding {
  const url = parse(page.injectedUrls?.iframeLocalStorageURL);
  if (!url) {
    return unknownRow(
      "LD5-CSP-03",
      "CSP-5x-03",
      "frame-src",
      "Whether the page CSP lets the injected player's storage frame load is not known",
      "The page's player config names no iframeLocalStorageURL.",
    );
  }
  const host = hostOf(url);
  const decision = cspAllowsUrl(
    page.csp,
    FETCH_CHAINS.frame,
    url.href,
    page.url,
  );
  if (decision.allowed === true) {
    return {
      ...row("LD5-CSP-03", "CSP-5x-03", "frame-src"),
      label: `The page CSP lets the injected player's storage frame load from ${host}`,
      status: "pass",
    };
  }
  if (decision.allowed === undefined) {
    return unknownRow(
      "LD5-CSP-03",
      "CSP-5x-03",
      "frame-src",
      `Whether the page CSP lets the storage frame load from ${host} is not known`,
    );
  }
  return {
    ...row("LD5-CSP-03", "CSP-5x-03", "frame-src"),
    label: `The page CSP blocks the injected player's storage frame from ${host} (${decision.directive})`,
    status: "fail",
    reason: `The injected player keeps the user's state in a hidden frame from ${host} and starts only once that frame loads. This page's ${decision.directive} does not allow ${host}, so the browser refuses the frame: the widget either never starts, or its storage reads and saves fail with "Could not reach local storage IFrame, is the service running?".`,
    fix: `Add ${url.origin} to the page's frame-src (or child-src when the page sets no frame-src), then reload.`,
    evidence: [`page CSP: ${decision.directive} does not allow ${host}`],
  };
}

/** LD5-CSP-04: the player's inline `<style>` elements. */
function styleRow(page: CspPage5x): Finding {
  const decision = cspAllowsInlineStyle(page.csp);
  if (decision.allowed === true) {
    return {
      ...row("LD5-CSP-04", "CSP-5x-04", "style-src"),
      label: "The page CSP applies the injected player's inline styles",
      status: "pass",
    };
  }
  if (decision.allowed === undefined) {
    return unknownRow(
      "LD5-CSP-04",
      "CSP-5x-04",
      "style-src",
      "Whether the page CSP applies the injected player's inline styles is not known",
    );
  }
  return {
    ...row("LD5-CSP-04", "CSP-5x-04", "style-src"),
    label: `The page CSP refuses the injected player's inline styles (${decision.directive})`,
    status: "fail",
    reason: `The player adds its styles and its fonts' @font-face rules as inline <style> elements with no nonce. This page's ${decision.directive} allows no inline style, so the browser refuses them and the widget shows unstyled or in the page's fonts.`,
    fix: "Allow inline styles in the page's style-src ('unsafe-inline' with no nonce or hash in that directive, since the player sets none), then reload.",
    evidence: [`page CSP: ${decision.directive} allows no inline style`],
  };
}

/** LD5-CSP-06: the fonts' `@font-face` host. Cosmetic, so a block is information, not an issue. */
function fontRow(page: CspPage5x): Finding {
  const url = parse(page.injectedUrls?.fontsURL);
  if (!url) {
    return unknownRow(
      "LD5-CSP-06",
      "CSP-5x-06",
      "font-src",
      "Whether the page CSP lets Apty's fonts load is not known",
      "The page's player config names no fontsURL.",
    );
  }
  const host = hostOf(url);
  const decision = cspAllowsUrl(
    page.csp,
    FETCH_CHAINS.font,
    `${url.href.replace(/\/$/, "")}/`,
    page.url,
  );
  if (decision.allowed === true) {
    return {
      ...row("LD5-CSP-06", "CSP-5x-06", "font-src"),
      label: `The page CSP lets Apty's fonts load from ${host}`,
      status: "pass",
    };
  }
  if (decision.allowed === undefined) {
    return unknownRow(
      "LD5-CSP-06",
      "CSP-5x-06",
      "font-src",
      `Whether the page CSP lets Apty's fonts load from ${host} is not known`,
    );
  }
  return {
    ...row("LD5-CSP-06", "CSP-5x-06", "font-src"),
    label: `The page CSP blocks Apty's fonts from ${host} (${decision.directive}), so the widget uses fallback fonts`,
    status: "info",
    reason: `The player loads its fonts from ${host} through @font-face rules. This page's ${decision.directive} does not allow ${host}, so the widget and its content show in the browser's fallback fonts. Content still shows.`,
    fix: `Add ${url.origin} to the page's font-src, then reload.`,
    evidence: [`page CSP: ${decision.directive} does not allow ${host}`],
  };
}

const TT_FIX =
  "Remove require-trusted-types-for 'script' from the page's CSP for this application, or have the page create a default Trusted Types policy that accepts Apty's script URLs and content, then reload.";

const DEFAULT_POLICY =
  " This holds unless the page creates its own default Trusted Types policy that accepts these strings; the Agent does not read whether it does.";

/** Trusted Types: one row per version, with the paths it breaks. */
function trustedTypesRow(
  ruleId: RuleId,
  condition: string,
  csp: PageCsp | undefined,
  breaks: { text: string; decided: boolean },
): Finding {
  const decision = cspTrustedTypes(csp);
  if (decision.allowed === true) {
    return {
      ...row(ruleId, condition, "trusted-types"),
      label: "The page CSP does not require Trusted Types",
      status: "pass",
    };
  }
  if (decision.allowed === undefined) {
    return unknownRow(
      ruleId,
      condition,
      "trusted-types",
      "Whether the page CSP requires Trusted Types is not known",
    );
  }
  const candidate = !breaks.decided || decision.defaultPolicyPossible === true;
  return {
    ...row(ruleId, condition, "trusted-types"),
    label: "The page CSP requires Trusted Types, which the player does not use",
    ...(candidate
      ? { status: "unknown" as const, candidate: true }
      : { status: "fail" as const }),
    reason: `This page's CSP sets require-trusted-types-for 'script', so the browser throws on a plain string in a script URL, HTML or script sink, and the player creates no Trusted Types policy. ${breaks.text}${breaks.decided && decision.defaultPolicyPossible ? DEFAULT_POLICY : ""}`,
    fix: TT_FIX,
    evidence: ["page CSP: require-trusted-types-for 'script'"],
  };
}

const LOADED = (what: string) =>
  `The ${what} is on the page, so its scripts loaded from plain strings: either the page has a default Trusted Types policy, or the policy read was not in force. Where the policy applies and no default policy accepts Apty's HTML,`;

const CONTENT_5X =
  "every step balloon, tooltip, launcher, validation, popup, success and survey message, announcement and the broken-step balloon sets its HTML from a string, so no Apty content renders.";

/**
 * The 5.x page-CSP rows, Injected mode only. With only the snippet on the
 * page, the content host is the one fetch that can be checked.
 */
export function csp5xFindings(page: CspPage5x): Finding[] {
  if (page.mode !== "injected") return [];
  const widgetStarted = page.widgetPresent === true;
  const trustedTypes = trustedTypesRow("LD5-CSP-05", "CSP-5x-05", page.csp, {
    text: widgetStarted
      ? `${LOADED("widget")} ${CONTENT_5X}`
      : `The snippet sets each player script's src from a string, so the widget never loads; ${CONTENT_5X}`,
    decided: !widgetStarted,
  });
  if (page.injectedUrls?.fromSnippet) {
    return [...connectRows(page), styleRow(page), trustedTypes];
  }
  return [
    scriptRow(page),
    ...connectRows(page),
    frameRow(page),
    styleRow(page),
    fontRow(page),
    trustedTypes,
  ];
}

const CONTENT_4X =
  "step balloons, hover messages, announcements, success messages, smart canvas and the broken-step widget set their HTML from a string, and themes are set with innerHTML, so no Apty content renders.";

/**
 * LD4-CSP-01: Trusted Types for the 4.x player. In Extension mode only
 * `window.var.js` runs in the page, and only for a segment script.
 */
export function trustedTypes4xFinding(page: {
  mode?: "extension" | "injected";
  csp?: PageCsp;
  /** Undefined when segment-js.js was not read. */
  segmentScript?: boolean;
  playerShown?: boolean;
}): Finding | undefined {
  if (page.mode === "injected") {
    return trustedTypesRow("LD4-CSP-01", "CSP-4x-01", page.csp, {
      text: page.playerShown
        ? `${LOADED("player")} ${CONTENT_4X}`
        : `The injected loader sets its scripts' src with setAttribute and writes its frame with document.write, so the player never loads; ${CONTENT_4X}`,
      decided: page.playerShown !== true,
    });
  }
  if (page.mode !== "extension" || page.segmentScript === false) {
    return undefined;
  }
  const segment =
    "window.var.js runs segment-js.js in the page with new Function and an inline <script>, so no segment data comes back and segments that read it never match.";
  return trustedTypesRow("LD4-CSP-01", "CSP-4x-01", page.csp, {
    text:
      page.segmentScript === true
        ? segment
        : `The Agent did not read segment-js.js. If this application has a segment script, ${segment} The player itself is a content script, which the page's Trusted Types do not reach.`,
    decided: page.segmentScript === true,
  });
}
