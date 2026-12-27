/**
 * What the intake card shows and sends back (SE flow WP6): the IDs a check
 * will use, where each came from, and what is still needed. Shared by the
 * runtime, which decides it, and the UI, which renders it.
 */
import type { AptyVersion } from "../content-source.js";
import type { CheckGroup, SymptomId } from "./symptoms.js";

/** The kinds of Apty item a check looks up. */
export type ItemKind =
  | "workflow"
  | "tooltip"
  | "launcher"
  | "announcement"
  | "validation"
  | "checklist"
  | "knowledgeContent";

export type IntakeField =
  | "version"
  | "tenantId"
  | "applicationId"
  | "environmentId"
  | "contentURL"
  | "userId";

/**
 * `page`: the page's Apty config, or for the application and environment its
 * URL matched in app-urls.json. `policy`: the organization policy's only
 * content host.
 */
export type IntakeFrom = "page" | "message" | "pinned" | "given" | "policy";

export interface IntakeIds {
  version?: AptyVersion;
  tenantId?: string;
  applicationId?: string;
  environmentId?: string;
  /** The content host, when the page shows none: a base or a pasted content-file URL. */
  contentURL?: string;
  userId?: string;
}

/** Why a value cannot be used; the card words it for the field and version. */
export type IntakeIssue =
  | { kind: "shape"; version: AptyVersion; expected: "uuid" | "key" | "number" }
  | { kind: "user" }
  /** Not an Apty content host for the version, nor one the policy names. */
  | { kind: "host"; version: AptyVersion };

/**
 * Why the tab gave no Apty config, as the page probe said it, so the card
 * words its hint for the case rather than always "open the page".
 */
export type IntakePageReason =
  | "no-tab"
  | "not-readable"
  /** A page no extension may read: the browser's own, another extension's, the web store. */
  | "restricted-page"
  /** The organization's policy keeps extensions off this site. */
  | "page-blocked"
  /** The browser shows its error page: the site itself did not load. */
  | "page-error"
  | "no-apty"
  | "no-config"
  | "client-config-unreadable"
  | "loading";

/** A failure the card words with the field to fix (anything else shows as `problem`). */
export type IntakeProblemCode =
  | "host_missing"
  | "host_not_allowed"
  | "several_apps"
  | "no_environment_match";

export interface IntakeFieldState {
  field: IntakeField;
  /** Absent with `from: "page"`: matched from the page URL when the checks run. */
  value?: string;
  from?: IntakeFrom;
  issue?: IntakeIssue;
}

export interface Intake {
  symptoms: SymptomId[];
  groups: CheckGroup[];
  fields: IntakeFieldState[];
  missing: IntakeField[];
  /** A tenant the SE gave that is not the page's: asked once before it is used. */
  confirmTenant?: { tenantId: string; pageTenantId: string };
  /** The page's IDs come from an installed Apty Client that does not run on this page: they may be another tenant's (A-23). */
  clientNotOnPage?: boolean;
  /** The symptom needs the page and the tab shows no readable Apty. */
  openPage: boolean;
  /** Why the tab shows no Apty config, when it does not. */
  pageReason?: IntakePageReason;
  /** The organization policy's content hosts, when it names several: the SE picks one. */
  hostChoices?: string[];
  /** Ask for the user ID with the steps to copy it from the Apty Client. */
  userCopyStep: boolean;
  askFirst: boolean;
  /** Why the given IDs could not be resolved, as the replay said it. */
  problem?: string;
  /** The same failure as a code the card words, and the field it points at. */
  problemCode?: IntakeProblemCode;
  problemField?: IntakeField;
  /**
   * Owner 3b: the message names these kinds and no quoted item, so the card
   * asks which one before anything is read; Run checks sends the choice.
   */
  kindChoices?: ItemKind[];
  /**
   * Ask-first, before any content read: the kind the words give, or
   * "undecided" when only the published content can tell, after Run checks.
   */
  itemKind?: ItemKind | "undecided";
  ready: boolean;
}
