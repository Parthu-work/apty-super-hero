/**
 * ADM4-01 / ADM5-01: which cross-origin frames the Apty Client's content
 * scripts are built to run in. The Client's `content_scripts.matches` come
 * from Admin, not from the page:
 *
 * - 4.x: every environment URL of the tenant's Client-mode applications and
 *   their cross-origin iframe URLs; a URL with no `*` gets `/` and `*`
 *   appended. With the RegExpURL flag on, the Admin "Manifest URLs" list is
 *   used instead (apty-assist `server/src/downloads/services/downloads.service.ts:98-119`).
 * - 5.x: `<scheme>://<host>/*` for every environment URL of the tenant's
 *   Client-mode applications, the port dropped; with none at all,
 *   `<all_urls>` (apty-dap `asset-downloads.service.ts:300-396`).
 *
 * The files hold only the current application's iframe list and no
 * application's injected flag but the current one's, so a frame this module
 * finds uncovered may still be covered by another application's entry.
 */
import {
  type CheckGroup,
  groupsForVersion,
  type SymptomId,
} from "@apty/agent-core";
import type { Finding } from "./check-group.js";
import {
  fileOf,
  isRec,
  jsonOf,
  type Rec,
  records,
  text,
  texts,
} from "./pack-kit.js";
import type { PageFacts4x } from "./page-facts-4x.js";
import type { ClientEvidence, RuleId } from "./types.js";

const MATCH_PATTERN = /^(\*|https?):\/\/(\*|\*\.[^/*]+|[^/*]+)(\/.*)$/;

const globMatches = (glob: string, value: string) =>
  new RegExp(
    `^${glob
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}$`,
  ).test(value);

/**
 * Whether a Chrome match pattern covers a frame's address (origin and path;
 * the query and fragment are not kept). A port in the pattern must match;
 * a pattern with no port or no scheme matches any port, or http and https.
 * @internal
 */
export function matchPatternCovers(pattern: string, frameUrl: string): boolean {
  const withScheme = /^[a-z*]+:\/\//i.test(pattern)
    ? pattern
    : `*://${pattern}`;
  const parts = MATCH_PATTERN.exec(withScheme);
  if (!parts) return false;
  const [, scheme = "", host = "", path = "/"] = parts;
  let url: URL;
  try {
    url = new URL(frameUrl);
  } catch {
    return false;
  }
  const frameScheme = url.protocol.slice(0, -1);
  if (scheme !== "*" && scheme !== frameScheme) return false;
  // Chrome honours an explicit port; a pattern without one matches any.
  const port = /:(\d+)$/.exec(host)?.[1];
  const framePort = url.port || (frameScheme === "https" ? "443" : "80");
  if (port !== undefined && port !== framePort) return false;
  const bareHost = host.replace(/:\d+$/, "").toLowerCase();
  const frameHost = url.hostname.toLowerCase();
  const hostOk =
    bareHost === "*" ||
    (bareHost.startsWith("*.")
      ? frameHost === bareHost.slice(2) || frameHost.endsWith(bareHost.slice(1))
      : frameHost === bareHost);
  return hostOk && globMatches(path, url.pathname);
}

/** 4.x: a URL with no `*` gets `/` and `*` (downloads.service.ts:108-116). */
const asManifestUrl4x = (url: string) => {
  const trimmed = url.trim();
  if (trimmed.includes("*")) return trimmed;
  return `${trimmed.endsWith("/") ? trimmed : `${trimmed}/`}*`;
};

/** @internal */
export type ExtensionPatterns =
  | { kind: "patterns"; patterns: string[] }
  | { kind: "all-urls" }
  /** 4.x with RegExpURL on: built from Admin's Manifest URLs, which no file holds. */
  | { kind: "manifest-list" }
  /** app-urls.json was not read, so the applications' URLs are not known. */
  | { kind: "unread" };

const appUrlsRead = (evidence: ClientEvidence) => {
  const status = fileOf(evidence, "app-urls.json").status;
  return status === "ok" || status === "empty";
};

const flagOn = (flags: unknown, name: string) => {
  const flag = isRec(flags) ? flags[name] : undefined;
  return Boolean(isRec(flag) && flag.status);
};

/** @internal */
export function extensionPatterns4x(
  evidence: ClientEvidence,
): ExtensionPatterns {
  if (flagOn(jsonOf(evidence, "feature-flag.json"), "regExpUrl")) {
    return { kind: "manifest-list" };
  }
  if (!appUrlsRead(evidence)) return { kind: "unread" };
  const urls: string[] = [];
  for (const app of records(jsonOf(evidence, "app-urls.json"))) {
    const envs = isRec(app.environments) ? Object.values(app.environments) : [];
    for (const env of envs) {
      const url = isRec(env) ? text(env.url) : undefined;
      if (url) urls.push(url);
    }
  }
  const appData = jsonOf(evidence, "app-data.json");
  if (isRec(appData)) {
    urls.push(
      ...texts(appData.prodIFrameUrls),
      ...texts(appData.preProdIFrameUrls),
    );
  }
  return {
    kind: "patterns",
    patterns: [...new Set(urls.map(asManifestUrl4x))],
  };
}

/** Whether the URL standard forbids a character in a domain: Node's `new URL` throws on it. */
const forbiddenInDomain = (host: string) =>
  [...host].some((c) => {
    const code = c.charCodeAt(0);
    return code <= 0x20 || code === 0x7f || "#%/:<>?@[\\]^|".includes(c);
  });

/**
 * The hostname Node's `new URL` gives, which the Client build runs. Chromium
 * escapes some characters Node keeps (`*` becomes `%2A`), so they are
 * decoded; one Node forbids means Node throws. Undefined then.
 */
function nodeHostname(parsed: URL): string | undefined {
  const host = parsed.hostname;
  if (host.startsWith("[")) return host;
  const decoded = host.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return forbiddenInDomain(decoded) ? undefined : decoded;
}

/**
 * 5.x: `<scheme>://<host>/*` as the Client build writes it in Node, a URL
 * with no scheme taken as https; a URL `new URL` rejects is split by hand,
 * and one whose hand split finds no host falls to the no-scheme split
 * (asset-downloads.service.ts:351-394).
 * @internal
 */
export function asManifestUrl5x(url: string): string | undefined {
  const normalized = url.trim().includes("://")
    ? url.trim()
    : `https://${url.trim()}`;
  let parsed: URL | undefined;
  try {
    parsed = new URL(normalized);
  } catch {
    parsed = undefined;
  }
  const host = parsed ? nodeHostname(parsed) : undefined;
  if (parsed && host !== undefined) {
    return `${parsed.protocol.slice(0, -1)}://${host}/*`;
  }
  if (url.includes("://")) {
    const [scheme, rest] = url.split("://");
    const split = rest?.split("/")[0]?.split(":")[0];
    if (split) return `${scheme}://${split}/*`;
  }
  const bare = url.split("/")[0]?.split(":")[0];
  return bare ? `https://${bare}/*` : undefined;
}

/** Schemes Chromium accepts in a content-script pattern, written in lower case. */
const PATTERN_SCHEMES = new Set(["http", "https", "file", "ftp", "*"]);
/** Host characters Chromium refuses in a pattern, besides a misplaced `*`. */
const REFUSED_IN_HOST = "#<>?%\\^|@\t";
/** Host characters it accepts besides letters, digits and non-ASCII. */
const ACCEPTED_IN_HOST = "-._~!$&'()+,;=\"{}` ";

type PatternVerdict = "accepted" | "refused" | "unknown";

/**
 * Whether Chromium loads an extension with this `<scheme>://<host>/*` in
 * `content_scripts.matches`. One refused pattern stops the whole extension
 * from loading. Each character class here was loaded in Chromium
 * (2026-12-20, tooling/e2e/client-match-patterns.e2e.test.mjs); a shape no
 * test covered is `unknown`.
 * @internal
 */
export function chromePatternVerdict(pattern: string): PatternVerdict {
  const parts = /^([^:]*):\/\/([^/]*)\/\*$/.exec(pattern);
  if (!parts) return "unknown";
  const [, scheme = "", host = ""] = parts;
  if (!PATTERN_SCHEMES.has(scheme)) return "refused";
  if (host === "") return scheme === "file" ? "accepted" : "unknown";
  if (host === "*") return "accepted";
  if (host.startsWith("[")) {
    try {
      new URL(`http://${host}/`);
      return "accepted";
    } catch {
      return "refused";
    }
  }
  if (host.includes("*") && host !== "*" && !/^\*\.[^*]+$/.test(host)) {
    return "refused";
  }
  let unknown = false;
  for (const c of host.replace(/^\*\./, "")) {
    if (REFUSED_IN_HOST.includes(c)) return "refused";
    const known =
      /[a-z0-9]/i.test(c) ||
      c.charCodeAt(0) > 0x7f ||
      ACCEPTED_IN_HOST.includes(c);
    if (!known) unknown = true;
  }
  return unknown ? "unknown" : "accepted";
}

/** @internal */
export interface RejectedUrl5x {
  applicationId: string;
  url: string;
  pattern: string;
  verdict: Exclude<PatternVerdict, "accepted">;
  /** The case's application, which app-data.json shows is in Client mode; another may be in Injected mode, which the build leaves out. */
  current: boolean;
}

/**
 * The environment URLs of Client-mode applications whose built pattern Chrome refuses (ADM5-04).
 * @internal
 */
export function rejectedPatterns5x(evidence: ClientEvidence): RejectedUrl5x[] {
  if (!appUrlsRead(evidence)) return [];
  const appData = jsonOf(evidence, "app-data.json");
  const thisApp = isRec(appData) ? text(appData.id) : undefined;
  const injected = injectedApp5x(appData);
  const out: RejectedUrl5x[] = [];
  for (const app of records(jsonOf(evidence, "app-urls.json"))) {
    const applicationId = text(app.id) ?? "?";
    if (injected && applicationId === thisApp) continue;
    for (const env of records(app.environments)) {
      for (const url of texts(env.urls)) {
        const pattern = asManifestUrl5x(url);
        const verdict = pattern ? chromePatternVerdict(pattern) : "accepted";
        if (pattern && verdict !== "accepted") {
          out.push({
            applicationId,
            url,
            pattern,
            verdict,
            current: applicationId === thisApp,
          });
        }
      }
    }
  }
  return out;
}

const injectedApp5x = (appData: unknown) =>
  isRec(appData) &&
  ((appData.config as Rec | undefined)?.widgetConfig as Rec | undefined)
    ?.enableForInjectedWidget === true;

/** @internal */
export function extensionPatterns5x(
  evidence: ClientEvidence,
): ExtensionPatterns {
  if (!appUrlsRead(evidence)) return { kind: "unread" };
  const appData = jsonOf(evidence, "app-data.json");
  const thisApp = isRec(appData) ? text(appData.id) : undefined;
  const injected = injectedApp5x(appData);
  const patterns = new Set<string>();
  for (const app of records(jsonOf(evidence, "app-urls.json"))) {
    if (injected && text(app.id) === thisApp) continue;
    for (const env of records(app.environments)) {
      for (const url of texts(env.urls)) {
        const pattern = asManifestUrl5x(url);
        if (pattern) patterns.add(pattern);
      }
    }
  }
  return patterns.size === 0
    ? { kind: "all-urls" }
    : { kind: "patterns", patterns: [...patterns] };
}

/** The patterns the current application (app-data.json) adds itself, which is in Client mode when this is asked. */
function ownPatterns(four: boolean, evidence: ClientEvidence): string[] {
  const appData = jsonOf(evidence, "app-data.json");
  if (!isRec(appData)) return [];
  const id = String(appData.id ?? "");
  const own = records(jsonOf(evidence, "app-urls.json")).find(
    (app) => String(app.id ?? "") === id,
  );
  const envs = isRec(own?.environments) ? Object.values(own.environments) : [];
  if (four) {
    return [
      ...envs.flatMap((env) => (isRec(env) ? texts([env.url]) : [])),
      ...texts(appData.prodIFrameUrls),
      ...texts(appData.preProdIFrameUrls),
    ].map(asManifestUrl4x);
  }
  return envs
    .flatMap((env) => (isRec(env) ? texts(env.urls) : []))
    .flatMap((url) => asManifestUrl5x(url) ?? []);
}

const adminFix4x = (host: string) =>
  `In 4.x Admin, General Settings → Cross Origin IFrame URLs → Manage, add ${host}, then choose “Rebuild & Push” and redeploy the Apty Client: the installed Client only runs in the URLs it was built with.`;

const originPattern = (frameUrl: string | undefined): string => {
  try {
    const url = new URL(frameUrl ?? "");
    return `${url.protocol}//${url.host}/*`;
  } catch {
    return "the frame's address";
  }
};

/**
 * ADM4-01 on each cross-origin frame the page read found: a tenant's 4.x
 * Client matches only its applications' URLs and cross-origin iframe URLs
 * (`downloads.service.ts:98-119,182-183,280-281@bbb4cbc`), not the
 * `<all_urls>` of the development manifest. Left unset when the files do
 * not hold the list.
 */
export function withFrameCoverage4x(
  page: PageFacts4x,
  evidence: ClientEvidence,
): PageFacts4x {
  if (!page.frames?.some((f) => !f.sameOriginAsTop)) return page;
  const built = extensionPatterns4x(evidence);
  if (built.kind !== "patterns") return page;
  return {
    ...page,
    frames: page.frames.map((frame) => {
      if (frame.sameOriginAsTop || !frame.url) return frame;
      const { url } = frame;
      return {
        ...frame,
        built: built.patterns.some((p) => matchPatternCovers(p, url))
          ? { covered: true as const }
          : { covered: false as const, fix: adminFix4x(originPattern(url)) },
      };
    }),
  };
}

/** The frames no pattern covers. */
const uncoveredFrames = (
  frames: readonly string[],
  patterns: readonly string[],
): string[] =>
  frames.filter((frame) => !patterns.some((p) => matchPatternCovers(p, frame)));

const MAX_LISTED = 5;

/**
 * ADM4-01 / ADM5-01's row. `onPath` says whether a frame is the one a case
 * item's frame path leads to (4.x frame reads); a frame on the path that the
 * Client is not built for is a candidate, any other is noted.
 */
export function frameCoverageFinding(args: {
  version: "4.x" | "5.x";
  evidence: ClientEvidence;
  mode: "extension" | "injected" | undefined;
  frameUrls: readonly string[] | undefined;
  onPath?: (frameUrl: string) => boolean;
  symptoms: readonly SymptomId[];
}): Finding | undefined {
  const { version, frameUrls } = args;
  if (!frameUrls || frameUrls.length === 0 || !args.mode) return undefined;
  const four = version === "4.x";
  const base = {
    ruleId: (four ? "LD4-ADM4-01" : "LD5-ADM5-01") as RuleId,
    condition: four ? "ADM4-01" : "ADM5-01",
    // A step, tooltip or validation problem runs Element, not Load.
    group: (groupsForVersion(args.symptoms, version).includes("Load")
      ? "Load"
      : "Element") as CheckGroup,
    subject: "cross-origin-frames",
  };
  const listed = (urls: readonly string[]) =>
    urls.slice(0, MAX_LISTED).map((url) => `frame: ${url}`);
  if (args.mode === "injected") {
    return {
      ...base,
      label: `${frameUrls.length} cross-origin frame(s): each needs its own Apty snippet`,
      status: "info",
      reason:
        "In Injected mode the player runs in a cross-origin frame only when that frame's own page carries the Apty snippet, and its address matches an environment URL.",
      evidence: listed(frameUrls),
    };
  }
  const built = four
    ? extensionPatterns4x(args.evidence)
    : extensionPatterns5x(args.evidence);
  if (built.kind === "all-urls") {
    return {
      ...base,
      label: "The Apty Client is built to run on every site, frames included",
      status: "pass",
    };
  }
  if (built.kind === "unread") {
    return {
      ...base,
      label: "Which frames the Apty Client runs in is not known",
      status: "unknown",
      reason:
        "app-urls.json, which lists the applications' URLs the Client is built from, was not read.",
      evidence: listed(frameUrls),
    };
  }
  if (built.kind === "manifest-list") {
    return {
      ...base,
      label: "Which frames the Apty Client runs in is not in the files",
      status: "unknown",
      reason:
        "With the RegExpURL flag on, the 4.x Client is built from Admin's Manifest URLs, which no published file holds: check that they cover this page's frames.",
      evidence: listed(frameUrls),
    };
  }
  const uncovered = uncoveredFrames(frameUrls, built.patterns);
  if (uncovered.length === 0) {
    // The Client leaves out Injected-mode applications, which app-urls.json does not mark (`applications.repo.ts:297`).
    const others = uncoveredFrames(frameUrls, ownPatterns(four, args.evidence));
    if (others.length === 0) {
      return {
        ...base,
        label:
          "Every cross-origin frame here is one the Apty Client is built to run in",
        status: "pass",
        evidence: listed(frameUrls),
      };
    }
    const othersOnPath = others.filter((url) => args.onPath?.(url));
    return {
      ...base,
      label:
        othersOnPath.length > 0
          ? "A step's frame is covered only by another application's URL"
          : `${others.length} cross-origin frame(s) are covered only by another application's URL`,
      status: othersOnPath.length > 0 ? "unknown" : "info",
      reason:
        "The Client is not built for Injected-mode applications, and the files do not say which applications those are, so if that application is one, the Client does not run in these frames.",
      evidence: [
        ...listed(frameUrls),
        ...listed(others).map(
          (line) => `${line}: covered only by another application's URL`,
        ),
      ],
    };
  }
  const caveat = four
    ? "The Agent compares the published lists. The Client is also built from each application's root and pre-production URLs, its disabled environments and other applications' cross-origin iframe URLs, none of which is in the files, and leaves out Injected-mode applications; the installed Client may also be older."
    : "The Agent compares the published environment URLs. The Client also takes mobile applications' URLs, which app-urls.json does not list, and leaves out Injected-mode applications, which the files show only for this one; the installed Client may also be older.";
  const host = originPattern(uncovered[0]);
  const fix = four
    ? adminFix4x(host)
    : `In Admin, Application settings → Configuration → Environments, add ${host} to the environment's URLs (5.x has no separate cross-origin list: the Client is built from the environment URLs' hosts), then rebuild and redeploy the Apty Client.`;
  const evidence = [
    ...listed(uncovered).map(
      (line) =>
        `${line}: no ${four ? "environment or cross-origin iframe URL" : "environment URL host"} covers it`,
    ),
    caveat,
  ];
  const onPath = uncovered.filter((url) => args.onPath?.(url));
  if (onPath.length > 0) {
    return {
      ...base,
      label: "A step's frame is not one the Apty Client is built to run in",
      status: "unknown",
      candidate: true,
      reason: `The item's frame path leads into ${onPath[0]}, which the Client's content scripts do not cover, so the player cannot look for the element there.`,
      fix,
      evidence,
    };
  }
  return {
    ...base,
    label: `${uncovered.length} cross-origin frame(s) are not ones the Apty Client runs in`,
    status: "info",
    reason:
      "Apty content inside these frames does not load. If none of them holds a step, tooltip or validation, this does not matter.",
    fix,
    evidence,
  };
}

/** What in a pattern Chrome refuses, or for an unknown shape the character no test covered. */
function whyRefused(r: RejectedUrl5x): string {
  const [, scheme = "", host = ""] =
    /^([^:]*):\/\/([^/]*)\/\*$/.exec(r.pattern) ?? [];
  if (!PATTERN_SCHEMES.has(scheme)) {
    return `its scheme "${scheme}" is not one Chrome takes in a pattern (http, https, file or ftp, in lower case)`;
  }
  if (host.startsWith("[")) return "its host is not a valid IPv6 address";
  if (host.includes("*") && host !== "*" && !/^\*\.[^*]+$/.test(host)) {
    return "its host has a * Chrome does not accept (only a whole * or a leading *. is allowed)";
  }
  const odd = [...host].find(
    (c) =>
      REFUSED_IN_HOST.includes(c) ||
      !(
        /[a-z0-9*]/i.test(c) ||
        c.charCodeAt(0) > 0x7f ||
        ACCEPTED_IN_HOST.includes(c)
      ),
  );
  return r.verdict === "refused"
    ? `its host has ${JSON.stringify(odd ?? "")}, which Chrome does not accept in a pattern`
    : `its host has ${JSON.stringify(odd ?? "")}, which the Agent has not seen Chrome accept or refuse`;
}

/**
 * ADM5-04: an environment URL whose built pattern Chrome refuses. The
 * Client build lists every Client-mode application's URLs, so one such URL
 * anywhere in the tenant stops every Client built since from loading.
 */
export function rejectedPatternFinding5x(
  evidence: ClientEvidence,
  symptoms: readonly SymptomId[],
): Finding | undefined {
  const rejected = rejectedPatterns5x(evidence);
  const sureOnes = rejected.filter((r) => r.verdict === "refused" && r.current);
  const first = sureOnes[0] ?? rejected[0];
  if (!first) return undefined;
  const sure = sureOnes.length > 0;
  // asset-downloads.service.ts:335: the build leaves out Injected-mode applications, which app-urls.json does not mark.
  const other = first.current
    ? ""
    : ` It is application ${first.applicationId}'s URL: if that application is in Client mode, the build includes it; app-urls.json does not say, and the build leaves out Injected-mode applications.`;
  return {
    ruleId: "LD5-ADM5-04" as RuleId,
    condition: "ADM5-04",
    group: (groupsForVersion(symptoms, "5.x").includes("Load")
      ? "Load"
      : "Element") as CheckGroup,
    subject: "client-match-patterns",
    label: sure
      ? `An environment URL makes the Apty Client build one Chrome will not load (${first.pattern})`
      : `An environment URL may make the Apty Client build one Chrome will not load (${first.pattern})`,
    status: sure ? "fail" : "unknown",
    ...(sure ? {} : { candidate: true }),
    reason: `The Client is built with <scheme>://<host>/* for every environment URL of the tenant's Client-mode applications. "${first.url}" gives ${first.pattern}: ${whyRefused(first)}. Chrome refuses an extension with one such pattern, so a Client built since the URL was added does not install or update, and an installed one stays on its older build.${other}`,
    fix: "In Admin, Application settings → Configuration → Environments, write the URL with its exact host, or a leading *. for its subdomains (for example https://*.example.com/), then rebuild and publish the Apty Client.",
    evidence: rejected
      .slice(0, MAX_LISTED)
      .map(
        (r) =>
          `app-urls.json: application ${r.applicationId}: "${r.url}" builds ${r.pattern}`,
      ),
  };
}
