/**
 * The shape every SE-flow check group shares (WP8, WP9, WP10): the files a
 * group reads for a symptom, and what it found as checklist rows plus the
 * causes behind its failed or candidate rows. A group decides from the
 * files the case already fetched and the facts read from the page; it never
 * fetches anything itself, so the case run can fetch the union once.
 */
import {
  type AptyVersion,
  type CheckGroup,
  type ChecklistRow,
  isInferredFinding,
  type RowSource,
  type RowStatus,
  type SymptomId,
} from "@apty/agent-core";
import type { Layers } from "../probes/layers.js";
import { ownCard } from "./cards.js";
import type { ClientEvidence, ContentKind, RuleId } from "./types.js";

/** A cause a group found: an issue the SE must fix, or a candidate to check (an inferred rule, or a value the page decides). */
export interface GroupCause {
  ruleId: RuleId;
  /** The coverage-manifest condition the rule implements. */
  condition: string;
  group: CheckGroup;
  kind: "issue" | "candidate";
  summary: string;
  fix: string;
  evidence: string[];
  /** What the cause is about (a flow, a step, a file), for de-duplication. */
  subject: string;
  /** Which of the rule's causes it is, when the rule has several texts. */
  variant?: string;
  cardPageId?: string;
}

export interface GroupOutput {
  rows: ChecklistRow[];
  causes: GroupCause[];
}

export interface FilesContext {
  /** The item's ID once flow.json resolved it, for its own steps file. */
  itemId?: string;
}

export interface CheckGroupPack<Input> {
  id: string;
  version: AptyVersion;
  groups: readonly CheckGroup[];
  /** The content files this group reads for the symptom: the case run fetches their union and nothing else. */
  files(
    version: AptyVersion,
    symptom: SymptomId,
    context?: FilesContext,
  ): string[];
  run(input: Input): GroupOutput;
}

/** What there is too much of: people, pages or days that get the item, starts by itself, or runs of a script. */
export type Excess = "people" | "pages" | "ended" | "often" | "script";

/**
 * Which way the item goes wrong, where one symptom covers opposite
 * complaints: a validation that lets a wrong value through, an announcement
 * that comes back, knowledge content that does not open, a balloon away from
 * its element, a highlight that stays over the page, a step that goes when
 * it is started again or one that is passed over, or a button in its
 * balloon that opens nothing.
 */
export type Reported =
  | "not-blocking"
  | "comes-back"
  | "not-opening"
  | "misplaced"
  | "away"
  | "highlight-stays"
  | "relaunched"
  | "skips"
  | "step-button";

/** What a message about how Apty looks complains of (S-LOOK), or what covers it (S-LAYER). */
export interface Look {
  message: string;
  /** Whose look: a kind of item, or the widget. */
  kind?: ContentKind | "widget";
  about?:
    | "page"
    | "page-css"
    | "css"
    | "font"
    | "icon"
    | "button"
    | "text"
    | "colour";
  /** Apty's boxes on the page and what lies over them, when they were read. */
  layers?: Layers;
  /** The theme was edited or replaced, and the change does not show. */
  changed?: true;
}

export interface GroupInputBase {
  evidence: ClientEvidence;
  symptoms: readonly SymptomId[];
  /** The item the SE named: a flow's name or ID. */
  query?: string;
  /** The workflow step the SE named, 1-based. */
  step?: number;
  /** The message does not say, or only leaves open, that the workflow should have started by itself. */
  autoStart?: "maybe" | "no";
  /** The message says the item shows, starts or runs more than it should. */
  excess?: Excess;
  reported?: Reported;
  look?: Look;
  /** The message says it came with a move from 4.x to 5.x. */
  migrated?: boolean;
  now: number;
}

/** A row and, when it fails or is a candidate, its cause, built together so they cannot disagree. */
export interface Finding {
  ruleId: RuleId;
  condition: string;
  group: CheckGroup;
  label: string;
  status: RowStatus;
  /** An unknown row whose rule is inferred or decided on the page: listed under "Possible causes". */
  candidate?: boolean;
  /** This ✗ is the inferred part of a partly inferred condition (agent-core `apty/coverage/inferred.ts`). */
  inferred?: boolean;
  /** Undecided only because the installed Client's version was not read. */
  needsClientVersion?: boolean;
  source?: RowSource;
  evidence?: string[];
  reason?: string;
  fix?: string;
  subject?: string;
  variant?: string;
  cardPageId?: string;
}

export function collect(
  version: AptyVersion,
  findings: readonly Finding[],
): GroupOutput {
  const rows: ChecklistRow[] = [];
  const causes: GroupCause[] = [];
  for (const finding of findings) {
    // An inferred ✗ is a candidate, never an issue (owner Q5).
    const decided =
      finding.status === "fail" &&
      isInferredFinding(finding.condition, finding.inferred)
        ? { ...finding, status: "unknown" as const, candidate: true }
        : finding;
    const f = {
      ...decided,
      cardPageId: ownCard(version, decided.ruleId) ?? decided.cardPageId,
    };
    rows.push({
      id: `${version}:${f.ruleId}:${f.subject ?? ""}`,
      group: f.group,
      label: f.label,
      status: f.status,
      source: f.source ?? "agent",
      ruleId: f.ruleId,
      version,
      ...(f.evidence?.length ? { evidence: f.evidence } : {}),
      // The row prints its reason under its label: the same sentence twice reads as two rows.
      ...(f.reason && f.reason !== f.label ? { reason: f.reason } : {}),
      ...(f.cardPageId ? { cardPageId: f.cardPageId } : {}),
      ...(f.needsClientVersion ? { needsClientVersion: true } : {}),
    });
    const kind =
      f.status === "fail"
        ? "issue"
        : f.status === "unknown" && f.candidate
          ? "candidate"
          : undefined;
    if (kind) {
      causes.push({
        ruleId: f.ruleId,
        condition: f.condition,
        group: f.group,
        kind,
        summary: f.reason ?? f.label,
        fix: f.fix ?? "",
        evidence: f.evidence ?? [],
        subject: f.subject ?? "",
        ...(f.variant ? { variant: f.variant } : {}),
        ...(f.cardPageId ? { cardPageId: f.cardPageId } : {}),
      });
    }
  }
  return { rows, causes };
}
