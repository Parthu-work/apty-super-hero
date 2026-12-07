import type { AptyFileScope, AptyVersion } from "../content-source.js";
import type { RegexOutcomes } from "../regex.js";

export interface AptyIds {
  tenantId?: string;
  applicationId?: string;
  environmentId?: string;
}

/** The content-config files a version stamps its requests from; 4.x merges two. */
export interface ContentConfigs {
  tenant?: unknown;
  application?: unknown;
}

export interface TimestampInput {
  /** The file as the catalogue names it (4.x application files without their `app/` selector). */
  file: string;
  scope: AptyFileScope;
  applicationId?: string;
  environmentId?: string;
  configs: ContentConfigs;
  /** Milliseconds since the epoch, the player's `new Date()`. */
  now: number;
}

export type EnvironmentMatch =
  | {
      ok: true;
      applicationId: string;
      environmentId: string;
      /** Which reading of the URL pattern matched. */
      how: "wildcard" | "regex";
      /** 4.x self-hosted: the matched environment's own content host. */
      hostedContentUrl?: string;
    }
  | {
      ok: false;
      /** `regex_unchecked`: a pattern read as a RegExp could not be run (no outcome, a timeout, or no worker here). */
      reason: "no_match" | "invalid_regex" | "regex_unchecked";
      /** Why a RegExp went unchecked, when it was run. */
      regexWhy?: "timeout" | "unavailable";
      /** Where a pattern that is not a valid regular expression is (never the pattern itself: it may come from the page). */
      at?: { applicationId: string; environmentId: string };
    };

/**
 * One Apty version's request rules, as plain data and pure functions, so
 * the replay source, the probes and the check packs reproduce exactly what
 * that player requests and matches.
 */
export interface AptyVersionAdapter {
  version: AptyVersion;
  /** Why these IDs cannot be this version's, or undefined when they can. */
  idIssue(ids: AptyIds): string | undefined;
  /** The catalogue names of the content-config files the timestamps come from. */
  contentConfigFiles: readonly string[];
  /** Whether a file's timestamp reads the content-config files at all (else none is requested for it). */
  stampReadsConfigs(file: string, scope: TimestampInput["scope"]): boolean;
  /** The player's `?timestamp=` value for a file. */
  timestamp(input: TimestampInput): string;
  /** The query the player appends to every content GET. */
  urlSuffix(timestamp: string): string;
  /** Whether the player reads URL patterns as raw regular expressions too. */
  regexFlag(featureFlags: unknown): boolean;
  /** The application and environment the player picks for a page. */
  matchEnvironment(
    appUrls: unknown,
    pageUrl: string,
    regexOn: boolean,
    regex?: RegexOutcomes,
  ): EnvironmentMatch;
}
