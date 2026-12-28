/**
 * Check pack for "my <content> is not visible in the widget", from the RAG
 * card on a workflow missing from the widget list (JA 1496842241) and the
 * segmentation reference behind it (JA 1477640228, 1477836862). Every rule
 * here is from 5.x code at `CODE_PINS`, not runtime-verified, so a finding is
 * never more certain than "likely".
 *
 * The gates run in the card's order and only read: publication in this
 * environment, the item's own settings, its segments, the widget's audience
 * and its visibility rule. What only the browser can decide (whether this
 * user matches a segment's rule, a visibility rule's result) is reported as
 * candidates, never guessed.
 */

import { inactiveSegmentsLeaveFile, VERIFIED_ON } from "@apty/agent-core";
import { autoTriggerGroup5x } from "./autotrigger-5x.js";
import { PAGE_5X } from "./cards-5x.js";
import { closestNamesLine } from "./closest-names.js";
import { diagnoseContentNotVisible4x } from "./content-not-visible-4x.js";
import { languageName } from "./languages.js";
import { launchGroup5x, type Permalink } from "./launch-5x.js";
import { listGroup5x, localeField } from "./list-5x.js";
import { environmentUnpublished5x, loadGroup5x } from "./load-5x.js";
import {
  connectionProblem,
  emptyAs,
  FILE_PROBLEMS,
  fileOf,
  fileParams,
  isRead,
  jsonOf,
  labelOf,
  listKnown,
  looks4x,
  makeGate,
  namesOf,
  notThere,
  type Rec,
  records,
  resolveItems,
  short,
  text,
  texts,
  withNamedAs,
} from "./pack-kit.js";
import { decidingText, fixedInRelease } from "./rule-rows.js";
import {
  droppedItemCause,
  droppedRuleCause,
  droppedSegments,
  keptRows,
  rejectedFileCause,
} from "./schema-causes.js";
import { stepsGroup5x } from "./steps-5x.js";
import {
  type Cause,
  type ClientEvidence,
  type ContentKind,
  type DiagnosisResult,
  type FileStatus,
  type GateId,
  type GateReason,
  type GateResult,
  type GateStatus,
  KINDS,
  type LoadedFile,
  type NextCheck,
  type NotChecked,
  type Params,
  type RuleEvaluation,
  type RuleId,
  type ScanRow,
  type Verdict,
} from "./types.js";
import {
  audienceStep,
  envIdOf,
  type Step,
  widgetSegmentIds,
} from "./widget-not-visible.js";

export const CARD_PAGE_ID = PAGE_5X.workflow;
const CARD_SEGMENTS = PAGE_5X.segments;
const CARD_SEGMENT_OFF = PAGE_5X.segmentOff;
const CARD_WIDGET_AUDIENCE = PAGE_5X.widgetAudience;
const CARD_LANGUAGE = PAGE_5X.language;

/**
 * The next check from the rows actually left open, most decisive first
 * (A-6): a segment test only when a segment is undecided.
 */
const NEXT_BY_OPEN_ROW: ReadonlyArray<[readonly GateId[], NextCheck]> = [
  [["segments", "segment-consistency"], "testAsMember"],
  [["visibility-rule"], "checkVisibilityRule"],
  [["start-step"], "checkStartStep"],
  [["element", "lookup"], "runInConsole"],
  [["auto-trigger", "auto-trigger-rule"], "checkAutoTrigger"],
  [["widget-audience"], "askPlayerVersion"],
];

/** @internal */
export function nextFromOpenRows(gates: readonly GateResult[]): NextCheck {
  const open = new Set(
    gates.filter((g) => g.status === "unknown").map((g) => g.id),
  );
  for (const [ids, next] of NEXT_BY_OPEN_ROW) {
    if (ids.some((id) => open.has(id))) return next;
  }
  return "checkOpenRows";
}

const NOT_CHECKED: NotChecked[] = ["membership", "runtime-rules"];

export function filesFor(kind: ContentKind): string[] {
  return [
    KINDS[kind].file,
    "segment.json",
    "rule.json",
    "app-urls.json",
    "app-data.json",
  ];
}

function gate(
  id: GateId,
  status: GateStatus,
  ruleId: RuleId,
  reason: GateReason,
  detail: string,
  params: Params = {},
  evidence: string[] = [],
  cardPageId = CARD_PAGE_ID,
): GateResult {
  return makeGate(
    cardPageId,
    id,
    status,
    ruleId,
    reason,
    detail,
    params,
    evidence,
  );
}

interface Draft {
  kind: ContentKind;
  query?: string;
  language?: string;
  evidence: ClientEvidence;
}

function finish(
  draft: Draft,
  gates: GateResult[],
  verdict: Verdict,
  extra: Partial<
    Pick<DiagnosisResult, "confidence" | "scan" | "notChecked">
  > & { matched?: string[]; name?: string } = {},
): DiagnosisResult {
  return {
    packId: "content-not-visible",
    cardPageId: CARD_PAGE_ID,
    verifiedOn: VERIFIED_ON.content5x,
    subject: {
      kind: draft.kind,
      ...(draft.query ? { query: draft.query } : {}),
      ...(draft.language ? { language: draft.language } : {}),
      ...(extra.name ? { name: extra.name } : {}),
      matched: extra.matched ?? [],
    },
    gates,
    verdict,
    confidence: extra.confidence ?? "unknown",
    files: filesFor(draft.kind).map((name) => {
      const file = fileOf(draft.evidence, name);
      return {
        name,
        status: file.status,
        ...(file.httpStatus !== undefined
          ? { httpStatus: file.httpStatus }
          : {}),
      };
    }),
    notChecked: extra.notChecked ?? [],
    ...(extra.scan ? { scan: extra.scan } : {}),
  };
}

function noData(draft: Draft, data: GateResult, next: NextCheck) {
  return finish(draft, [data], {
    status: "no_data",
    headline: data.detail,
    causes: [],
    nextCheck: next,
  });
}

function environmentGate(evidence: ClientEvidence): GateResult {
  const envKey = evidence.envId?.replace(/^env-/, "");
  const env = records(jsonOf(evidence, "app-urls.json"))
    .flatMap((app) => records(app.environments))
    .find((e) => e.id === envKey);
  if (!env) {
    return gate(
      "environment",
      "unknown",
      "CNV-01",
      "envUnknown",
      "The environment in the content files' path is not in app-urls.json, or app-urls.json was not read.",
    );
  }
  const name = text(env.name) ?? "(unnamed)";
  return gate(
    "environment",
    "info",
    "CNV-01",
    "envLoaded",
    `The Apty Client loaded the ${name} environment (order ${String(env.order)}).`,
    { env: name, order: String(env.order) },
    [`env id ${short(envKey ?? "")} = ${name} in app-urls.json`],
  );
}

/** `segments` is undefined when segment.json could not be read: its blockers stay open, never counted as none. */
function scan(
  draft: Draft,
  items: Rec[],
  segments: Rec[] | undefined,
  gates: GateResult[],
) {
  const spec = KINDS[draft.kind];
  const kindFile = fileOf(draft.evidence, spec.file);
  const rows: ScanRow[] = items.map((item) => {
    const sourceId = text(item.sourceId) ?? "";
    const blockers: ScanRow["blockers"] = [];
    if (
      droppedItemCause(kindFile, item, spec.label, labelOf(item), CARD_PAGE_ID)
    ) {
      blockers.push("dropped");
    }
    if (item.hideFromWidget === true) blockers.push("hidden");
    if (namesOf(item).length === 0) blockers.push("no-name");
    const linked = (segments ?? []).filter((s) =>
      texts(s[spec.segmentField]).includes(sourceId),
    );
    if (linked.length > 0 && linked.every((s) => s.isActive !== true)) {
      blockers.push("inactive-segments");
    }
    return { name: labelOf(item), sourceId, blockers };
  });
  const blocked = rows.filter((r) => r.blockers.length > 0).length;
  const segmentsUnread = segments === undefined;
  if (segmentsUnread) {
    const file = fileOf(draft.evidence, "segment.json");
    gates.push(
      gate(
        "segments",
        "unknown",
        "CNV-09",
        "segmentsUnread",
        `segment.json could not be read (${file.status}).`,
        { status: file.status },
        [],
        CARD_SEGMENTS,
      ),
    );
  }
  return finish(
    draft,
    gates,
    {
      status: blocked > 0 || segmentsUnread ? "candidates" : "no_cause_in_data",
      headline: segmentsUnread
        ? `${blocked} of ${rows.length} ${spec.label}s have a blocker in the files read; segment.json could not be read, so inactive segments were not checked. Name the one that is missing to check it in full.`
        : `${blocked} of ${rows.length} ${spec.label}s have a blocker in the files. Name the one that is missing to check it in full.`,
      causes: [],
      nextCheck: "nameItem",
    },
    {
      confidence: "likely",
      notChecked: NOT_CHECKED,
      scan: {
        total: rows.length,
        rows,
        ...(segmentsUnread ? { segmentsUnread: true } : {}),
      },
    },
  );
}

function notPublished(
  draft: Draft,
  items: Rec[],
  segments: Rec[],
  gates: GateResult[],
) {
  const spec = KINDS[draft.kind];
  const query = draft.query ?? "";
  const listed = new Set(segments.flatMap((s) => texts(s[spec.segmentField])));
  const present = new Set(items.map((i) => text(i.sourceId)));
  const dangling = [...listed].filter((id) => !present.has(id));
  const linkedButMissing =
    listed.has(query.trim()) && !present.has(query.trim());
  const cause: Cause = {
    ruleId: "CNV-02",
    cardPageId: CARD_PAGE_ID,
    params: { kind: spec.label, name: query, file: spec.file },
    summary: `No ${spec.label} matching "${query}" is in ${spec.file} for this environment, so it is not published here.`,
    fix: `Publish the ${spec.label} to the environment the user is on; each environment has its own published content. If the name is spelled differently, give the exact name or its sourceId.`,
    evidence: [
      `${spec.file}: ${items.length} entries, none match "${query}"`,
      ...closestNamesLine(spec.file, query, items.map(labelOf)),
      ...(linkedButMissing
        ? [`segment.json still lists sourceId ${short(query.trim())}`]
        : []),
      ...(dangling.length > 0
        ? [
            `${dangling.length} ${spec.label} ID(s) listed in segment.json are not in ${spec.file}`,
          ]
        : []),
    ],
  };
  gates.push(
    gate(
      "published",
      "fail",
      "CNV-02",
      "notPublished",
      cause.summary,
      cause.params,
      cause.evidence,
    ),
  );
  return finish(
    draft,
    gates,
    {
      status: "cause_found",
      headline: cause.summary,
      causes: [cause],
      nextCheck: "afterPublish",
    },
    { confidence: "likely", notChecked: NOT_CHECKED },
  );
}

/** The kind's file is an empty list: nothing of the kind is published in this environment. */
function nonePublished(draft: Draft, file: LoadedFile, gates: GateResult[]) {
  const spec = KINDS[draft.kind];
  const named = draft.query
    ? `, so “${draft.query}” is not published here`
    : "";
  const cause: Cause = {
    ruleId: "CNV-02",
    cardPageId: CARD_PAGE_ID,
    params: {
      kind: spec.label,
      name: draft.query ?? "",
      file: spec.file,
      variant: notThere(file) ? "notThere" : "none",
    },
    summary: `No ${spec.label} is published in this environment: ${spec.file} ${emptyAs(file)}${named}.`,
    fix: `Publish the ${spec.label} to the environment the user is on; each environment has its own published content.`,
    evidence: [
      `${spec.file}: ${notThere(file) ? "" : "an empty list "}(HTTP ${file.httpStatus ?? "?"})`,
    ],
  };
  gates.push(
    gate(
      "published",
      "fail",
      "CNV-02",
      "notPublished",
      cause.summary,
      cause.params,
      cause.evidence,
    ),
  );
  return finish(
    draft,
    gates,
    {
      status: "cause_found",
      headline: cause.summary,
      causes: [cause],
      nextCheck: "afterPublish",
    },
    { confidence: "likely", notChecked: NOT_CHECKED },
  );
}

function flagCauses(kind: ContentKind, item: Rec): Cause[] {
  const spec = KINDS[kind];
  const name = labelOf(item);
  const causes: Cause[] = [];
  if (item.hideFromWidget === true) {
    causes.push({
      ruleId: "CNV-03",
      cardPageId: CARD_PAGE_ID,
      params: { kind: spec.label, name },
      summary: `"Hide from widget" is on for "${name}", so the widget list does not show it.`,
      fix: `In Studio, clear "Hide from widget" in the ${spec.label}'s settings and publish.`,
      evidence: [`${spec.file}: hideFromWidget = true`],
    });
  }
  if (namesOf(item).length === 0) {
    causes.push({
      ruleId: "CNV-04",
      cardPageId: CARD_PAGE_ID,
      params: { kind: spec.label, name },
      summary: `This ${spec.label} has no name in any language, so the widget list drops it.`,
      fix: "Give it a name in the user's language and publish.",
      evidence: [`${spec.file}: no name and no locales[].name`],
    });
  }
  if (kind === "workflow") {
    for (const [flag, field] of [
      ["enableSuccess", "successMessage"],
      ["enableFeedback", "feedbackMessage"],
    ] as const) {
      if (item[flag] !== true) continue;
      // The list path resolves each language's message, else English's
      // (`resolveLocaleFields`, `fallbackToDefaultLocale: true`): a language
      // drops the workflow only when its own and the English message are both
      // blank (apty-dap @3f3adba `libs/shared/core/src/utilities/locale-fallback.ts:15-31`,
      // `libs/client/tool-items-schema/src/mappers/workflow.mapper.ts:29-40`,
      // `apps/player/src/main-content-script/cdn/cdn.service.ts:396-406`).
      const rows = records(item.locales);
      if (text(rows.find((l) => l.locale === "en")?.[field])) continue;
      const blank = rows.filter((l) => !text(l[field]));
      if (blank.length === 0) continue;
      const languages = blank.map((l) => String(l.locale)).join(", ");
      causes.push({
        ruleId: "CNV-05",
        cardPageId: CARD_PAGE_ID,
        params: { kind: spec.label, name, field, languages },
        summary: `${flag} is on but ${field} is empty for ${languages}${blank.some((l) => l.locale === "en") ? "" : " and there is no English one"}, which drops "${name}" from the widget list, launchers and checklists in that language; a link, auto-trigger or Ask Dapty still opens it.`,
        fix: `Add the ${field} in that language, or turn ${flag} off, and publish.`,
        evidence: blank.map(
          (l) => `locale ${String(l.locale)}: ${field} is empty`,
        ),
      });
    }
  }
  return causes;
}

function segmentGate(
  draft: Draft,
  item: Rec,
  segments: Rec[] | undefined,
  rules: Rec[] | undefined,
): { gate: GateResult; cause?: Cause; linked: Rec[]; usable: Rec[] } {
  const spec = KINDS[draft.kind];
  const sourceId = text(item.sourceId) ?? "";
  if (!segments) {
    const file = fileOf(draft.evidence, "segment.json");
    return {
      linked: [],
      usable: [],
      gate: gate(
        "segments",
        "unknown",
        "CNV-09",
        "segmentsUnread",
        `segment.json could not be read (${file.status}).`,
        { status: file.status },
        [],
        CARD_SEGMENTS,
      ),
    };
  }
  const linked = segments.filter((s) =>
    texts(s[spec.segmentField]).includes(sourceId),
  );
  if (linked.length === 0) {
    return {
      linked,
      usable: [],
      gate: gate(
        "segments",
        "pass",
        "CNV-06",
        "noSegments",
        `No segment lists this ${spec.label}, so it is visible to every user.${segmentTurnedOff(draft.evidence.playerRelease)}`,
        { kind: spec.label },
        [
          `segment.json: ${segments.length} segments, none list ${short(sourceId)}`,
        ],
        inactiveSegmentsLeaveFile(draft.evidence.playerRelease)
          ? CARD_SEGMENT_OFF
          : CARD_SEGMENTS,
      ),
    };
  }
  const ruleIds = new Set(rules?.map((r) => text(r.id)));
  const ruleOk = (s: Rec) => rules === undefined || ruleIds.has(text(s.ruleId));
  const lines = linked.map(
    (s) =>
      `${text(s.name) ?? "(unnamed)"}: isActive ${String(s.isActive)}, rule ${
        rules === undefined ? "not read" : ruleOk(s) ? "present" : "missing"
      } in rule.json`,
  );
  const names = (list: Rec[]) =>
    list.map((s) => text(s.name) ?? "(unnamed)").join(", ");
  const live = linked.filter((s) => s.isActive === true);
  if (live.length === 0) {
    const cause: Cause = {
      ruleId: "CNV-07",
      cardPageId: CARD_SEGMENT_OFF,
      params: { kind: spec.label, segments: names(linked) },
      summary: `Every segment that lists this ${spec.label} (${names(linked)}) is turned off, so it can never match and the ${spec.label} is hidden from everyone.`,
      fix: "Turn one of these segments on, or remove the item from them, and publish.",
      evidence: lines,
    };
    return {
      linked,
      usable: [],
      cause,
      gate: gate(
        "segments",
        "fail",
        "CNV-07",
        "allInactive",
        cause.summary,
        cause.params,
        lines,
        CARD_SEGMENT_OFF,
      ),
    };
  }
  const usable = live.filter(ruleOk);
  if (usable.length === 0) {
    const cause: Cause = {
      ruleId: "CNV-08",
      cardPageId: CARD_SEGMENTS,
      params: { kind: spec.label, segments: names(live) },
      summary: `The rules of the active segments that list this ${spec.label} (${names(live)}) are missing from rule.json, so those segments never match.`,
      fix: "Open each segment in Studio, save it with a rule, and publish.",
      evidence: lines,
    };
    return {
      linked,
      usable: [],
      cause,
      gate: gate(
        "segments",
        "fail",
        "CNV-08",
        "rulesMissing",
        cause.summary,
        cause.params,
        lines,
        CARD_SEGMENTS,
      ),
    };
  }
  const evaluated = draft.evidence.ruleEval;
  if (evaluated)
    return {
      linked,
      usable,
      ...evaluatedSegments(spec.label, usable, evaluated, lines),
    };
  return {
    linked,
    usable,
    gate: gate(
      "segments",
      "unknown",
      "CNV-09",
      "mustMatch",
      `The user must match the rule of at least one of these active segments: ${names(usable)}. Only the browser can tell.`,
      { segments: names(usable) },
      lines,
      CARD_SEGMENTS,
    ),
  };
}

/** What a segment turned off in Admin leaves behind (CNV-06). */
const segmentTurnedOff = (release: string | undefined): string =>
  inactiveSegmentsLeaveFile(release)
    ? " In this release a segment that is turned off leaves the segment file, so an item linked only to it is shown to everyone."
    : "";

/** The active segments' rules as the player decides them on this page. */
function evaluatedSegments(
  kind: string,
  usable: Rec[],
  evaluation: RuleEvaluation,
  lines: string[],
): { gate: GateResult; cause?: Cause } {
  const rows = usable.map((s) => {
    const ruleId = text(s.ruleId) ?? "";
    const name = text(s.name) ?? "(unnamed)";
    return {
      name,
      ruleId,
      result: evaluation.results[ruleId] ?? "unknown",
      why: decidingText(evaluation, ruleId),
    };
  });
  const mark = (r: (typeof rows)[number]) =>
    r.result === true
      ? `✓ Segment "${r.name}" active: ${r.why}`
      : r.result === false
        ? `✗ Segment "${r.name}" does not match: ${r.why}`
        : `? Segment "${r.name}" not decided: ${r.why}`;
  const evidence = [...lines, ...rows.map(mark)];
  const matched = rows.find((r) => r.result === true);
  if (matched) {
    return {
      gate: gate(
        "segments",
        "pass",
        "CNV-09",
        "segmentMatched",
        mark(matched),
        { segment: matched.name, values: matched.why },
        evidence,
        CARD_SEGMENTS,
      ),
    };
  }
  if (rows.every((r) => r.result === false)) {
    const segments = rows.map((r) => r.name).join(", ");
    const cause: Cause = {
      ruleId: "CNV-09",
      cardPageId: CARD_SEGMENTS,
      params: { kind, segments },
      summary: `On this page the user matches none of the active segments that list this ${kind} (${segments}), so it is hidden for them.`,
      fix: "Check the segments' conditions against this user, or add the user to one of them, and publish.",
      evidence: rows.map(mark),
    };
    return {
      cause,
      gate: gate(
        "segments",
        "fail",
        "CNV-09",
        "segmentsFalse",
        cause.summary,
        cause.params,
        evidence,
        CARD_SEGMENTS,
      ),
    };
  }
  const open = rows.find((r) => r.result === "unknown") ?? rows[0];
  return {
    gate: gate(
      "segments",
      "unknown",
      "CNV-09",
      "segmentsUndecided",
      open ? mark(open) : "",
      { segment: open?.name ?? "", why: open?.why ?? "" },
      evidence,
      CARD_SEGMENTS,
    ),
  };
}

function consistencyGate(item: Rec, linked: Rec[]): GateResult | undefined {
  const own = texts(item.segmentIds);
  const oneSided = own.filter((id) => !linked.some((s) => s.id === id));
  if (oneSided.length === 0) return undefined;
  return gate(
    "segment-consistency",
    "info",
    "CNV-10",
    "oneSided",
    `The item lists ${oneSided.length} segment(s) that do not list it back. The widget follows segment.json.`,
    { count: oneSided.length },
    oneSided.map(
      (id) => `segmentIds has ${short(id)}, which does not list the item`,
    ),
    CARD_SEGMENTS,
  );
}

/**
 * The widget's own audience, decided as the widget check decides it
 * (version-aware: the environment's setting from player 5.2.4, the
 * application-level one before). A user must also be in one of the item's
 * segments: when the widget's and the item's lists share none, only a user
 * in both sees it, which the files cannot tell (P4).
 */
function widgetStep(draft: Draft, segments: Rec[], usable: Rec[]): Step {
  const spec = KINDS[draft.kind];
  const envId = envIdOf(draft.evidence, undefined);
  const step = audienceStep(draft.evidence, envId);
  const audience = step.gates.find((g) => g.id === "widget-audience");
  if (audience?.reason !== "widgetLimited" || usable.length === 0) return step;
  const selected = widgetSegmentIds(draft.evidence, envId);
  if (usable.some((s) => selected.includes(text(s.id) ?? ""))) return step;
  const selectedNames =
    segments
      .filter((s) => selected.includes(text(s.id) ?? ""))
      .map((s) => text(s.name) ?? "(unnamed)")
      .join(", ") || `${selected.length} segment(s) not in segment.json`;
  const itemSegments = usable
    .map((s) => text(s.name) ?? "(unnamed)")
    .join(", ");
  return {
    ...step,
    gates: step.gates.map((g) =>
      g === audience
        ? gate(
            "widget-audience",
            "unknown",
            "CNV-11",
            "widgetDisjoint",
            `The widget is shown only to the segments ${selectedNames}, while this ${spec.label} is for ${itemSegments}: only a user in both sees it.`,
            { segments: selectedNames, itemSegments },
            [
              ...g.evidence,
              `widget segments: ${selectedNames}`,
              `item segments: ${itemSegments}`,
            ],
            CARD_WIDGET_AUDIENCE,
          )
        : g,
    ),
  };
}

/**
 * The item's name in the language the message named (JA 1496678461): the
 * player takes the locale row whose code equals the user's, else the `en`
 * row, and drops the item only when both are blank
 * (apty-dap `libs/shared/core/src/utilities/locale-fallback.ts:18-33`;
 * `cdn.service.ts:400,421,496,794,853@3f3adba` opt in to the fallback). A
 * regional entry such as fr-CA stands in for nothing: codes match only when
 * equal, with no alias for he/iw, id/in or no/nb (`locale.service.ts`
 * `getActiveLanguage`). This gate only runs on 5.x files; a 4.x tenant
 * stops at the version gate.
 */
function languageGate(
  draft: Draft,
  item: Rec,
): { gate: GateResult; cause?: Cause } {
  const code = draft.language ?? "";
  const language = languageName(code);
  const named = records(item.locales).filter((l) => text(l.name)?.trim());
  const locales = named.map((l) => String(l.locale)).join(", ");
  const lines = [
    `${KINDS[draft.kind].file}: named locales = ${locales || "none"}`,
  ];
  const params = { language, code };
  if (!localeField(item.locales, code, "name")) {
    const cause: Cause = {
      ruleId: "CNV-13",
      cardPageId: CARD_LANGUAGE,
      params: { ...params, name: labelOf(item) },
      summary: `"${labelOf(item)}" has no name in ${language} (${code}) or in English, so the widget drops it for ${language} users.`,
      fix: `In Studio, add and publish the ${language} translation, or an English one, which the player falls back to: its name, and the success and feedback messages if they are on.`,
      evidence: lines,
    };
    return {
      gate: gate(
        "language",
        "fail",
        "CNV-13",
        "localeMissing",
        cause.summary,
        params,
        lines,
        CARD_LANGUAGE,
      ),
      cause,
    };
  }
  if (!named.some((l) => l.locale === code)) {
    return {
      gate: gate(
        "language",
        "info",
        "CNV-13",
        "localeEnglish",
        `"${labelOf(item)}" has no name in ${language} (${code}), so it is shown in English.`,
        params,
        lines,
        CARD_LANGUAGE,
      ),
    };
  }
  return {
    gate: gate(
      "language",
      "pass",
      "CNV-13",
      "localeFound",
      `"${labelOf(item)}" has a name in ${language} (${code}).`,
      { ...params, locales: code },
      lines,
      CARD_LANGUAGE,
    ),
  };
}

/** 5.x shows an item only while its rule is true: a Hide kept from 4.x is read as Show (`rule-engine.mapper.ts:13-24@7136bd44`). */
export const isHideRule = (item: Rec): boolean =>
  text(item.visibilityRuleId) !== undefined &&
  item.visibilityRuleAction === "HIDE";

/** Neither the rule nor a dropped copy of it is in rule.json, or the file was never published. */
function isRuleMissing(evidence: ClientEvidence, item: Rec): boolean {
  const ruleId = text(item.visibilityRuleId);
  const file = fileOf(evidence, "rule.json");
  if (!ruleId || file.wholeFileRejected) return false;
  if (file.httpStatus === 404) return true;
  return isRead(file) && !records(file.json).some((r) => r.id === ruleId);
}

function missingRule(ruleId: string): { gate: GateResult; cause: Cause } {
  const rule = short(ruleId);
  const summary = `The item needs visibility rule ${rule}, which is not published, so the item never shows.`;
  const lines = [`rule.json: no rule ${rule}`];
  return {
    cause: {
      ruleId: "CNV-12",
      cardPageId: CARD_PAGE_ID,
      params: { rule, variant: "missing" },
      summary,
      fix: "In Studio, attach the visibility rule again, or remove it, and publish.",
      evidence: lines,
    },
    gate: gate(
      "visibility-rule",
      "fail",
      "CNV-12",
      "visibilityRuleMissing",
      summary,
      { rule },
      lines,
    ),
  };
}

function visibilityGate(
  evidence: ClientEvidence,
  item: Rec,
  rules: Rec[] | undefined,
): { gate: GateResult; cause?: Cause } {
  const ruleId = text(item.visibilityRuleId);
  if (!ruleId) {
    return {
      gate: gate(
        "visibility-rule",
        "pass",
        "CNV-12",
        "noVisibilityRule",
        "No visibility rule.",
      ),
    };
  }
  if (isRuleMissing(evidence, item)) return missingRule(ruleId);
  const rule = rules?.find((r) => r.id === ruleId);
  const name = text(rule?.name) ?? short(ruleId);
  const evaluation = evidence.ruleEval;
  if (rule && evaluation) {
    // The player shows the item when the rule is true, whatever the action (W5-22).
    const result = evaluation.results[ruleId] ?? "unknown";
    const why = decidingText(evaluation, ruleId);
    if (result === true) {
      return {
        gate: gate(
          "visibility-rule",
          "pass",
          "CNV-12",
          "visibilityTrue",
          `✓ Visibility rule "${name}" true: ${why}`,
          { rule: name, values: why },
        ),
      };
    }
    if (result === false) {
      const hide = isHideRule(item);
      const fixedIn = fixedInRelease(evaluation, ruleId);
      const summary = `✗ Visibility rule "${name}" false: ${why}${hide ? ". It was set to Hide, but 5.x shows an item only while its rule is true" : ""}`;
      const cause: Cause = {
        ruleId: "CNV-12",
        cardPageId: CARD_PAGE_ID,
        params: {
          rule: name,
          values: why,
          ...(hide ? { variant: "hide" } : {}),
        },
        summary,
        fix: hide
          ? `In Studio, turn the conditions of "${name}" around, so it is true where the item should show, and publish.`
          : fixedIn
            ? `Update the Apty Client to ${fixedIn} or newer: it decides this rule the right way.`
            : `Check the rule "${name}" against this page and user, and publish.`,
        evidence: [summary],
      };
      return {
        cause,
        gate: gate(
          "visibility-rule",
          "fail",
          "CNV-12",
          "visibilityFalse",
          summary,
          cause.params,
          cause.evidence,
        ),
      };
    }
    return {
      gate: gate(
        "visibility-rule",
        "unknown",
        "CNV-12",
        evaluation.invalid ? "rulePassInvalid" : "visibilityUndecided",
        `? Visibility rule "${name}" not decided: ${why}`,
        { rule: name, why },
      ),
    };
  }
  return { gate: browserDecidesGate(item, rule, name) };
}

/** Without the page's values the rule is left to the browser. */
function browserDecidesGate(
  item: Rec,
  rule: Rec | undefined,
  name: string,
): GateResult {
  const action = String(item.visibilityRuleAction ?? "SHOW");
  return gate(
    "visibility-rule",
    "unknown",
    "CNV-12",
    "visibilityRule",
    `The visibility rule "${name}" (${action}) is evaluated in the browser.`,
    { rule: name, action },
    text(rule?.summary) ? [`rule summary: ${text(rule?.summary)}`] : [],
  );
}

/**
 * What the player drops of the files (SE flow WP4): an item or rule it
 * skips or a file it reads as empty fail the row; a dropped segment that
 * listed the item only changes who sees it.
 */
function schemaGate(
  causes: Cause[],
  unlimited: ReturnType<typeof droppedSegments> = [],
  name = "",
): GateResult {
  const first = causes[0];
  if (first) {
    const reason: GateReason =
      first.ruleId === "SCH-02"
        ? "fileRejected"
        : first.ruleId === "SCH-04"
          ? "ruleDropped"
          : "itemDropped";
    return gate(
      "schema",
      "fail",
      first.ruleId,
      reason,
      causes.map((c) => c.summary).join(" "),
      first.params,
      causes.flatMap((c) => c.evidence),
    );
  }
  const segment = unlimited[0] as (typeof unlimited)[number];
  return gate(
    "schema",
    "info",
    "SCH-03",
    "segmentDropped",
    `The player dropped segment "${segment.name}" (segment.json item ${segment.index + 1}: ${segment.field} ${segment.reason}), so it does not limit who sees "${name}".`,
    {
      segment: segment.name,
      item: segment.index + 1,
      field: segment.field,
      reason: segment.reason,
      name,
    },
    unlimited.map(
      (s) =>
        `segment.json item ${s.index + 1} "${s.name}": ${s.field} ${s.reason}`,
    ),
  );
}

interface ContentCheckOptions {
  symptom?: "S-AUTO" | "S-LAUNCH";
  permalink?: Permalink;
  onboarding?: boolean;
}

/**
 * Runs the pack on what the loader read. With no query, every item of the
 * kind is scanned for the blockers the files show; with one, the item is
 * resolved by sourceId, exact name, then partial name.
 */
export function diagnoseContentNotVisible(
  evidence: ClientEvidence,
  kind: ContentKind,
  query?: string,
  language?: string,
  options: ContentCheckOptions = {},
): DiagnosisResult {
  return withNamedAs(
    checkContentNotVisible(evidence, kind, query, language, options),
    query,
  );
}

function checkContentNotVisible(
  evidence: ClientEvidence,
  kind: ContentKind,
  query: string | undefined,
  language: string | undefined,
  { symptom, permalink, onboarding }: ContentCheckOptions,
): DiagnosisResult {
  const spec = KINDS[kind];
  const draft: Draft = {
    kind,
    query: query?.trim() || undefined,
    language,
    evidence,
  };

  if (!evidence.connection.ok) {
    const { message, failure } = evidence.connection;
    return noData(
      draft,
      gate(
        "data",
        "fail",
        "CNV-00",
        connectionProblem({ failure, message }).reason,
        connectionProblem({ failure, message }).detail,
        { message, failure },
      ),
      connectionProblem({ failure, message }).next,
    );
  }
  if (looks4x(evidence)) {
    return diagnoseContentNotVisible4x(evidence, kind, query, onboarding);
  }

  const kindFile = fileOf(evidence, spec.file);
  const environment = notThere(kindFile)
    ? environmentUnpublished5x(evidence)
    : undefined;
  // An empty list, or none, is what this environment publishes: the player shows none of this kind.
  if (environment || !listKnown(kindFile)) {
    const problem = FILE_PROBLEMS[kindFile.status as Exclude<FileStatus, "ok">];
    const data = gate(
      "data",
      "fail",
      "CNV-00",
      problem.reason,
      problem.text(kindFile),
      fileParams(kindFile),
    );
    if (environment) {
      return finish(draft, [data, environment.gate], {
        status: "cause_found",
        headline: environment.cause.summary,
        causes: [environment.cause],
        nextCheck: "checkEnvironmentId",
      });
    }
    return noData(draft, data, problem.nextCheck);
  }

  const items = records(kindFile.json);
  const segmentFile = fileOf(evidence, "segment.json");
  // The rows the player keeps: a row it drops neither limits nor shows anything (SE flow WP4).
  const segments = isRead(segmentFile) ? keptRows(segmentFile) : undefined;
  const ruleFile = fileOf(evidence, "rule.json");
  const rules = isRead(ruleFile) ? keptRows(ruleFile) : undefined;
  const rejected = [
    kindFile,
    fileOf(evidence, "app-urls.json"),
    fileOf(evidence, "app-data.json"),
    segmentFile,
    ruleFile,
  ]
    .map((file) => rejectedFileCause(file, CARD_PAGE_ID))
    .filter((c): c is Cause => c !== undefined);

  const gates: GateResult[] = [
    gate(
      "data",
      "pass",
      "CNV-00",
      "filesRead",
      `${spec.file} read (${items.length} entries).`,
      { file: spec.file, count: items.length },
      filesFor(kind)
        .filter((name) => !(evidence.idsGiven && name === "app-urls.json"))
        .map((name) => {
          const file = fileOf(evidence, name);
          return `${name}: ${file.status}${file.httpStatus ? ` (HTTP ${file.httpStatus})` : ""}`;
        }),
    ),
    // WP15: with all three IDs given, app-urls.json is not read.
    ...(evidence.idsGiven ? [] : [environmentGate(evidence)]),
  ];
  // SE flow WP8: what stops the 5.x player from starting at all.
  const load = loadGroup5x(evidence);
  gates.push(...load.gates);
  if (rejected.length > 0) gates.push(schemaGate(rejected));

  if (items.length === 0) {
    const whole = rejectedFileCause(kindFile, CARD_PAGE_ID);
    if (!whole) return nonePublished(draft, kindFile, gates);
    return finish(
      draft,
      gates,
      { status: "cause_found", headline: whole.summary, causes: [whole] },
      { confidence: "likely", notChecked: NOT_CHECKED },
    );
  }
  if (!draft.query) return scan(draft, items, segments, gates);

  const matches = resolveItems(items, draft.query);
  if (matches.length === 0) {
    return notPublished(draft, items, segments ?? [], gates);
  }
  if (matches.length > 1) {
    const candidates = matches.map(
      (m) => `${labelOf(m)} (${short(text(m.sourceId) ?? "")})`,
    );
    gates.push(
      gate(
        "published",
        "unknown",
        "CNV-02",
        "severalMatch",
        `${matches.length} ${spec.label}s match "${draft.query}".`,
        { count: matches.length, name: draft.query },
        candidates,
      ),
    );
    return finish(
      draft,
      gates,
      {
        status: "candidates",
        headline: `${matches.length} ${spec.label}s match "${draft.query}". Which one is missing?`,
        causes: [],
        nextCheck: "whichOne",
      },
      { matched: candidates },
    );
  }

  const item = matches[0] as Rec;
  const sourceId = text(item.sourceId) ?? "";
  const label = labelOf(item);
  const causes: Cause[] = [...load.causes];
  gates.push(
    gate(
      "published",
      "pass",
      "CNV-02",
      "found",
      `"${label}" is in ${spec.file} for this environment.`,
      { name: label, file: spec.file },
      [`${label} (${short(sourceId)}), version ${String(item.versionNumber)}`],
    ),
  );

  const allFlags = flagCauses(kind, item);
  // An empty success or feedback message drops it from the list path only
  // (the widget list, launchers, checklists); auto-trigger opens it through
  // `getWorkflowById`, which does not check them (AUDIT-CORRECTIONS D2).
  const listOnly =
    symptom === "S-AUTO" ? allFlags.filter((c) => c.ruleId === "CNV-05") : [];
  const flags = allFlags.filter((c) => !listOnly.includes(c));
  causes.push(...flags);
  const schema = [
    droppedItemCause(kindFile, item, spec.label, label, CARD_PAGE_ID),
    droppedRuleCause(ruleFile, item, label, CARD_PAGE_ID),
    ...rejected,
  ].filter((c): c is Cause => c !== undefined);
  causes.push(...schema);
  const unlimited = droppedSegments(segmentFile, sourceId, spec.segmentField);
  gates.push(
    flags.length === 0 && listOnly.length > 0
      ? gate(
          "flags",
          "info",
          "CNV-05",
          "flagsListOnly",
          `${listOnly.map((c) => c.summary).join(" ")} Auto-trigger still opens it.`,
          { count: listOnly.length },
          listOnly.flatMap((c) => c.evidence),
        )
      : flags.length > 0
        ? gate(
            "flags",
            "fail",
            flags[0]?.ruleId ?? "CNV-03",
            "flagsFail",
            flags.map((c) => c.summary).join(" "),
            { count: flags.length },
            flags.flatMap((c) => c.evidence),
          )
        : gate(
            "flags",
            "pass",
            "CNV-03",
            "flagsOk",
            "Not hidden from the widget, and it has a name.",
            {
              languages: records(item.locales)
                .map((l) => String(l.locale))
                .join(", "),
            },
          ),
  );

  if (draft.language) {
    const language = languageGate(draft, item);
    gates.push(language.gate);
    if (language.cause) causes.push(language.cause);
  }

  const segment = segmentGate(draft, item, segments, rules);
  gates.push(segment.gate);
  if (segment.cause) causes.push(segment.cause);
  const consistency = consistencyGate(item, segment.linked);
  if (consistency) gates.push(consistency);

  const widget = widgetStep(draft, segments ?? [], segment.usable);
  gates.push(...widget.gates);
  causes.push(...widget.causes);

  const visibility = visibilityGate(evidence, item, rules);
  gates.push(visibility.gate);
  if (visibility.cause) causes.push(visibility.cause);
  // SE flow WP8: how a 5.x workflow shows in the widget list, and its names.
  if (kind === "workflow" && !symptom) {
    const list = listGroup5x(evidence, item, label, draft.language);
    gates.push(...list.gates);
    causes.push(...list.causes);
  }
  // SE flow WP8: the groups of the workflow symptom the message reports.
  if (kind === "workflow" && symptom) {
    const groups =
      symptom === "S-AUTO"
        ? [autoTriggerGroup5x(evidence, item, label)]
        : [
            launchGroup5x(evidence, item, label, permalink),
            stepsGroup5x(evidence, item, label),
          ];
    for (const group of groups) {
      gates.push(...group.gates);
      causes.push(...group.causes);
    }
  }
  const schemaFound = schema.filter((c) => !rejected.includes(c));
  if (schemaFound.length > 0 || unlimited.length > 0) {
    gates.push(schemaGate(schemaFound, unlimited, label));
  }

  const open = gates.some((g) => g.status === "unknown");
  const verdict: Verdict =
    causes.length > 0
      ? {
          status: "cause_found",
          headline: causes[0]?.summary ?? "",
          causes,
          ...(open ? { nextCheck: "openItems" as const } : {}),
        }
      : open
        ? {
            status: "candidates",
            headline: `No blocker in the files for "${label}". What is left is decided in the browser.`,
            causes: [],
            nextCheck: nextFromOpenRows(gates),
          }
        : {
            status: "no_cause_in_data",
            headline: `No cause in the files for "${label}".`,
            causes: [],
            nextCheck: "sendSupport",
          };

  return finish(draft, gates, verdict, {
    confidence: "likely",
    notChecked: NOT_CHECKED,
    matched: [`${label} (${short(sourceId)})`],
    name: label,
  });
}
