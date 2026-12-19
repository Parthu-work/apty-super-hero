/**
 * The page's Content-Security-Policy as the browser enforces it
 * (AUDIT-CORRECTIONS B3): the response header of the tab's document, read
 * in the service worker with `webRequest` (already granted), and the
 * page's `<meta http-equiv>` policy. Only the CSP values are kept, per tab,
 * in memory. With neither, whether scripts can run is "?" (never allowed).
 */

const MESSAGE = "apty-debug-agent:page-csp";
const MAX_POLICY = 8192;

/**
 * Each policy a response sets, from its CSP headers (report-only ones do not block).
 * @internal
 */
export function policiesFromHeaders(
  headers: ReadonlyArray<{ name: string; value?: string }> | undefined,
): string[] {
  return (headers ?? [])
    .filter((h) => h.name.toLowerCase() === "content-security-policy")
    .flatMap((h) => (h.value ?? "").split(","))
    .map((p) => p.trim().slice(0, MAX_POLICY))
    .filter(Boolean);
}

type Directives = ReadonlyMap<string, readonly string[]>;

/** One policy's directives, lower-cased; a repeated directive is ignored, as the browser does. */
function directivesOf(policy: string): Directives {
  const out = new Map<string, string[]>();
  for (const part of policy.split(";")) {
    const [name, ...tokens] = part.trim().toLowerCase().split(/\s+/);
    if (name && !out.has(name)) out.set(name, tokens.filter(Boolean));
  }
  return out;
}

/** The directive that governs a fetch: the first of its fallback chain the policy sets. */
function effective(
  directives: Directives,
  chain: readonly string[],
): { name: string; sources: readonly string[] } | undefined {
  for (const name of chain) {
    const sources = directives.get(name);
    if (sources) return { name, sources };
  }
  return undefined;
}

export const FETCH_CHAINS = {
  script: ["script-src-elem", "script-src", "default-src"],
  connect: ["connect-src", "default-src"],
  frame: ["frame-src", "child-src", "default-src"],
  font: ["font-src", "default-src"],
} as const;

const SCRIPT = ["script-src", "default-src"] as const;
const STYLE_ELEM = ["style-src-elem", "style-src", "default-src"] as const;

/** `'unsafe-inline'` counts only with no nonce or hash in the same list, nor `'strict-dynamic'` in a script list. */
const inlineAllowed = (sources: readonly string[], script: boolean) =>
  sources.includes("'unsafe-inline'") &&
  !sources.some(
    (s) =>
      /^'(nonce-|sha(256|384|512)-)/.test(s) ||
      (script && s === "'strict-dynamic'"),
  );

/**
 * Whether the policies stop a script the player adds at run time: one that
 * needs `unsafe-eval` and, for its fallback, inline scripts. Every policy
 * applies, so one that blocks is enough. Undefined with no policy, or none
 * that limits scripts.
 * @internal
 */
export function cspBlocksEval(
  policies: readonly string[],
): boolean | undefined {
  let limited = false;
  for (const policy of policies) {
    const directives = directivesOf(policy);
    const evalList = effective(directives, SCRIPT);
    const inlineList = effective(directives, FETCH_CHAINS.script);
    if (!evalList && !inlineList) continue;
    limited = true;
    const evals = evalList?.sources.includes("'unsafe-eval'") ?? true;
    const inline = inlineList ? inlineAllowed(inlineList.sources, true) : true;
    if (!evals && !inline) return true;
  }
  return limited ? false : undefined;
}

export interface CspAllows {
  /** `unsafe-eval` in the script policy: `Function` and `eval` run. */
  eval?: boolean;
  /** Inline `<script>` elements run (`unsafe-inline` with no nonce or hash). */
  inlineScript?: boolean;
  /** Inline `<style>` elements apply. */
  inlineStyle?: boolean;
}

/**
 * What every policy together allows (SE flow WP16, SCR-12): one policy that
 * forbids is enough. A capability no policy limits is left out: it is
 * allowed only when some policy is known, and "?" with none.
 * @internal
 */
export function cspAllows(policies: readonly string[]): CspAllows {
  const out: CspAllows = {};
  const limit = (key: keyof CspAllows, allowed: boolean) => {
    out[key] = (out[key] ?? true) && allowed;
  };
  for (const policy of policies) {
    const directives = directivesOf(policy);
    const evalList = effective(directives, SCRIPT);
    if (evalList) limit("eval", evalList.sources.includes("'unsafe-eval'"));
    const script = effective(directives, FETCH_CHAINS.script);
    if (script) limit("inlineScript", inlineAllowed(script.sources, true));
    const style = effective(directives, STYLE_ELEM);
    if (style) limit("inlineStyle", inlineAllowed(style.sources, false));
  }
  if (policies.length > 0) {
    out.eval ??= true;
    out.inlineScript ??= true;
    out.inlineStyle ??= true;
  }
  return out;
}

/**
 * The policies the page enforces: its header's, once the service worker saw
 * the document (`headerRead`), and each `<meta>` policy.
 */
export interface PageCsp {
  policies: string[];
  headerRead: boolean;
}

/** CSP3 scheme-part match: `http:` also allows `https:`, `ws:` allows the secure and HTTP schemes. */
function schemeMatches(source: string, scheme: string): boolean {
  return (
    source === scheme ||
    (source === "http" && scheme === "https") ||
    (source === "ws" && ["wss", "http", "https"].includes(scheme)) ||
    (source === "wss" && scheme === "https")
  );
}

const DEFAULT_PORT: Record<string, string> = {
  http: "80",
  https: "443",
  ws: "80",
  wss: "443",
};

const schemeOf = (url: URL) => url.protocol.slice(0, -1);
const portOf = (url: URL) => url.port || DEFAULT_PORT[schemeOf(url)] || "";

const HOST_SOURCE =
  /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*|(?:\*\.)?[^:/*]+)(?::(\d+|\*))?(\/[^?#]*)?$/;

/** Whether one source expression allows a URL, for a page at `self`. */
function sourceAllows(source: string, url: URL, self: URL | undefined) {
  const scheme = schemeOf(url);
  if (source === "*") return ["http", "https", "ws", "wss"].includes(scheme);
  if (source === "'self'") {
    if (!self || self.hostname !== url.hostname) return false;
    if (!schemeMatches(schemeOf(self), scheme)) return false;
    return (
      portOf(self) === portOf(url) ||
      (self.port === "" && url.port === "" && scheme !== schemeOf(self))
    );
  }
  if (source.startsWith("'")) return false;
  if (/^[a-z][a-z0-9+.-]*:$/.test(source)) {
    return schemeMatches(source.slice(0, -1), scheme);
  }
  const host = HOST_SOURCE.exec(source);
  if (!host) return false;
  const [, sourceScheme, hostPart = "", port, path] = host;
  if (sourceScheme) {
    if (!schemeMatches(sourceScheme, scheme)) return false;
  } else if (!schemeMatches(self ? schemeOf(self) : "https", scheme)) {
    return false;
  }
  if (hostPart.startsWith("*.")) {
    if (!url.hostname.endsWith(hostPart.slice(1))) return false;
  } else if (hostPart !== "*" && hostPart !== url.hostname) {
    return false;
  }
  if (port === undefined) {
    if (url.port !== "") return false;
  } else if (
    port !== "*" &&
    port !== portOf(url) &&
    !(port === "80" && scheme === "https" && url.port === "")
  ) {
    return false;
  }
  if (path && path !== "/") {
    const wanted = decodeURIComponent(path);
    const actual = decodeURIComponent(url.pathname);
    return wanted.endsWith("/") ? actual.startsWith(wanted) : actual === wanted;
  }
  return true;
}

export interface CspDecision {
  /** Undefined: no policy forbids it, but the header was not read. */
  allowed?: boolean;
  /** The directive that forbids it, as the policy names it (a fallback such as `default-src` included). */
  directive?: string;
}

function decide(
  csp: PageCsp | undefined,
  blocks: (directives: Directives) => string | undefined,
): CspDecision {
  if (!csp) return {};
  for (const policy of csp.policies) {
    const directive = blocks(directivesOf(policy));
    if (directive) return { allowed: false, directive };
  }
  return csp.headerRead ? { allowed: true } : {};
}

/**
 * Whether every policy lets the page load `url` under a fetch directive's
 * chain. A script list with `'strict-dynamic'` trusts a script a trusted
 * script adds, so `trustedLoader` says the script that adds it ran.
 */
export function cspAllowsUrl(
  csp: PageCsp | undefined,
  chain: readonly string[],
  url: string,
  pageUrl: string | undefined,
  options: { trustedLoader?: boolean } = {},
): CspDecision {
  let target: URL;
  let self: URL | undefined;
  try {
    target = new URL(url);
    self = pageUrl ? new URL(pageUrl) : undefined;
  } catch {
    return {};
  }
  return decide(csp, (directives) => {
    const list = effective(directives, chain);
    if (!list) return undefined;
    if (options.trustedLoader && list.sources.includes("'strict-dynamic'")) {
      return undefined;
    }
    return list.sources.some((s) => sourceAllows(s, target, self))
      ? undefined
      : list.name;
  });
}

/** Whether every policy applies an inline `<style>` element with no nonce. */
export function cspAllowsInlineStyle(csp: PageCsp | undefined): CspDecision {
  return decide(csp, (directives) => {
    const list = effective(directives, STYLE_ELEM);
    if (!list) return undefined;
    return inlineAllowed(list.sources, false) ? undefined : list.name;
  });
}

export interface TrustedTypesDecision extends CspDecision {
  /**
   * The policies let the page create a policy named `default`, which the
   * browser passes every plain string through: whether the page made one is
   * not read.
   */
  defaultPolicyPossible?: boolean;
}

/** Whether the policies leave plain strings usable in HTML and script sinks (`require-trusted-types-for 'script'`). */
export function cspTrustedTypes(
  csp: PageCsp | undefined,
): TrustedTypesDecision {
  const verdict = decide(csp, (directives) =>
    directives.get("require-trusted-types-for")?.includes("'script'")
      ? "require-trusted-types-for"
      : undefined,
  );
  if (verdict.allowed !== false || !csp) return verdict;
  const defaultPolicyPossible = csp.policies.every((policy) => {
    const names = directivesOf(policy).get("trusted-types");
    return (
      names === undefined || names.includes("default") || names.includes("*")
    );
  });
  return { ...verdict, defaultPolicyPossible };
}

/**
 * Each `<meta http-equiv>` policy of the document, read in the isolated
 * world. Serialised on its own by `chrome.scripting`.
 */
export function cspMetaPoliciesInPage(): string[] {
  return Array.from(
    document.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]'),
    (m) => (m.getAttribute("content") ?? "").slice(0, 8192),
  )
    .filter((p) => p.trim() !== "")
    .slice(0, 10);
}

/** The page's policies from the header and its `<meta>` policies; undefined when neither is known. */
export async function pageCspOf(
  tabId: number,
  metaPolicies: readonly string[],
): Promise<PageCsp | undefined> {
  const header = await headerPoliciesOfTab(tabId);
  if (header === undefined && metaPolicies.length === 0) return undefined;
  return {
    policies: [...(header ?? []), ...metaPolicies],
    headerRead: header !== undefined,
  };
}

/** What the page's header and `<meta>` policies allow; empty when neither is known. */
export async function pageCspAllows(
  tabId: number,
  metaPolicy: string | undefined,
): Promise<CspAllows> {
  const header = (await headerPoliciesOfTab(tabId)) ?? [];
  return cspAllows([...header, ...(metaPolicy ? [metaPolicy] : [])]);
}

const byTab = new Map<number, string[]>();

/**
 * In the service worker: keep the CSP header policies of each tab's
 * document, answer the side panel's question, and forget a closed tab.
 */
export function startPageCspWatch(): void {
  chrome.webRequest.onHeadersReceived.addListener(
    (details) => {
      if (details.tabId < 0) return undefined;
      byTab.set(details.tabId, policiesFromHeaders(details.responseHeaders));
      return undefined;
    },
    { urls: ["<all_urls>"], types: ["main_frame"] },
    ["responseHeaders"],
  );
  chrome.tabs.onRemoved.addListener((tabId) => {
    byTab.delete(tabId);
  });
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (
      sender.id !== chrome.runtime.id ||
      (message as { type?: unknown } | null)?.type !== MESSAGE
    ) {
      return false;
    }
    const tabId = (message as { tabId?: unknown }).tabId;
    sendResponse({
      policies: typeof tabId === "number" ? byTab.get(tabId) : undefined,
    });
    return false;
  });
}

/**
 * The tab's CSP header policies, from the service worker; undefined when it saw no document for the tab.
 * @internal
 */
export async function headerPoliciesOfTab(
  tabId: number,
): Promise<string[] | undefined> {
  try {
    const answer = (await chrome.runtime.sendMessage({
      type: MESSAGE,
      tabId,
    })) as { policies?: unknown } | undefined;
    return Array.isArray(answer?.policies)
      ? answer.policies.filter((p): p is string => typeof p === "string")
      : undefined;
  } catch {
    return undefined;
  }
}

/** Whether the page's CSP blocks the player's added scripts, from the header and the `<meta>` policies. */
export async function pageCspBlocksEval(
  tabId: number,
  metaPolicy: string | undefined,
): Promise<boolean | undefined> {
  const header = (await headerPoliciesOfTab(tabId)) ?? [];
  return cspBlocksEval([...header, ...(metaPolicy ? [metaPolicy] : [])]);
}
