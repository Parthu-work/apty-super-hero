/**
 * G3 (design, section 4.9): whether the main document's Content Security
 * Policy lets the Apty script host load scripts. The header (from the
 * service worker's network watch) wins over `<meta http-equiv>`; with
 * neither, the gate is `unverified`, never clear.
 */
import type { CspFact } from "./types.js";

/** The 5.x player's script host, as `diagnosis/apty-files.ts` names it to the SE; a tenant on another host passes its own. */
export const DEFAULT_APTY_SCRIPT_HOST = "client.app.apty.ai";

function directiveSources(policy: string): string[] | null {
  const directives = policy
    .split(";")
    .map((d) => d.trim().toLowerCase().split(/\s+/))
    .filter((parts) => parts[0]);
  const pick = (name: string) => directives.find((parts) => parts[0] === name);
  const directive =
    pick("script-src-elem") ?? pick("script-src") ?? pick("default-src");
  return directive ? directive.slice(1) : null;
}

function sourceAllowsHost(source: string, host: string): boolean {
  if (source === "*" || source === "https:") return true;
  const match = /^(?:https?:\/\/)?(\*\.)?([^/:]+)(?::\d+|:\*)?(?:\/.*)?$/.exec(
    source,
  );
  if (!match || source.startsWith("'")) return false;
  const [, wildcard, sourceHost] = match;
  if (!sourceHost) return false;
  return wildcard ? host.endsWith(`.${sourceHost}`) : host === sourceHost;
}

/** Every policy must allow the host; `'strict-dynamic'` makes a policy ignore host sources, so it does not. */
export function policiesAllowScriptHost(
  policies: readonly string[],
  host: string,
): boolean | undefined {
  const target = host.toLowerCase();
  let limited = false;
  for (const policy of policies) {
    const sources = directiveSources(policy);
    if (!sources) continue;
    limited = true;
    if (sources.includes("'strict-dynamic'")) return false;
    if (!sources.some((source) => sourceAllowsHost(source, target))) {
      return false;
    }
  }
  return limited ? true : undefined;
}

export function readinessCspFact(
  headerPolicies: readonly string[] | undefined,
  metaPolicy: string | null | undefined,
  host: string = DEFAULT_APTY_SCRIPT_HOST,
): CspFact {
  if (headerPolicies && headerPolicies.length > 0) {
    const allows = policiesAllowScriptHost(
      [...headerPolicies, ...(metaPolicy ? [metaPolicy] : [])],
      host,
    );
    if (allows !== undefined) {
      return { status: allows ? "allows" : "blocks", source: "network" };
    }
  }
  if (metaPolicy) {
    const allows = policiesAllowScriptHost([metaPolicy], host);
    if (allows !== undefined) {
      return { status: allows ? "allows" : "blocks", source: "meta" };
    }
  }
  if (headerPolicies !== undefined || metaPolicy) {
    // A policy was read and none limits scripts.
    return { status: "allows", source: headerPolicies ? "network" : "meta" };
  }
  return { status: "unverified" };
}
