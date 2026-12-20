/**
 * ADM5-02: whether the installed 5.x Apty Client is the tenant's latest
 * published build. Admin's GPO publish signs the build and writes the
 * tenant's `update.xml` (appid and version) to Apty's content host, and
 * stamps that URL into the build's `update_url`
 * (`extension/gpo-publish.service.ts:71-90`); Chrome installs a newer
 * version from it on its own schedule. `chrome.management` gives the
 * installed version and update URL once the SE granted `management`; its
 * `hostPermissions` do not list the content-script hosts (checked in
 * Chromium, 2026-12-20), so the built URLs themselves cannot be read.
 */
import { clientCandidates } from "./apty-clients.js";

export interface ClientUpdate {
  installed: string;
  /**
   * `read`: the update file names a version for this Client;
   * `not-listed`: it does not list this Client;
   * `unread`: it could not be read;
   * `not-apty`: its update URL is not on Apty's hosts, so the Agent does not read it;
   * `no-update-url`: the Client has none (a zip loaded by hand).
   */
  state: "read" | "not-listed" | "unread" | "not-apty" | "no-update-url";
  published?: string;
  installType?: string;
  /** The `tenant-<id>` segment of the update URL (`asset-downloads.service.ts:410-416`). */
  tenant?: string;
}

const FETCH_MS = 5_000;
const MAX_BYTES = 64 * 1024;

const isAptyHost = (url: URL) =>
  url.protocol === "https:" &&
  (url.hostname === "apty.ai" || url.hostname.endsWith(".apty.ai"));

/**
 * The version `update.xml` gives the app `appId`: `<app appid=…><updatecheck … version=…/>`.
 * @internal
 */
export function updateXmlVersion(
  xml: string,
  appId: string,
): string | undefined {
  for (const app of xml.matchAll(/<app\b([^>]*)>([\s\S]*?)<\/app>/g)) {
    const id = /\bappid\s*=\s*["']([^"']+)["']/.exec(app[1] ?? "")?.[1];
    if (id !== appId) continue;
    const check = /<updatecheck\b([^>]*)\/?>/.exec(app[2] ?? "")?.[1] ?? "";
    return /\bversion\s*=\s*["']([0-9.]+)["']/.exec(check)?.[1];
  }
  return undefined;
}

/** Compares dotted versions part by part, as Chrome does; undefined when either is not one. */
export function compareVersions(a: string, b: string): number | undefined {
  const version = /^\d+(?:\.\d+)*$/;
  if (!version.test(a) || !version.test(b)) return undefined;
  const as = a.split(".").map(Number);
  const bs = b.split(".").map(Number);
  for (let i = 0; i < Math.max(as.length, bs.length); i++) {
    const diff = (as[i] ?? 0) - (bs[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** The body as text, or undefined once it passes MAX_BYTES, read no further. */
async function cappedText(response: Response): Promise<string | undefined> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function readUpdateXml(
  url: string,
  fetchImpl: typeof fetch,
): Promise<string | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) return undefined;
    return await cappedText(response);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The installed Client's version against its update file; undefined without `management`.
 * @internal
 */
export async function clientUpdateOf(
  extensionId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ClientUpdate | undefined> {
  let info: chrome.management.ExtensionInfo;
  try {
    if (!(await chrome.permissions.contains({ permissions: ["management"] }))) {
      return undefined;
    }
    info = await chrome.management.get(extensionId);
  } catch {
    return undefined;
  }
  const base = {
    installed: info.version,
    ...(info.installType ? { installType: info.installType } : {}),
  };
  if (!info.updateUrl) return { ...base, state: "no-update-url" };
  let url: URL;
  try {
    url = new URL(info.updateUrl);
  } catch {
    return { ...base, state: "not-apty" };
  }
  if (!isAptyHost(url)) return { ...base, state: "not-apty" };
  const tenant = /\/(tenant-[\w-]+)\/update\.xml$/.exec(url.pathname)?.[1];
  const known = { ...base, ...(tenant ? { tenant } : {}) };
  const xml = await readUpdateXml(url.href, fetchImpl);
  if (xml === undefined) return { ...known, state: "unread" };
  const published = updateXmlVersion(xml, extensionId);
  return published
    ? { ...known, state: "read", published }
    : { ...known, state: "not-listed" };
}

/** ADM5-02 for the tab's 5.x Client: the one the page names, else the one `management` finds. */
export async function clientUpdateOnTab(
  pageClientId: string | undefined,
): Promise<ClientUpdate | undefined> {
  const candidates = await clientCandidates();
  const id =
    candidates.find((c) => c.id === pageClientId)?.id ??
    candidates.find((c) => c.version === "5.x")?.id;
  return id ? clientUpdateOf(id) : undefined;
}
