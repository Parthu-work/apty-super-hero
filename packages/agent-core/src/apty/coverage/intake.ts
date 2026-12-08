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
  | "userId";

/** `page`: the page's Apty config, or for the application and environment its URL matched in app-urls.json. */
export type IntakeFrom = "page" | "message" | "pinned" | "given";

export interface IntakeIds {
  version?: AptyVersion;
  tenantId?: string;
  applicationId?: string;
  environmentId?: string;
  userId?: string;
}

/** Why a value cannot be used; the card words it for the field and version. */
export type IntakeIssue =
  | { kind: "shape"; version: AptyVersion; expected: "uuid" | "key" | "number" }
  | { kind: "user" };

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
  /** The symptom needs the page and the tab shows no readable Apty. */
  openPage: boolean;
  /** Ask for the user ID with the steps to copy it from the Apty Client. */
  userCopyStep: boolean;
  askFirst: boolean;
  /** Why the given IDs could not be resolved, as the replay said it. */
  problem?: string;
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
