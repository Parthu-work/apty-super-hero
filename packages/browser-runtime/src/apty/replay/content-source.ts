/**
 * The Agent's own reader of Apty's published content (replay): the GET
 * requests the Apty player makes to its content host, made from the side
 * panel (the MCP bridge runs the same code in the service worker), for a
 * tenant, application and environment taken from the page or given by the
 * SE. See docs/development/replay-network-source.md.
 *
 * - Hosts: every host, from the page, the SE, a tool call or the policy,
 *   passes `checkContentHost` (AUDIT-CORRECTIONS A1); never one from free text.
 * - Requests: GET only, no credentials, no redirects, a file from the
 *   catalogue only, with the player's own `?timestamp=` when it can be
 *   reproduced (5.x `file-timestamp.ts`). The time limit covers the whole
 *   body; bodies are read with a byte cap per file and per case, and closing
 *   the case aborts what is under way (A2).
 * - Bodies: the body deny list first, then the same redaction as the
 *   Client's record (`readResourceBody`); kept in memory for the case only.
 */
import {
  APTY_CONTENT_DOMAIN,
  type AptyContentContext,
  type AptyContentSource,
  type AptyContextFailure,
  type AptyContextInput,
  type AptyContextResult,
  type AptyFetchFailure,
  type AptyFileExtra,
  type AptyFileResult,
  type AptyFileScope,
  type AptyFileSpec,
  adapterFor,
  checkContentHost,
  contentBaseOf,
  type EnvironmentMatch,
  fileTimestamp5x,
  httpFailure,
  type RegexOutcome,
  regexPatterns4x,
  versionFromIds,
  versionOfContentHost,
} from "@apty/agent-core";
import { rememberCaseIds } from "../case-run/known-ids.js";
import { readResourceBody } from "../extension-network-inspector.js";
import { asRelease, type PlayerRelease } from "../probes/player-release.js";
import type { AptyPage, AptyPageConfig } from "../probes/tab-page.js";
import { type RegexRunner, regexRunner } from "../regex/runner.js";
import { matchingDenyEntry } from "../resource-body-utils.js";
import { APP_SCOPED, filePath, filesOf } from "./catalogue.js";
import { checkSchema } from "./schemas.js";

export interface ReplayFetchOptions {
  /** Ask the host again (Re-check), with a conditional request when the cache has a validator. */
  fresh?: boolean;
  /** With `fresh`: a copy fetched less than this long ago is reused (a case's first pass, after its intake read). */
  reuseWithinMs?: number;
}

export interface ReplaySource extends AptyContentSource {
  fetchFile(
    context: AptyContentContext,
    file: string,
    extra?: AptyFileExtra,
    options?: ReplayFetchOptions,
  ): Promise<AptyFileResult>;
  /** The case is closed: abort every request under way and drop every cached body. */
  clear(): void;
}

export interface ReplayDeps {
  /** The tab's Apty config; absent when the SE gives every ID. */
  page?: AptyPage;
  /** Origins the organization policy allows besides the page's own content URL. */
  policyOrigins?: () => Promise<readonly string[]>;
  denyList?: () => Promise<readonly string[]>;
  /** Whether the Agent may read Apty's published files at all; asked before every read. */
  readsOn?: () => Promise<boolean>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** For the whole request, body included. */
  timeoutMs?: number;
  maxFileBytes?: number;
  maxCaseBytes?: number;
  /** Aborts every request of the case, as `clear()` does. */
  signal?: AbortSignal;
  /** The installed Client's release by its extension ID (the optional `management` permission). */
  clientRelease?: (extensionId: string) => Promise<PlayerRelease | undefined>;
  /** Runs 4.x URL patterns as RegExps in a worker with a time limit; the extension's by default. */
  regex?: RegexRunner;
}

/** @internal */
export const MAX_REPLAY_FILE_BYTES = 5_000_000;
/** @internal */
const MAX_REPLAY_CASE_BYTES = 25_000_000;
const DEFAULT_TIMEOUT_MS = 10_000;
/**
 * How long a case reuses a file's copy, or its not-published answer, without
 * asking the host: one check run's reads share it. A question after that asks
 * again (conditionally, so an unchanged file is a 304), as the player reads
 * the files again on every page load: a publish since is not missed.
 */
const CASE_REUSE_MS = 60_000;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The 5.x player's `?timestamp=` for a file (agent-core `fileTimestamp5x`,
 * the player's `getFileTimestamp`).
 * @internal
 */
export const fileTimestamp = (
  contentConfig: unknown,
  path: readonly string[],
  now: () => number,
): number => fileTimestamp5x(contentConfig, path, now());

/** A 5.x app-urls row lists environments as an array of `{id}`, a 4.x one as an object keyed by number. */
const hasEnvironment = (app: Rec, environmentId: string) =>
  Array.isArray(app.environments)
    ? app.environments.some((e) => isRec(e) && e.id === environmentId)
    : isRec(app.environments) && environmentId in app.environments;

/** 5.x CloudFront answers an unpublished file with 200 and `{"status":404,"message":"Not Found"}` (`axios-client.ts`; verified live 2026-12-05); a bare 404 is handled apart, as 4.x's server side is NOT VERIFIED. */
export const isNotFoundBody = (json: unknown) =>
  isRec(json) && json.status === 404;

interface CacheEntry {
  result: AptyFileResult & { ok: true };
  etag?: string;
  lastModified?: string;
}

const fail = (
  file: string,
  failure: AptyFetchFailure,
  detail: string,
  extra: { path?: string; httpStatus?: number } = {},
): AptyFileResult => ({ ok: false, file, failure, detail, ...extra });

/**
 * Refusals the 4.x player may not get: the widget SSO Lambda asks every
 * tenant for its cookie (apty-assist
 * `widget-authentication-lambda/src/services/tenant-config-service.ts:173-181`),
 * and a private bucket answers a missing key with 403.
 */
function httpDetail(
  version: AptyContentContext["version"],
  status: number,
): string {
  const answered = `The content host answered HTTP ${status}.`;
  if (version !== "4.x") return answered;
  if (status === 401) {
    return `${answered} The Agent sends no cookies (apty_client_token), so a host that asks for the widget SSO login refuses it; the signed-in player may be served.`;
  }
  return status === 403
    ? `${answered} A private bucket also answers 403 for a file that was never published.`
    : answered;
}

type BodyRead =
  | { ok: true; text: string }
  | { ok: false; reason: "file_limit" | "case_limit" | "stopped" };

/** What stopped a request: the case closing wins over the time limit. */
type Stop = "aborted" | "timeout";

const stoppedFailure = (
  file: string,
  stop: Stop,
  path: string,
): AptyFileResult =>
  stop === "aborted"
    ? fail(file, "aborted", "The case was closed before the answer arrived.", {
        path,
      })
    : fail(file, "timeout", "No complete answer within the time limit.", {
        path,
      });

export function createReplaySource({
  page,
  policyOrigins = async () => [],
  denyList = async () => [],
  readsOn = async () => true,
  fetchImpl = (input, init) => fetch(input, init),
  now = Date.now,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxFileBytes = MAX_REPLAY_FILE_BYTES,
  maxCaseBytes = MAX_REPLAY_CASE_BYTES,
  signal: externalSignal,
  clientRelease = async () => undefined,
  regex = regexRunner(),
}: ReplayDeps = {}): ReplaySource {
  const cache = new Map<string, CacheEntry>();
  /** Paths the host said hold nothing, and when: not asked again for CASE_REUSE_MS, or until `fresh`. */
  const unpublished = new Map<string, { failed: AptyFileResult; at: number }>();
  const markUnpublished = (key: string, failed: AptyFileResult) =>
    unpublished.set(key, { failed, at: now() });
  /** Requests under way: a second caller for the same file waits for the first instead of asking again. */
  const inFlight = new Map<string, Promise<AptyFileResult>>();
  /** Bases a context was resolved for: the only hosts `fetchFile` calls. */
  const allowedBases = new Set<string>();
  let caseController = new AbortController();
  let caseBytes = 0;

  /** A request's own signal: its time limit, the case closing, or the caller's signal. */
  function startCall() {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    const caseSignal = caseController.signal;
    const signals = [timeout.signal, caseSignal];
    if (externalSignal) signals.push(externalSignal);
    return {
      signal: AbortSignal.any(signals),
      stop: (): Stop | undefined =>
        caseSignal.aborted || externalSignal?.aborted
          ? "aborted"
          : timeout.signal.aborted
            ? "timeout"
            : undefined,
      end: () => clearTimeout(timer),
    };
  }

  async function request(
    url: string,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<Response | Error> {
    try {
      return await fetchImpl(url, {
        method: "GET",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        headers,
        signal,
      });
    } catch (error) {
      return error instanceof Error ? error : new Error("The request failed");
    }
  }

  /**
   * The body as text, read as a stream so no more than the per-file and
   * per-case byte caps is ever held, and stopped as soon as `signal` fires
   * (a stalled or slowly dripping body otherwise holds the request open).
   */
  async function readBody(
    response: Response,
    signal: AbortSignal,
  ): Promise<BodyRead> {
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxFileBytes) {
      await response.body?.cancel().catch(() => undefined);
      return { ok: false, reason: "file_limit" };
    }
    if (!response.body) return { ok: true, text: "" };
    const reader = response.body.getReader();
    const stopped = new Promise<"stopped">((resolve) => {
      if (signal.aborted) resolve("stopped");
      signal.addEventListener("abort", () => resolve("stopped"), {
        once: true,
      });
    });
    const decoder = new TextDecoder();
    let text = "";
    let fileBytes = 0;
    try {
      for (;;) {
        const next = await Promise.race([reader.read(), stopped]);
        if (next === "stopped") return { ok: false, reason: "stopped" };
        if (next.done) return { ok: true, text: text + decoder.decode() };
        fileBytes += next.value.byteLength;
        caseBytes += next.value.byteLength;
        if (fileBytes > maxFileBytes)
          return { ok: false, reason: "file_limit" };
        if (caseBytes > maxCaseBytes)
          return { ok: false, reason: "case_limit" };
        text += decoder.decode(next.value, { stream: true });
      }
    } catch {
      return { ok: false, reason: "stopped" };
    } finally {
      reader.cancel().catch(() => undefined);
    }
  }

  /** The player's `?timestamp=` for a file, from the version's content-config file(s). */
  async function timestampFor(
    context: AptyContentContext,
    file: string,
    scope: AptyFileScope,
  ): Promise<string> {
    const adapter = adapterFor(context.version);
    const at = now();
    const name = file.startsWith(APP_SCOPED)
      ? file.slice(APP_SCOPED.length)
      : file;
    if (
      adapter.contentConfigFiles.includes(file) ||
      !adapter.stampReadsConfigs(name, scope)
    ) {
      return adapter.timestamp({ file: name, scope, configs: {}, now: at });
    }
    const [tenant, application] = await Promise.all(
      adapter.contentConfigFiles.map((configFile) =>
        configFile.startsWith(APP_SCOPED) && !context.applicationId
          ? undefined
          : fetchFile(context, configFile),
      ),
    );
    return adapter.timestamp({
      file: name,
      scope,
      ...(context.applicationId
        ? { applicationId: context.applicationId }
        : {}),
      ...(context.environmentId
        ? { environmentId: context.environmentId }
        : {}),
      configs: {
        tenant: tenant?.ok ? tenant.json : undefined,
        application: application?.ok ? application.json : undefined,
      },
      now: at,
    });
  }

  /**
   * The query a file is asked with. Root files (B2) are not in content-config:
   * a language's strings take the player's release as `timestamp` (the
   * player busts that cache by its version, cdn.service.ts:337-344), now
   * when the release is unknown; the built-in themes take none
   * (cdn-reader-api.ts:151-155).
   */
  async function suffixFor(
    context: AptyContentContext,
    file: string,
    spec: AptyFileSpec,
  ): Promise<string> {
    if (spec.scope === "root") {
      if (!spec.name.startsWith("locales/")) return "";
      const release = context.playerRelease?.release ?? String(now());
      return `?timestamp=${encodeURIComponent(release)}`;
    }
    const timestamp = await timestampFor(context, file, spec.scope);
    return adapterFor(context.version).urlSuffix(timestamp);
  }

  function fetchFile(
    context: AptyContentContext,
    file: string,
    extra: AptyFileExtra = {},
    options: ReplayFetchOptions = {},
  ): Promise<AptyFileResult> {
    // Keyed by the URL, as the body cache is: checks name a tenant file such
    // as content-config.json with different application or environment IDs,
    // and while the first request is under way the cache cannot answer yet.
    const built = filePath(context, file, extra);
    if (!built.ok) return fetchFileOnce(context, file, extra, options);
    const key = JSON.stringify([
      context.contentURL.replace(/\/+$/, ""),
      built.path,
      options.fresh === true,
    ]);
    const pending = inFlight.get(key);
    if (pending) return pending;
    const started = fetchFileOnce(context, file, extra, options).finally(() =>
      inFlight.delete(key),
    );
    inFlight.set(key, started);
    return started;
  }

  /**
   * A script or style sheet: its raw text, kept for the checks on the device
   * and never shown or sent to a model (A8). The host's JSON not-found page
   * still reads as not published.
   */
  function textResult(
    file: string,
    path: string,
    httpStatus: number,
    raw: string,
    key: string,
  ): AptyFileResult {
    let notFound = false;
    try {
      notFound = isNotFoundBody(JSON.parse(raw));
    } catch {
      // Not JSON: the script itself.
    }
    if (notFound) {
      const failed = fail(
        file,
        "not_published",
        "The content host answered with its not-found page: nothing is published at this path.",
        { path, httpStatus },
      );
      markUnpublished(key, failed);
      return failed;
    }
    const result = {
      ok: true as const,
      file,
      path,
      httpStatus,
      text: raw,
      json: undefined,
      fetchedAt: now(),
      fromCache: false,
    };
    cache.set(key, { result });
    return result;
  }

  async function fetchFileOnce(
    context: AptyContentContext,
    file: string,
    extra: AptyFileExtra,
    { fresh = false, reuseWithinMs }: ReplayFetchOptions,
  ): Promise<AptyFileResult> {
    if (!(await readsOn())) {
      return fail(
        file,
        "reads_off",
        "Reading Apty's published files is turned off in Settings → Apty Integration.",
      );
    }
    const base = context.contentURL.replace(/\/+$/, "");
    if (!allowedBases.has(base)) {
      return fail(
        file,
        "host_not_allowed",
        "The content host is neither the page's Apty content URL nor one the organization policy allows.",
      );
    }
    const built = filePath(context, file, extra);
    if (!built.ok) return fail(file, built.failure, built.detail);
    rememberCaseIds(
      context.tenantId,
      context.applicationId,
      context.environmentId,
      extra.userId,
      extra.chatId,
    );
    const { path, spec } = built;
    const key = `${base}/${path}`;
    const cached = cache.get(key);
    const age = cached
      ? now() - cached.result.fetchedAt
      : Number.POSITIVE_INFINITY;
    const reusable = fresh
      ? reuseWithinMs !== undefined && age < reuseWithinMs
      : age < CASE_REUSE_MS;
    if (cached && reusable) {
      return { ...cached.result, fromCache: true };
    }
    const missing = unpublished.get(key);
    if (missing && !fresh && now() - missing.at < CASE_REUSE_MS) {
      return missing.failed;
    }
    unpublished.delete(key);

    const denied = matchingDenyEntry(key, await denyList());
    if (denied !== null) {
      return fail(
        file,
        "body_denied",
        `The URL matches "${denied}" in the body deny list (Settings → Data handling), so it was not requested.`,
        { path },
      );
    }
    const url = `${key}${await suffixFor(context, file, spec)}`;
    // The 4.x background's own header (send-request.ts:9-34); Injected mode's axios sends none.
    const headers: Record<string, string> =
      context.version === "4.x" && context.mode !== "injected"
        ? { AptyCustomHeaderKey: "AptyCustomHeaderValue" }
        : {};
    if (cached?.etag) headers["If-None-Match"] = cached.etag;
    if (cached?.lastModified)
      headers["If-Modified-Since"] = cached.lastModified;

    const started = now();
    let arrived = started;
    const timed = (result: AptyFileResult): AptyFileResult =>
      result.ok ? { ...result, durationMs: arrived - started } : result;
    const call = startCall();
    let raw: string;
    let response: Response | Error;
    try {
      response = await request(url, headers, call.signal);
      const stop = call.stop();
      if (stop) return stoppedFailure(file, stop, path);
      if (response instanceof Error) {
        return fail(file, "network", response.message, { path });
      }
      if (response.status === 304 && cached) {
        await response.body?.cancel().catch(() => undefined);
        const result = { ...cached.result, fetchedAt: now() };
        cache.set(key, { ...cached, result });
        return { ...result, fromCache: true };
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        const failed = fail(
          file,
          httpFailure(response.status),
          httpDetail(context.version, response.status),
          { path, httpStatus: response.status },
        );
        if (response.status === 404) markUnpublished(key, failed);
        return failed;
      }
      const body = await readBody(response, call.signal);
      if (!body.ok) {
        if (body.reason === "stopped") {
          return stoppedFailure(file, call.stop() ?? "aborted", path);
        }
        return fail(
          file,
          body.reason === "file_limit" ? "too_large" : "case_too_large",
          body.reason === "file_limit"
            ? `The file is over ${maxFileBytes} bytes, the limit for one file.`
            : `This case has read over ${maxCaseBytes} bytes of Apty content, the limit for one case.`,
          { path, httpStatus: response.status },
        );
      }
      raw = body.text;
      arrived = now();
    } finally {
      call.end();
    }
    if (spec.body === "text")
      return timed(textResult(file, path, response.status, raw, key));
    const read = await readResourceBody(
      {
        getResourceBody: async () => ({
          found: true,
          body: raw,
          base64Encoded: false,
        }),
      },
      {
        requestId: key,
        url: key,
        method: "GET",
        timestamp: now(),
        status: response.status,
        mimeType: "application/json",
      },
      [],
      { localOnly: true, withholdLongValues: true },
    );
    if (!("body" in read) || !read.body) {
      return fail(
        file,
        "too_large",
        ("refusal" in read && read.refusal) ||
          "The body is too large to redact safely.",
        {
          path,
          httpStatus: response.status,
        },
      );
    }
    let json: unknown;
    try {
      json = JSON.parse(read.body.text);
    } catch {
      return fail(file, "unparsable", "The body is not JSON.", {
        path,
        httpStatus: response.status,
      });
    }
    if (isNotFoundBody(json)) {
      const failed = fail(
        file,
        "not_published",
        "The content host answered with its not-found page: nothing is published at this path.",
        { path, httpStatus: response.status },
      );
      markUnpublished(key, failed);
      return failed;
    }
    const schema = checkSchema(context.version, spec.name, json);
    if (schema.checked && !schema.ok) {
      return fail(file, "schema_mismatch", schema.issue, {
        path,
        httpStatus: response.status,
      });
    }
    const result = {
      ok: true as const,
      file,
      path,
      httpStatus: response.status,
      text: read.body.text,
      json,
      ...(read.localOnly ? { localOnly: read.localOnly } : {}),
      ...(read.withheld ? { withheld: read.withheld } : {}),
      fetchedAt: now(),
      fromCache: false,
    };
    cache.set(key, {
      result,
      ...(response.headers.get("etag")
        ? { etag: response.headers.get("etag") as string }
        : {}),
      ...(response.headers.get("last-modified")
        ? { lastModified: response.headers.get("last-modified") as string }
        : {}),
    });
    return timed(result);
  }

  /** The content host for the case: the one given, else the page's, else the policy's only origin; each through the one gate. */
  async function contentBase(
    given: string | undefined,
    fromPage: string | undefined,
    version: AptyContentContext["version"],
    pageSelfHosted = false,
  ): Promise<
    | { ok: true; base: string }
    | {
        ok: false;
        failure: "host_not_allowed" | "host_missing";
        detail: string;
      }
  > {
    const allowed = await policyOrigins();
    const named = given ? (contentBaseOf(given) ?? given) : fromPage;
    if (named) {
      const verdict = checkContentHost(named, version, allowed);
      if (verdict.ok) return verdict;
      // A-25: the gate stays; only IT widens it.
      const detail =
        !given && pageSelfHosted
          ? `This page's Apty Client is self-hosted at ${named}, which is not an Apty content host. IT adds it to aptyContentOrigins in the organization policy so the Agent may read it.`
          : verdict.detail;
      return { ok: false, failure: "host_not_allowed", detail };
    }
    // A policy host on the other version's Apty domain is never this case's.
    const usable = allowed.filter((origin) => {
      const on = versionOfContentHost(origin);
      return on === undefined || on === version;
    });
    const [only, ...more] = usable;
    if (only && more.length === 0) {
      const verdict = checkContentHost(only, version, allowed);
      if (verdict.ok) return verdict;
    }
    const example = `https://client.app.${APTY_CONTENT_DOMAIN[version]}`;
    return {
      ok: false,
      failure: "host_missing",
      detail:
        more.length > 0
          ? "Several content hosts are allowed: name the one to use."
          : `No content host: the page shows no Apty config. Give the content host, such as ${example}, or paste the URL of a content file the player requested.`,
    };
  }

  /**
   * The page's player for the case: the one running the tenant the SE names,
   * else the one of the version the SE names, else the only one, else the
   * one the IDs' shape points to. Several players, of one version or both
   * (an SE with a 4.x and a 5.x Client installed), are each tried against
   * the page (`candidates`): only the one whose application is this page
   * runs here.
   */
  function pagePlayer(
    input: AptyContextInput,
    found: AptyPageConfig | undefined,
  ): { config?: AptyPageConfig; candidates?: AptyPageConfig[] } {
    if (!found) return {};
    const players = found.players ?? [found];
    const versionOf = (p: AptyPageConfig) => p.version ?? "5.x";
    const own = input.tenantId
      ? players.find((p) => p.tenantId === input.tenantId)
      : undefined;
    if (own) return { config: own };
    // IDs of the other version are another tenant's: the page's host is not theirs.
    const version = input.version ?? versionFromIds(input);
    const ofVersion = version
      ? players.filter((p) => versionOf(p) === version)
      : players;
    if (ofVersion.length <= 1) return { config: ofVersion[0] };
    return { candidates: ofVersion };
  }

  /**
   * Several Clients, of one version or both: the one whose application the
   * page's address picks, as only that Client's player runs there. None or
   * several matching is said with each tenant and its content host.
   */
  async function oneOf(
    input: AptyContextInput,
    candidates: AptyPageConfig[],
    found: AptyPageConfig,
  ): Promise<AptyContextResult> {
    const tried = await Promise.all(
      candidates.map(async (config) => ({
        config,
        result: await resolveWith(input, config, found),
      })),
    );
    // A typed tenant no Client runs resolves the same on Clients that share a host.
    const matched = [
      ...new Map(
        tried.flatMap((t) =>
          t.result.ok
            ? [
                [
                  JSON.stringify([
                    t.result.context.contentURL,
                    t.result.context.tenantId,
                    t.result.context.applicationId,
                    t.result.context.environmentId,
                  ]),
                  t,
                ] as const,
              ]
            : [],
        ),
      ).values(),
    ];
    if (matched.length === 1)
      return (matched[0] as (typeof tried)[number]).result;
    const versions = new Set(candidates.map((c) => c.version ?? "5.x"));
    const name = (c: AptyPageConfig) =>
      `${versions.size > 1 ? `${c.version ?? "5.x"} ` : ""}tenant ${c.tenantId} (${c.contentURL})`;
    const version = versions.size === 1 ? `${[...versions][0] as string} ` : "";
    if (matched.length > 1) {
      return {
        ok: false,
        failure: "ids_missing",
        detail: `This page matches an application of more than one ${version}Apty Client: ${matched
          .map((t) => name(t.config))
          .join(", ")}. Say which tenant to check: give its tenant ID.`,
      };
    }
    const failures = new Set(
      tried.map((t) => (t.result.ok ? undefined : t.result.failure)),
    );
    const [only] = failures;
    return {
      ok: false,
      failure: failures.size === 1 && only ? only : "ids_missing",
      detail: `No ${version}Apty Client on this page has an application that matches it: ${tried
        .map((t) => `${name(t.config)}: ${t.result.ok ? "" : t.result.detail}`)
        .join("; ")}`,
    };
  }

  const noMatch = (
    reason: "no_match" | "invalid_regex" | "regex_unchecked",
    regexWhy?: "timeout" | "unavailable",
  ): { ok: false; failure: AptyContextFailure; detail: string } => ({
    ok: false,
    failure:
      reason === "regex_unchecked" ? "ids_missing" : "no_environment_match",
    detail:
      reason === "regex_unchecked"
        ? `This tenant has the regex URL flag on, and one environment's URL ${regexWhy === "timeout" ? "pattern took too long to evaluate" : "pattern could not be evaluated here"}, so the environment the 4.x player picks is not known. Give the application and environment IDs.`
        : reason === "invalid_regex"
          ? "An environment URL pattern is invalid, so with the regex URL flag on the 4.x player matches no application on this page."
          : "No environment's URL pattern in app-urls.json matches this page.",
  });

  /**
   * The 4.x match, with each pattern run as a RegExp in the worker first
   * when the flag is on (owner decision, 2026-11-28), in the player's order
   * until one decides.
   */
  async function match4x(
    apps: unknown,
    pageUrl: string,
    regexOn: boolean,
  ): Promise<EnvironmentMatch> {
    const adapter = adapterFor("4.x");
    if (!regexOn) return adapter.matchEnvironment(apps, pageUrl, false);
    const outcomes = new Map<string, RegexOutcome>();
    for (const pattern of regexPatterns4x(apps)) {
      const outcome = await regex.test(pattern, pageUrl);
      outcomes.set(pattern, outcome);
      if (outcome !== "no_match") break;
    }
    return adapter.matchEnvironment(apps, pageUrl, true, (p) =>
      outcomes.get(p),
    );
  }

  /** The app-urls the player matches with: the page config's own list first (4.x), else app-urls.json. */
  async function appUrlsFor(
    context: AptyContentContext,
    config: AptyPageConfig | undefined,
  ): Promise<
    | { ok: true; apps: unknown; fromPage: boolean }
    | { ok: false; failure: AptyContextFailure; detail: string }
  > {
    // main.bootstrap.ts:276-285: an empty or missing embedded list falls back to app-urls.json.
    if (
      context.version === "4.x" &&
      Array.isArray(config?.appUrls) &&
      config.appUrls.length > 0
    ) {
      return { ok: true, apps: config.appUrls, fromPage: true };
    }
    const appUrls = await fetchFile(context, "app-urls.json");
    return appUrls.ok
      ? { ok: true, apps: appUrls.json, fromPage: false }
      : {
          ok: false,
          failure: appUrls.failure,
          detail: `app-urls.json: ${appUrls.detail}`,
        };
  }

  /** The 4.x regex flag from feature-flag.json, read from the context's host. */
  async function regexFlag4x(context: AptyContentContext): Promise<boolean> {
    const flags = await fetchFile(context, "feature-flag.json");
    return adapterFor("4.x").regexFlag(flags.ok ? flags.json : undefined);
  }

  /**
   * 4.x self-hosted with no application on the first match: the player stays
   * on the default host and matches again with that host's regex flag
   * (main.bootstrap.ts:138-149,296-303).
   */
  async function secondMatch4x(
    context: AptyContentContext,
    apps: unknown[],
    pageUrl: string,
    given: { environmentId?: string },
  ): Promise<AptyContextResult> {
    const match = await match4x(apps, pageUrl, await regexFlag4x(context));
    if (!match.ok) return noMatch(match.reason, match.regexWhy);
    const environmentId = given.environmentId ?? match.environmentId;
    const { applicationId } = match;
    if (adapterFor("4.x").idIssue({ applicationId, environmentId })) {
      return noMatch("no_match");
    }
    return {
      ok: true,
      context: {
        ...context,
        applicationId,
        environmentId,
        idsFrom: {
          ...context.idsFrom,
          environment: given.environmentId ? "given" : "url-match",
        },
      },
    };
  }

  /**
   * 4.x self-hosted (main.bootstrap.ts:138-150, 210; app.helper.ts:89-99):
   * the player picks the application and its `hostedContentUrl` with the
   * page config's own flag before it reads any feature flag, switches to
   * `{hostedContentUrl}/contents`, then picks the environment again inside
   * that application with the hosted feature flags, else environment 1.
   */
  async function selfHosted4x(
    context: AptyContentContext,
    config: AptyPageConfig,
    given: { applicationId?: string; environmentId?: string },
  ): Promise<AptyContextResult> {
    const adapter = adapterFor("4.x");
    const listed = await appUrlsFor(context, config);
    if (!listed.ok) return listed;
    const apps = Array.isArray(listed.apps) ? listed.apps : [];
    let app: Rec | undefined;
    if (given.applicationId) {
      app = apps.find(
        (a): a is Rec => isRec(a) && String(a.id) === given.applicationId,
      );
    } else {
      const pre = await match4x(
        apps,
        config.pageUrl,
        config.regExpUrlFlag === true,
      );
      if (!pre.ok) {
        return pre.reason === "regex_unchecked"
          ? noMatch(pre.reason, pre.regexWhy)
          : secondMatch4x(context, apps, config.pageUrl, given);
      }
      app = apps.find(
        (a): a is Rec => isRec(a) && String(a.id) === pre.applicationId,
      );
    }
    if (!app) return noMatch("no_match");
    const applicationId = String(app.id);
    const envs = isRec(app.environments) ? app.environments : {};
    let host = context.contentURL;
    const hostedOf = (env: string) => {
      const e = envs[env];
      return isRec(e) && typeof e.hostedContentUrl === "string"
        ? e.hostedContentUrl
        : undefined;
    };
    const pick = given.environmentId
      ? undefined
      : await match4x([app], config.pageUrl, config.regExpUrlFlag === true);
    const hosted = hostedOf(
      given.environmentId ?? (pick?.ok ? pick.environmentId : ""),
    );
    if (hosted) {
      const verdict = checkContentHost(
        `${hosted.replace(/\/+$/, "")}/contents`,
        "4.x",
        await policyOrigins(),
      );
      if (!verdict.ok) {
        return {
          ok: false,
          failure: "host_not_allowed",
          detail: verdict.detail,
        };
      }
      allowedBases.add(verdict.base);
      host = verdict.base;
    }
    const onHost: AptyContentContext = { ...context, contentURL: host };
    let environmentId = given.environmentId;
    if (!environmentId) {
      const env = await match4x(
        [app],
        config.pageUrl,
        await regexFlag4x(onHost),
      );
      if (!env.ok && env.reason !== "no_match") {
        return noMatch(env.reason, env.regexWhy);
      }
      environmentId = env.ok ? env.environmentId : "1";
    }
    const ids = adapter.idIssue({ applicationId, environmentId });
    if (ids) return noMatch("no_match");
    return {
      ok: true,
      context: {
        ...onHost,
        applicationId,
        environmentId,
        idsFrom: {
          ...context.idsFrom,
          environment: given.environmentId ? "given" : "url-match",
        },
      },
    };
  }

  /** The application and environment the player picks for the page, by the version's rules. */
  async function matchPage(
    context: AptyContentContext,
    config: AptyPageConfig | undefined,
  ): Promise<
    | { ok: true; match: EnvironmentMatch & { ok: true } }
    | { ok: false; failure: AptyContextFailure; detail: string }
  > {
    if (!config?.pageUrl) {
      return {
        ok: false,
        failure: "ids_missing",
        detail:
          "Give the application and environment IDs: there is no page URL to match.",
      };
    }
    const listed = await appUrlsFor(context, config);
    if (!listed.ok) return listed;
    const match =
      context.version === "4.x"
        ? await match4x(listed.apps, config.pageUrl, await regexFlag4x(context))
        : adapterFor(context.version).matchEnvironment(
            listed.apps,
            config.pageUrl,
            false,
          );
    return match.ok
      ? { ok: true, match }
      : noMatch(match.reason, match.regexWhy);
  }

  async function resolveContext(
    input: AptyContextInput = {},
  ): Promise<AptyContextResult> {
    const probe = page ? await page.probe().catch(() => undefined) : undefined;
    const found = probe?.ok ? probe.config : undefined;
    const chosen = pagePlayer(input, found);
    if (chosen.candidates && found) {
      return oneOf(input, chosen.candidates, found);
    }
    return resolveWith(input, chosen.config, found);
  }

  /** The context for one of the page's players, or none. */
  async function resolveWith(
    input: AptyContextInput,
    config: AptyPageConfig | undefined,
    found: AptyPageConfig | undefined,
  ): Promise<AptyContextResult> {
    const tenantId = input.tenantId ?? config?.tenantId;
    if (!tenantId) {
      return {
        ok: false,
        failure: page && !found ? "no_apty" : "ids_missing",
        detail: "No tenant ID: give one, or open a page where Apty runs.",
      };
    }
    const version =
      input.version ??
      config?.version ??
      (config ? "5.x" : versionFromIds({ ...input, tenantId }));
    if (!version) {
      return {
        ok: false,
        failure: "ids_missing",
        detail:
          "Say which Apty version this is (4.x or 5.x): the IDs fit neither version's shape.",
      };
    }
    const adapter = adapterFor(version);
    const shapeIssue = adapter.idIssue({ ...input, tenantId });
    if (shapeIssue) {
      return { ok: false, failure: "ids_missing", detail: shapeIssue };
    }
    const host = await contentBase(
      input.contentURL,
      config?.contentURL,
      version,
      config?.isSelfHosted === true,
    );
    if (!host.ok)
      return { ok: false, failure: host.failure, detail: host.detail };
    allowedBases.add(host.base);
    const given = asRelease(input.playerRelease);
    // The page's release belongs to the page's own tenant only; in Extension
    // mode it is the installed Client's, read with the management permission.
    const ownPage = config?.tenantId === tenantId ? config : undefined;
    const pageRelease =
      ownPage?.playerRelease ??
      (!given && ownPage?.mode === "extension" && ownPage.clientExtensionId
        ? await clientRelease(ownPage.clientExtensionId).catch(() => undefined)
        : undefined);
    const context: AptyContentContext = {
      version,
      contentURL: host.base,
      tenantId,
      ...(config ? { mode: config.mode } : {}),
      idsFrom: { tenant: input.tenantId ? "given" : "page" },
      ...(given
        ? { playerRelease: { release: given, from: "given" as const } }
        : pageRelease
          ? {
              playerRelease: {
                release: pageRelease.release,
                from: pageRelease.source,
              },
            }
          : {}),
    };
    if (version === "4.x" && config?.isSelfHosted && config.pageUrl) {
      return selfHosted4x(context, config, {
        ...(input.applicationId ? { applicationId: input.applicationId } : {}),
        ...(input.environmentId ? { environmentId: input.environmentId } : {}),
      });
    }
    if (input.applicationId && input.environmentId) {
      return {
        ok: true,
        context: {
          ...context,
          applicationId: input.applicationId,
          environmentId: input.environmentId,
          idsFrom: { ...context.idsFrom, environment: "given" },
        },
      };
    }
    if (input.environmentId) {
      const listed = await appUrlsFor(context, config);
      if (!listed.ok) return listed;
      const holding = (Array.isArray(listed.apps) ? listed.apps : []).filter(
        (a): a is Rec =>
          isRec(a) &&
          (!input.applicationId || String(a.id) === input.applicationId) &&
          hasEnvironment(a, input.environmentId as string),
      );
      // On the case's own page the application is the one its address picks
      // (intake.ts); only with no page to match does it follow from the
      // environment, else another application's environment would read that
      // application's files for this page.
      const page = ownPage?.pageUrl
        ? await matchPage(context, ownPage)
        : undefined;
      const apps = page?.ok
        ? holding.filter((a) => String(a.id) === page.match.applicationId)
        : holding;
      if (apps.length === 0 && holding.length > 0) {
        return {
          ok: false,
          failure: "no_environment_match",
          detail:
            "That environment is not one of the environments of the application this page runs in app-urls.json. Give its Application ID too to read another application, or clear the Environment ID so the page's address picks the environment.",
        };
      }
      if (apps.length !== 1) {
        return {
          ok: false,
          failure: apps.length === 0 ? "no_environment_match" : "ids_missing",
          detail:
            apps.length === 0
              ? "No application in app-urls.json has that environment."
              : "Several applications have that environment: give the application ID too.",
        };
      }
      const applicationId = String((apps[0] as Rec).id);
      if (adapter.idIssue({ applicationId })) return noMatch("no_match");
      return {
        ok: true,
        context: {
          ...context,
          applicationId,
          environmentId: input.environmentId,
          idsFrom: { ...context.idsFrom, environment: "given" },
        },
      };
    }
    const matched = await matchPage(context, config);
    if (!matched.ok) {
      return { ok: false, failure: matched.failure, detail: matched.detail };
    }
    const { match } = matched;
    if (
      (input.applicationId && match.applicationId !== input.applicationId) ||
      adapter.idIssue({
        applicationId: match.applicationId,
        environmentId: match.environmentId,
      })
    ) {
      return noMatch("no_match");
    }
    const resolved: AptyContentContext = {
      ...context,
      applicationId: match.applicationId,
      environmentId: match.environmentId,
      idsFrom: { ...context.idsFrom, environment: "url-match" },
    };
    return { ok: true, context: resolved };
  }

  return {
    resolveContext,
    listFiles: filesOf,
    fetchFile,
    clear: () => {
      caseController.abort();
      caseController = new AbortController();
      caseBytes = 0;
      cache.clear();
      unpublished.clear();
      inFlight.clear();
      allowedBases.clear();
    },
  };
}
