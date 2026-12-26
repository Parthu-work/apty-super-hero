/**
 * Apty's published content, read by the Agent itself (replay): the same GET
 * requests the Apty Client makes to its public content host, from a tenant,
 * application and environment ID. Interfaces only; the browser runtime
 * fetches. Read-only by contract: no write, no credentials, no host but one
 * that passes `checkContentHost`: an Apty content domain or one the
 * organization policy names.
 */
import type { LocalOnlyValue } from "./local-only.js";

export type AptyVersion = "4.x" | "5.x";

/** Where the content file sits under the content URL. */
export type AptyFileScope =
  /** Under the content URL itself, with no tenant prefix (AUDIT-CORRECTIONS B2). */
  "root" | "tenant" | "application" | "environment" | "user" | "workflow";

export interface AptyFileSpec {
  /** The file as the player names it, or a template such as `workflow-{workflowId}.json`. */
  name: string;
  scope: AptyFileScope;
  version: AptyVersion;
  /** What the player uses it for. */
  purpose: string;
  /** The extra IDs its path needs. */
  needs?: ReadonlyArray<"userId" | "workflowId" | "chatId" | "localeCode">;
  /**
   * `text`: a script or style sheet, kept as its raw text for the checks on
   * the device; never parsed as JSON, never shown or sent to a model (A8).
   */
  body?: "text";
}

export interface AptyContentContext {
  version: AptyVersion;
  /** The content URL with no trailing slash. */
  contentURL: string;
  tenantId: string;
  applicationId?: string;
  environmentId?: string;
  /** How the player was found on the page, when it was. */
  mode?: "extension" | "injected";
  /** `page`: the page's Apty config; `given`: the SE or the tool call; `url-match`: app-urls.json and the page URL. */
  idsFrom: { tenant: "page" | "given"; environment?: "given" | "url-match" };
  /** The player's release, and where it was read (WP17 C-1); rules that changed between releases depend on it. */
  playerRelease?: {
    release: string;
    from:
      | "injected-config"
      | "widget-script"
      | "client-attribute"
      | "management"
      | "given";
  };
}

export interface AptyContextInput {
  version?: AptyVersion;
  tenantId?: string;
  applicationId?: string;
  environmentId?: string;
  /**
   * A content host the SE or a tool call names, in place of the page's: an
   * `https://*.apty.io` (4.x) or `https://*.apty.ai` (5.x) host, or one the
   * organization policy names. A pasted content-file URL gives its base.
   */
  contentURL?: string;
  /** The player's release as the SE gives it (the Client's version on chrome://extensions). */
  playerRelease?: string;
}

export type AptyFetchFailure =
  | "not_published"
  | `http_${number}`
  | "network"
  | "timeout"
  | "schema_mismatch"
  | "host_not_allowed"
  | "ids_missing"
  | "body_denied"
  | "too_large"
  /** The case has read its byte budget (A2: 25 MB per case). */
  | "case_too_large"
  | "unparsable"
  | "unknown_file"
  /** Settings → Apty Integration: the Agent does not read Apty's published files. */
  | "reads_off"
  /** The case or conversation closed while the request was under way. */
  | "aborted";

export type AptyContextFailure =
  | "ids_missing"
  /** No content host is known: the page shows none and none was given. */
  | "host_missing"
  | "host_not_allowed"
  | "no_apty"
  | "no_environment_match"
  | AptyFetchFailure;

export interface AptyFileExtra {
  userId?: string;
  workflowId?: string;
  chatId?: string;
  /** A root `locales/{localeCode}.json` (5.x). */
  localeCode?: string;
}

export type AptyContextResult =
  | { ok: true; context: AptyContentContext }
  | { ok: false; failure: AptyContextFailure; detail: string };

export type AptyFileResult =
  | {
      ok: true;
      file: string;
      /** The path under the content URL, without the query. */
      path: string;
      httpStatus: number;
      /** The body after the deny list and redaction. */
      text: string;
      json: unknown;
      /** The screen tokens the redaction blanked, for the checks on the device only (owner Q2). */
      localOnly?: LocalOnlyValue[];
      /** Values withheld (each replaced by its length) so a file too large to redact whole could be read. */
      withheld?: { values: number; characters: number };
      fetchedAt: number;
      /** "Published now": what the host serves at `fetchedAt`, not proof of what the Client loaded. */
      fromCache: boolean;
      /** How long the Agent's own request took, body included; absent for a copy it already held. */
      durationMs?: number;
    }
  | {
      ok: false;
      file: string;
      path?: string;
      failure: AptyFetchFailure;
      httpStatus?: number;
      detail: string;
    };

/** The Agent's own reader of Apty's published content, shared by the check packs and the model's tools. */
export interface AptyContentSource {
  resolveContext(input?: AptyContextInput): Promise<AptyContextResult>;
  /** The catalogue of files the player can request for this version. */
  listFiles(version: AptyVersion): readonly AptyFileSpec[];
  fetchFile(
    context: AptyContentContext,
    file: string,
    extra?: AptyFileExtra,
  ): Promise<AptyFileResult>;
}

export const httpFailure = (status: number): AptyFetchFailure =>
  status === 404 ? "not_published" : `http_${status}`;
