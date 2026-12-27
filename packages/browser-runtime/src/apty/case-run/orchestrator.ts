/**
 * The case run (SE flow WP10): the check groups a symptom needs, run on one
 * set of files fetched once per case. Each group names the files it reads
 * (`files(version, symptom)`); the run fetches their union and nothing
 * else, at most six at a time, then the item's own files once the item is
 * known, runs every group (a group that throws becomes a "?" row and never
 * fails the case), streams the rows and aggregates one result.
 */
import {
  type AptyVersion,
  aggregate,
  type CaseRunResult,
  type ChecklistRow,
  type SymptomId,
} from "@apty/agent-core";
import type {
  FilesContext,
  GroupInputBase,
  GroupOutput,
} from "../diagnosis/check-group.js";
import type { ClientEvidence } from "../diagnosis/types.js";
import { publishTimesFirst } from "../replay/catalogue.js";

export interface CaseGroup<Page> {
  id: string;
  files(
    version: AptyVersion,
    symptom: SymptomId,
    context?: FilesContext,
  ): string[];
  run(input: {
    evidence: ClientEvidence;
    symptoms: readonly SymptomId[];
    query?: string;
    step?: number;
    autoStart?: GroupInputBase["autoStart"];
    excess?: GroupInputBase["excess"];
    reported?: GroupInputBase["reported"];
    look?: GroupInputBase["look"];
    migrated?: boolean;
    page: Page;
    now: number;
  }): GroupOutput;
}

export interface CaseRunInput<Page> {
  version: "4.x" | "5.x";
  symptoms: readonly SymptomId[];
  query?: string;
  /** The workflow step the SE named, 1-based. */
  step?: number;
  autoStart?: GroupInputBase["autoStart"];
  excess?: GroupInputBase["excess"];
  reported?: GroupInputBase["reported"];
  look?: GroupInputBase["look"];
  migrated?: boolean;
  groups: readonly CaseGroup<Page>[];
  /** Reads content files through the case's one replay (each file fetched once per case). */
  load(names: readonly string[]): Promise<ClientEvidence>;
  /** The item's ID once the base files resolve it, for its own files. */
  itemIdOf?(evidence: ClientEvidence): string | undefined;
  /** Adds what the groups read beside the files (regex outcomes, rule results). */
  prepare?(evidence: ClientEvidence): Promise<ClientEvidence>;
  /** Why Apty's data could not be read at all, when it could not. */
  noDataOf?(evidence: ClientEvidence): string | undefined;
  /** The page facts the groups read, once the files say what to look for (base tag, step selectors). */
  pageOf(evidence: ClientEvidence): Promise<Page> | Page;
  now: number;
  signal?: AbortSignal;
  onRow?(row: ChecklistRow): void;
  /** The last run's rows, for "Changed since last check". */
  previous?: readonly ChecklistRow[];
}

/** @internal */
export const MAX_PARALLEL_FILES = 6;

/** The union of the groups' files for the symptoms, in first-named order. @internal */
export function filesOfCase<Page>(
  groups: readonly CaseGroup<Page>[],
  version: AptyVersion,
  symptoms: readonly SymptomId[],
  context?: FilesContext,
): string[] {
  const names = new Set<string>();
  for (const symptom of symptoms) {
    for (const group of groups) {
      for (const name of group.files(version, symptom, context))
        names.add(name);
    }
  }
  return publishTimesFirst([...names]);
}

function merge(into: ClientEvidence, more: ClientEvidence): ClientEvidence {
  return {
    ...more,
    ...into,
    observedNames: [...new Set([...into.observedNames, ...more.observedNames])],
    files: { ...into.files, ...more.files },
  };
}

async function loadAll(
  load: CaseRunInput<unknown>["load"],
  names: readonly string[],
  signal: AbortSignal | undefined,
  start: ClientEvidence | undefined,
): Promise<ClientEvidence | undefined> {
  let evidence = start;
  for (let at = 0; at < names.length; at += MAX_PARALLEL_FILES) {
    signal?.throwIfAborted();
    const read = await load(names.slice(at, at + MAX_PARALLEL_FILES));
    evidence = evidence ? merge(evidence, read) : read;
  }
  return evidence;
}

const EMPTY: ClientEvidence = {
  connection: { ok: true },
  observedNames: [],
  files: {},
};

/**
 * R2-m3: the Scripts group always gives CAP-02 (Ignore Selector conditions
 * that do not compile), since the element check stops before it when the
 * item or step is not found; where the element check gave it too, the
 * Scripts copy is dropped.
 */
function withoutScriptsCap02(
  rows: ChecklistRow[],
  causes: GroupOutput["causes"],
): { rows: ChecklistRow[]; causes: GroupOutput["causes"] } {
  const elsewhere = rows.some(
    (r) => r.ruleId === "CAP-02" && r.group !== "Scripts",
  );
  if (!elsewhere) return { rows, causes };
  const fromScripts = (x: { ruleId?: string; group: string }) =>
    x.ruleId === "CAP-02" && x.group === "Scripts";
  return {
    rows: rows.filter((r) => !fromScripts(r)),
    causes: causes.filter((c) => !fromScripts(c)),
  };
}

export async function runCase<Page>(
  input: CaseRunInput<Page>,
): Promise<CaseRunResult> {
  const { version, symptoms, signal } = input;
  const base = filesOfCase(input.groups, version, symptoms);
  let evidence = (await loadAll(input.load, base, signal, undefined)) ?? EMPTY;
  const itemId = input.itemIdOf?.(evidence);
  if (itemId) {
    const more = filesOfCase(input.groups, version, symptoms, {
      itemId,
    }).filter((name) => !base.includes(name));
    evidence = (await loadAll(input.load, more, signal, evidence)) ?? evidence;
  }
  signal?.throwIfAborted();
  if (input.prepare) evidence = await input.prepare(evidence);
  const page = await input.pageOf(evidence);
  signal?.throwIfAborted();
  const outputs = await Promise.allSettled(
    input.groups.map(async (group) =>
      group.run({
        evidence,
        symptoms,
        ...(input.query ? { query: input.query } : {}),
        ...(input.step ? { step: input.step } : {}),
        ...(input.autoStart ? { autoStart: input.autoStart } : {}),
        ...(input.excess ? { excess: input.excess } : {}),
        ...(input.reported ? { reported: input.reported } : {}),
        ...(input.look ? { look: input.look } : {}),
        ...(input.migrated ? { migrated: true } : {}),
        page,
        now: input.now,
      }),
    ),
  );
  signal?.throwIfAborted();
  const rows: ChecklistRow[] = [];
  const causes: GroupOutput["causes"] = [];
  outputs.forEach((settled, index) => {
    if (settled.status === "fulfilled") {
      rows.push(...settled.value.rows);
      causes.push(...settled.value.causes);
      return;
    }
    const reason =
      settled.reason instanceof Error
        ? settled.reason.message
        : String(settled.reason);
    rows.push({
      id: `${version}:group:${input.groups[index]?.id ?? index}`,
      group: "Not checked",
      label: `This check could not run: ${reason.slice(0, 160)}`,
      status: "unknown",
      source: "agent",
      version,
    });
  });
  const merged = withoutScriptsCap02(rows, causes);
  for (const row of merged.rows) input.onRow?.(row);
  const noData = input.noDataOf?.(evidence);
  return aggregate({
    version,
    symptoms,
    rows: merged.rows,
    causes: merged.causes,
    ...(noData ? { noData } : {}),
    ...(input.previous ? { previous: input.previous } : {}),
  });
}
