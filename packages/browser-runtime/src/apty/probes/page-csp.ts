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
    const parts = policy.split(";").map((d) => d.trim().toLowerCase());
    const directive =
      parts.find((d) => d.startsWith("script-src ") || d === "script-src") ??
      parts.find((d) => d.startsWith("default-src ") || d === "default-src");
    if (directive === undefined) continue;
    limited = true;
    const inline =
      directive.includes("'unsafe-inline'") &&
      !/'nonce-|'sha(256|384|512)-|'strict-dynamic'/.test(directive);
    if (!directive.includes("'unsafe-eval'") && !inline) return true;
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
    const parts = policy.split(";").map((d) => d.trim().toLowerCase());
    const pick = (name: string) =>
      parts.find((d) => d === name || d.startsWith(`${name} `)) ??
      parts.find((d) => d === "default-src" || d.startsWith("default-src "));
    const inline = (d: string) =>
      d.includes("'unsafe-inline'") &&
      !/'nonce-|'sha(256|384|512)-|'strict-dynamic'/.test(d);
    const script = pick("script-src");
    if (script !== undefined) {
      limit("eval", script.includes("'unsafe-eval'"));
      limit("inlineScript", inline(script));
    }
    const style = pick("style-src");
    if (style !== undefined) limit("inlineStyle", inline(style));
  }
  if (policies.length > 0) {
    out.eval ??= true;
    out.inlineScript ??= true;
    out.inlineStyle ??= true;
  }
  return out;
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
