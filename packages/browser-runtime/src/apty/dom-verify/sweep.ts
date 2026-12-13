/**
 * The verify sweep (DOM Readiness design, section 5.3): per state, two
 * fresh-document visits. Visit 1 captures, in every frame, the selection
 * each planned config would store; visit 2 replays them with the presence
 * check. The verdicts feed `selectRules`; the combined set B+K* is swept
 * the same way when the accepted set is not the one already captured.
 *
 * Frames are addressed by `frameKey` and resolved again after every
 * visit: a `frameId` names nothing, or another frame, after a navigation
 * (B4). A visit that did not produce a new document is a `repeat` and
 * gives no evidence (`classifyRun`).
 */
import type {
  CapturedElementSelections,
  DomConfigSchema,
  NavigationFacts,
  ReplayedElementSelections,
  VerifySelection,
} from "@apty/dom-snapshot";
import { classifyRun } from "../dom-evidence/run-types.js";
import type { SelectorShape } from "../dom-readiness/types.js";
import { DEFAULT_VERIFY_LIMITS } from "./limits.js";
import {
  BASELINE_CONFIG_ID,
  COMBINED_CONFIG_ID,
  candidateConfigId,
  combinedConfig,
  planVerification,
} from "./plan.js";
import { selectRules } from "./select-rules.js";
import type {
  CandidateRule,
  CombinedOutcomeRow,
  ElementVerdictRow,
  PlannedConfig,
  RuleSelection,
  RuleTest,
} from "./types.js";

export const VERIFY_CAPTURE_REQUEST = "dom-config-verify-capture";
export const VERIFY_REPLAY_REQUEST = "dom-config-verify-replay";

export const SWEEP_LIMITS = {
  maxElementsPerState: 4000,
} as const;

export interface VerifyCaptureResponse {
  selections: CapturedElementSelections[];
  partial: boolean;
  computations: number;
  closedShadowSuspects: number;
  navigationFacts: NavigationFacts;
}

export interface VerifyReplayResponse {
  replays: ReplayedElementSelections[];
  partial: boolean;
  plays: number;
  navigationFacts: NavigationFacts;
}

export interface FrameReply<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface SweepState {
  stateKey: string;
  /** Where a fresh document of the state loads from; null for a state only a click reaches. */
  url: string | null;
}

export interface SweepFrame {
  frameId: number;
  frameKey: string;
}

export interface SweepDeps {
  /** Loads the state in a new document (navigate, or reload when only the fragment differs). */
  visit(state: SweepState): Promise<void>;
  /** The live frames after the last visit; called again after every visit. */
  frames(): Promise<SweepFrame[]>;
  send<T>(
    frameId: number,
    request: string,
    payload: Record<string, unknown>,
  ): Promise<FrameReply<T>>;
}

export interface SweepOptions {
  candidates: readonly CandidateRule[];
  baseline: DomConfigSchema;
  states: readonly SweepState[];
  /** One salt for every visit, so correlation keys pair across them. */
  salt: string;
  ignoredRoots?: readonly string[];
  maxConfigsPerState?: number;
  maxElementsPerState?: number;
  signal?: AbortSignal;
  onProgress?: (progress: SweepProgress) => void;
}

export interface SweepProgress {
  stateIndex: number;
  stateCount: number;
  stateKey: string;
  pass: number;
}

export type StateSweepStatus =
  | "verified"
  | "repeat"
  | "unreachable"
  | "skipped"
  | "failed";

export interface StateSweepResult {
  stateKey: string;
  status: StateSweepStatus;
  reason?: string;
  /** Configs whose selections were captured in this state, every pass included (speed gate counter). */
  configsChecked: number;
  elements: number;
  computations: number;
  partial: boolean;
}

/** The B+K* selection of each element of a frame: what drift replays after a release. */
export interface ConfiguredFrameSelections {
  stateKey: string;
  frameKey: string;
  selections: Array<{
    key: string;
    ordinal: number;
    selection: VerifySelection;
  }>;
}

export interface SweepResult {
  selection: RuleSelection;
  states: StateSweepResult[];
  partial: boolean;
  configured: ConfiguredFrameSelections[];
  counters: {
    configsCheckedPerState: Record<string, number>;
    computations: number;
    plays: number;
  };
}

interface FramePass {
  frameKey: string;
  captured: CapturedElementSelections[];
  replayed: ReplayedElementSelections[];
}

interface StatePass {
  frames: FramePass[];
  computations: number;
  plays: number;
  partial: boolean;
}

type PassOutcome =
  | { ok: true; pass: StatePass }
  | { ok: false; status: StateSweepStatus; reason: string };

function elementKey(key: string, ordinal: number): string {
  return JSON.stringify([key, ordinal]);
}

function uniqueFrames(frames: readonly SweepFrame[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const frame of frames) {
    counts.set(frame.frameKey, (counts.get(frame.frameKey) ?? 0) + 1);
  }
  return new Map(
    frames
      .filter((frame) => counts.get(frame.frameKey) === 1)
      .map((frame) => [frame.frameKey, frame.frameId]),
  );
}

function topFrameId(frames: Map<string, number>): number {
  return frames.get("top") ?? 0;
}

/** `SelectorShape` at capture time: the stored selection resolved its own element uniquely. */
export function shapeOfSelection(selection: VerifySelection): SelectorShape {
  return {
    ...selection.shape,
    ambiguous: false,
    resolved: true,
    inaccessible: false,
  };
}

async function readFacts(
  deps: SweepDeps,
  frameId: number,
  salt: string,
): Promise<NavigationFacts | null> {
  const reply = await deps.send<VerifyReplayResponse>(
    frameId,
    VERIFY_REPLAY_REQUEST,
    { salt, frameKey: "top", stored: [] },
  );
  return reply.success && reply.data ? reply.data.navigationFacts : null;
}

/** Visit 1 captures under `configs`, visit 2 replays; both must be proven fresh. */
async function sweepState(
  deps: SweepDeps,
  state: SweepState,
  configs: readonly PlannedConfig[],
  options: Pick<SweepOptions, "salt" | "ignoredRoots" | "maxElementsPerState">,
): Promise<PassOutcome> {
  if (state.url === null) {
    return {
      ok: false,
      status: "unreachable",
      reason: "only a click reaches this state",
    };
  }
  const { salt } = options;
  const ignoredRoots = [...(options.ignoredRoots ?? [])];
  const maxElements =
    options.maxElementsPerState ?? SWEEP_LIMITS.maxElementsPerState;
  const before = await readFacts(
    deps,
    topFrameId(uniqueFrames(await deps.frames())),
    salt,
  );

  await deps.visit(state);
  const firstFrames = uniqueFrames(await deps.frames());
  const schemas = Object.fromEntries(
    configs.map((config) => [config.id, config.schema]),
  );
  const captured: Array<{ frameKey: string; data: VerifyCaptureResponse }> = [];
  for (const [frameKey, frameId] of firstFrames) {
    const reply = await deps.send<VerifyCaptureResponse>(
      frameId,
      VERIFY_CAPTURE_REQUEST,
      { salt, frameKey, configs: schemas, ignoredRoots, maxElements },
    );
    if (reply.success && reply.data)
      captured.push({ frameKey, data: reply.data });
  }
  const top = captured.find((frame) => frame.frameKey === "top");
  if (!top) {
    return {
      ok: false,
      status: "failed",
      reason: "the top frame did not answer the capture",
    };
  }
  const first = classifyRun("fresh-document", before, top.data.navigationFacts);
  if (first.runType === "repeat") {
    return { ok: false, status: "repeat", reason: first.reason ?? "repeat" };
  }

  await deps.visit(state);
  const secondFrames = uniqueFrames(await deps.frames());
  const frames: FramePass[] = [];
  let plays = 0;
  let partial = captured.some((frame) => frame.data.partial);
  let secondFacts: NavigationFacts | null = null;
  for (const { frameKey, data } of captured) {
    const frameId = secondFrames.get(frameKey);
    if (frameId === undefined) {
      partial = true;
      continue;
    }
    const reply = await deps.send<VerifyReplayResponse>(
      frameId,
      VERIFY_REPLAY_REQUEST,
      { salt, frameKey, stored: data.selections },
    );
    if (!reply.success || !reply.data) {
      partial = true;
      continue;
    }
    if (frameKey === "top") secondFacts = reply.data.navigationFacts;
    plays += reply.data.plays;
    partial ||= reply.data.partial;
    frames.push({
      frameKey,
      captured: data.selections,
      replayed: reply.data.replays,
    });
  }
  if (!secondFacts) {
    return {
      ok: false,
      status: "failed",
      reason: "the top frame did not answer the replay",
    };
  }
  const second = classifyRun(
    "fresh-document",
    top.data.navigationFacts,
    secondFacts,
  );
  if (second.runType === "repeat") {
    return { ok: false, status: "repeat", reason: second.reason ?? "repeat" };
  }
  return {
    ok: true,
    pass: {
      frames,
      computations: captured.reduce((sum, f) => sum + f.data.computations, 0),
      plays,
      partial,
    },
  };
}

/** One row per element present in visit 1, its replay per config. */
export function verdictRows(
  stateKey: string,
  frames: readonly FramePass[],
): ElementVerdictRow[] {
  const rows: ElementVerdictRow[] = [];
  for (const frame of frames) {
    const replayed = new Map(
      frame.replayed.map((replay) => [
        elementKey(replay.key, replay.ordinal),
        replay,
      ]),
    );
    for (const element of frame.captured) {
      const replay = replayed.get(elementKey(element.key, element.ordinal));
      if (!replay) continue;
      const byConfig: ElementVerdictRow["byConfig"] = {};
      for (const [configId, selection] of Object.entries(element.byConfig)) {
        const verdict = replay.byConfig[configId]?.verdict ?? "ABSENT";
        byConfig[configId] = {
          verdicts: [verdict],
          selector: shapeOfSelection(selection),
        };
      }
      rows.push({
        stateKey,
        key: element.key,
        ...(element.ordinal ? { ordinal: element.ordinal } : {}),
        byConfig,
      });
    }
  }
  return rows;
}

function combinedRows(
  rows: readonly ElementVerdictRow[],
  configId: string,
): CombinedOutcomeRow[] {
  return rows.flatMap((row) => {
    const outcome = row.byConfig[configId] ?? row.byConfig[BASELINE_CONFIG_ID];
    return outcome
      ? [
          {
            stateKey: row.stateKey,
            key: row.key,
            ...(row.ordinal !== undefined ? { ordinal: row.ordinal } : {}),
            outcome,
          },
        ]
      : [];
  });
}

function setKey(ruleIds: readonly string[]): string {
  return JSON.stringify([...ruleIds].sort());
}

function configuredSelections(
  stateKey: string,
  frames: readonly FramePass[],
  configId: string,
): ConfiguredFrameSelections[] {
  return frames.map((frame) => ({
    stateKey,
    frameKey: frame.frameKey,
    selections: frame.captured.flatMap((element) => {
      const selection =
        element.byConfig[configId] ?? element.byConfig[BASELINE_CONFIG_ID];
      return selection
        ? [{ key: element.key, ordinal: element.ordinal, selection }]
        : [];
    }),
  }));
}

/**
 * Sweep every state the plan admits, then select the rules. The accepted
 * set is checked together: B+K* over every tested rule is captured with
 * the first pass; any other set `selectRules` asks for is swept on
 * demand, at most `maxCombinedPasses` times.
 */
export async function runVerifySweep(
  deps: SweepDeps,
  options: SweepOptions,
): Promise<SweepResult> {
  const maxConfigs =
    options.maxConfigsPerState ?? DEFAULT_VERIFY_LIMITS.maxConfigsPerState;
  const reachable = new Set(
    options.states.filter((s) => s.url !== null).map((s) => s.stateKey),
  );
  const plan = planVerification(
    options.candidates,
    options.baseline,
    options.states.map((state) => ({
      stateKey: state.stateKey,
      runTypes: reachable.has(state.stateKey)
        ? ["fresh-document", "fresh-document"]
        : ["initial"],
    })),
    { maxConfigsPerState: maxConfigs },
  );
  const byKey = new Map(options.states.map((s) => [s.stateKey, s]));
  const rulesById = new Map(options.candidates.map((r) => [r.id, r]));
  const results = new Map<string, StateSweepResult>();
  const rowsByState = new Map<string, ElementVerdictRow[]>();
  const framesByState = new Map<string, FramePass[]>();
  const combinedCache = new Map<
    string,
    { rows: ElementVerdictRow[]; frames: Map<string, FramePass[]> }
  >();
  let computations = 0;
  let plays = 0;

  for (const skipped of plan.skippedStates) {
    results.set(skipped.stateKey, {
      stateKey: skipped.stateKey,
      status: "unreachable",
      reason: "only a click reaches this state",
      configsChecked: 0,
      elements: 0,
      computations: 0,
      partial: false,
    });
  }

  const tested =
    plan.states[0]?.configs
      .filter((config) => config.role === "candidate")
      .flatMap((config) => config.ruleIds) ?? [];

  for (const [index, statePlan] of plan.states.entries()) {
    const state = byKey.get(statePlan.stateKey)!;
    if (options.signal?.aborted) {
      results.set(state.stateKey, {
        stateKey: state.stateKey,
        status: "skipped",
        reason: "stopped",
        configsChecked: 0,
        elements: 0,
        computations: 0,
        partial: true,
      });
      continue;
    }
    options.onProgress?.({
      stateIndex: index + 1,
      stateCount: plan.states.length,
      stateKey: state.stateKey,
      pass: 1,
    });
    const outcome = await sweepState(deps, state, statePlan.configs, options);
    if (!outcome.ok) {
      results.set(state.stateKey, {
        stateKey: state.stateKey,
        status: outcome.status,
        reason: outcome.reason,
        configsChecked: statePlan.configs.length,
        elements: 0,
        computations: 0,
        partial: true,
      });
      continue;
    }
    const rows = verdictRows(state.stateKey, outcome.pass.frames);
    rowsByState.set(state.stateKey, rows);
    framesByState.set(state.stateKey, outcome.pass.frames);
    computations += outcome.pass.computations;
    plays += outcome.pass.plays;
    results.set(state.stateKey, {
      stateKey: state.stateKey,
      status: "verified",
      configsChecked: statePlan.configs.length,
      elements: rows.length,
      computations: outcome.pass.computations,
      partial: outcome.pass.partial || statePlan.partial,
    });
  }

  const allRows = [...rowsByState.values()].flat();
  if (tested.length) {
    combinedCache.set(setKey(tested), {
      rows: combinedRows(allRows, COMBINED_CONFIG_ID).map((row) => ({
        stateKey: row.stateKey,
        key: row.key,
        ...(row.ordinal !== undefined ? { ordinal: row.ordinal } : {}),
        byConfig: { [COMBINED_CONFIG_ID]: row.outcome },
      })),
      frames: new Map(framesByState),
    });
  }

  const tests: RuleTest[] = tested.map((ruleId) => ({
    ruleId,
    configId: candidateConfigId(ruleId),
  }));
  const evaluateWithCache =
    (missing: string[][]) => (ruleIds: readonly string[]) => {
      const cached = combinedCache.get(setKey(ruleIds));
      if (!cached) {
        missing.push([...ruleIds]);
        return [];
      }
      return combinedRows(cached.rows, COMBINED_CONFIG_ID);
    };

  const select = (missing: string[][]) =>
    selectRules({
      baselineId: BASELINE_CONFIG_ID,
      rows: allRows,
      tests,
      notVerified: plan.notVerified,
      evaluateCombined: evaluateWithCache(missing),
    });
  let missing: string[][] = [];
  let selection = select(missing);
  for (
    let pass = 0;
    missing[0] &&
    !options.signal?.aborted &&
    pass < DEFAULT_VERIFY_LIMITS.maxCombinedPasses;
    pass++
  ) {
    const need = missing[0];
    const config = combinedConfig(
      options.baseline,
      need.map((id) => rulesById.get(id)!),
    );
    const rows: ElementVerdictRow[] = [];
    const frames = new Map<string, FramePass[]>();
    for (const [stateKey] of rowsByState) {
      const state = byKey.get(stateKey)!;
      options.onProgress?.({
        stateIndex: [...rowsByState.keys()].indexOf(stateKey) + 1,
        stateCount: rowsByState.size,
        stateKey,
        pass: pass + 2,
      });
      const baselineConfig = plan.states.find((s) => s.stateKey === stateKey)!
        .configs[0]!;
      const outcome = await sweepState(
        deps,
        state,
        [baselineConfig, config],
        options,
      );
      const result = results.get(stateKey)!;
      result.configsChecked += 2;
      if (!outcome.ok) {
        result.partial = true;
        continue;
      }
      computations += outcome.pass.computations;
      plays += outcome.pass.plays;
      result.computations += outcome.pass.computations;
      frames.set(stateKey, outcome.pass.frames);
      rows.push(...verdictRows(stateKey, outcome.pass.frames));
    }
    combinedCache.set(setKey(need), { rows, frames });
    missing = [];
    selection = select(missing);
  }

  const final = combinedCache.get(setKey(selection.accepted));
  const configured =
    selection.accepted.length && final
      ? [...final.frames].flatMap(([stateKey, frames]) =>
          configuredSelections(stateKey, frames, COMBINED_CONFIG_ID),
        )
      : [...framesByState].flatMap(([stateKey, frames]) =>
          configuredSelections(stateKey, frames, BASELINE_CONFIG_ID),
        );
  const states = options.states.map((s) => results.get(s.stateKey)!);
  if (!states.some((state) => state.status === "verified")) {
    selection = {
      rules: options.candidates
        .map((rule) => ({
          ruleId: rule.id,
          status: "not-verified" as const,
          rescued: 0,
          harmed: 0,
          states: [],
          reason: "no-fresh-state" as const,
        }))
        .sort((a, b) =>
          a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0,
        ),
      accepted: [],
      combined: { passes: [], settled: null },
      partial: true,
    };
  }
  return {
    selection,
    states,
    partial:
      selection.partial ||
      states.some((s) => s.partial || s.status !== "verified"),
    configured,
    counters: {
      configsCheckedPerState: Object.fromEntries(
        states.map((s) => [s.stateKey, s.configsChecked]),
      ),
      computations,
      plays,
    },
  };
}
