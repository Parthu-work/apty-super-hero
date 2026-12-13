/**
 * Drift (DOM Readiness design, section 5.5): after a client release, the
 * Configured selections stored with the kept capture are replayed on the
 * current states (a `next-build` run: proven by the release since the
 * capture, not by navigation facts), and every element whose selection
 * no longer lands on it is listed per state, before guide users hit it.
 *
 * What is kept follows the kept capture's rule (D-DR8): correlation keys
 * hold only salted hashes of text; a selector is kept only when every
 * value in it is identifier-shaped, otherwise it becomes a shape token and
 * its element "drift not checkable". A state URL is kept only when it
 * holds no withheld value.
 */
import {
  hashWithSalt,
  isIdentifierShaped,
  shapeToken,
  toUrlShape,
  type VerifySelection,
  type VerifyVerdict,
} from "@apty/dom-snapshot";
import {
  type ConfiguredFrameSelections,
  type SweepDeps,
  type SweepState,
  VERIFY_REPLAY_REQUEST,
  type VerifyReplayResponse,
} from "./sweep.js";

export const DRIFT_CONFIG_ID = "configured";

export interface DriftElement {
  key: string;
  ordinal: number;
  tag: string;
  role: string;
  /** The stored selector, or its shape token when it is not checkable. */
  selector: string;
  hostChain?: string[];
  shape: VerifySelection["shape"];
  checkable: boolean;
}

export interface DriftFrame {
  /** The frame key, or its hash when it is not identifier-shaped. */
  frameKey: string;
  checkable: boolean;
  elements: DriftElement[];
}

export interface DriftState {
  stateKey: string;
  url: string | null;
  frames: DriftFrame[];
}

export interface DriftBaseline {
  salt: string;
  states: DriftState[];
}

export type DriftStateStatus = "checked" | "not-checkable" | "failed";

export interface DriftBreak {
  tag: string;
  role: string;
  selector: string;
  verdict: Exclude<VerifyVerdict, "ABSENT">;
}

export interface DriftStateResult {
  stateKey: string;
  status: DriftStateStatus;
  reason?: string;
  checked: number;
  breaking: DriftBreak[];
  /** Elements the page no longer has (the presence check): not counted as breaking. */
  absent: number;
  notCheckable: number;
}

export interface DriftResult {
  states: DriftStateResult[];
  breaking: number;
}

const STABLE_VERDICTS: ReadonlySet<VerifyVerdict> = new Set([
  "DIRECT_STABLE",
  "RECOVERED_STABLE",
  "POSITIONAL_STABLE",
]);

const QUOTED = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g;
const ID_OR_CLASS = /[#.]((?:[^\s#.[\]:>+~,()"'\\]|\\.)+)/g;

function cssUnescape(value: string): string {
  return value.replace(/\\(.)/g, "$1");
}

/** Every value a selector carries: quoted attribute values, ids and classes. */
export function selectorValues(selector: string): string[] {
  const values: string[] = [];
  const unquoted = selector.replace(QUOTED, (_match, double, single) => {
    values.push(cssUnescape(double ?? single ?? ""));
    return '""';
  });
  for (const match of unquoted.matchAll(ID_OR_CLASS)) {
    values.push(cssUnescape(match[1]!));
  }
  return values.filter((value) => value !== "");
}

export function isCheckableSelector(selector: string): boolean {
  return selectorValues(selector).every(isIdentifierShaped);
}

/** The URL as is when nothing in it would be withheld, else null (that state cannot be revisited from the kept data). */
export function keepableUrl(url: string | null): string | null {
  if (!url) return null;
  const hashAt = url.indexOf("#");
  const base = hashAt < 0 ? url : url.slice(0, hashAt);
  const fragment = hashAt < 0 ? "" : url.slice(hashAt + 1);
  if (base.includes("?") || toUrlShape(base) !== base) return null;
  const parts = fragment.split(/[/?&=]/).filter(Boolean);
  return parts.every(isIdentifierShaped) ? url : null;
}

function keyParts(key: string): { tag: string; role: string } {
  const parts = key.split("|");
  return { tag: parts[2] ?? "", role: parts[3] ?? "" };
}

/** The Configured selections of a sweep, minimised for keeping. */
export function driftBaseline(
  configured: readonly ConfiguredFrameSelections[],
  states: readonly SweepState[],
  salt: string,
): DriftBaseline {
  return {
    salt,
    states: states.map((state) => ({
      stateKey: state.stateKey,
      url: keepableUrl(state.url),
      frames: configured
        .filter((frame) => frame.stateKey === state.stateKey)
        .map((frame) => {
          const frameCheckable =
            frame.frameKey === "top" || isIdentifierShaped(frame.frameKey);
          return {
            frameKey: frameCheckable
              ? frame.frameKey
              : `#h:${hashWithSalt(salt, frame.frameKey)}`,
            checkable: frameCheckable,
            elements: frame.selections.map(({ key, ordinal, selection }) => {
              const selectors = [
                selection.selector,
                ...(selection.hostChain ?? []),
              ];
              const checkable =
                frameCheckable && selectors.every(isCheckableSelector);
              const keep = (value: string) =>
                checkable ? value : shapeToken(value, salt);
              return {
                key: frameCheckable ? key : hashWithSalt(salt, key),
                ordinal,
                ...keyParts(key),
                selector: keep(selection.selector),
                ...(selection.hostChain
                  ? { hostChain: selection.hostChain.map(keep) }
                  : {}),
                shape: selection.shape,
                checkable,
              };
            }),
          };
        }),
    })),
  };
}

/**
 * Replay the kept Configured selections on the current states. Each state
 * is loaded fresh; its frames are found again by key.
 */
export async function runDriftCheck(
  deps: SweepDeps,
  baseline: DriftBaseline,
  options: { signal?: AbortSignal } = {},
): Promise<DriftResult> {
  const states: DriftStateResult[] = [];
  for (const state of baseline.states) {
    const elements = state.frames.flatMap((frame) => frame.elements);
    const notCheckable = elements.filter((e) => !e.checkable).length;
    const base = { stateKey: state.stateKey, notCheckable };
    if (state.url === null || notCheckable === elements.length) {
      states.push({
        ...base,
        status: "not-checkable",
        reason: state.url === null ? "url" : "selectors",
        checked: 0,
        breaking: [],
        absent: 0,
      });
      continue;
    }
    if (options.signal?.aborted) break;
    await deps.visit({ stateKey: state.stateKey, url: state.url });
    const counts = new Map<string, number>();
    const live = await deps.frames();
    for (const frame of live) {
      counts.set(frame.frameKey, (counts.get(frame.frameKey) ?? 0) + 1);
    }
    const breaking: DriftBreak[] = [];
    let checked = 0;
    let absent = 0;
    let failed: string | null = null;
    for (const frame of state.frames.filter((f) => f.checkable)) {
      const frameId =
        counts.get(frame.frameKey) === 1
          ? live.find((f) => f.frameKey === frame.frameKey)!.frameId
          : undefined;
      const stored = frame.elements.filter((e) => e.checkable);
      if (frameId === undefined) {
        failed = "frame-not-found";
        continue;
      }
      const reply = await deps.send<VerifyReplayResponse>(
        frameId,
        VERIFY_REPLAY_REQUEST,
        {
          salt: baseline.salt,
          frameKey: frame.frameKey,
          stored: stored.map((element) => ({
            key: element.key,
            ordinal: element.ordinal,
            byConfig: {
              [DRIFT_CONFIG_ID]: {
                selector: element.selector,
                ...(element.hostChain ? { hostChain: element.hostChain } : {}),
                shape: element.shape,
              },
            },
          })),
        },
      );
      if (!reply.success || !reply.data) {
        failed = reply.error ?? "no reply";
        continue;
      }
      const byKey = new Map(
        stored.map((element) => [
          JSON.stringify([element.key, element.ordinal]),
          element,
        ]),
      );
      for (const replay of reply.data.replays) {
        const verdict = replay.byConfig[DRIFT_CONFIG_ID]?.verdict ?? "ABSENT";
        const element = byKey.get(JSON.stringify([replay.key, replay.ordinal]));
        if (!element) continue;
        if (verdict === "ABSENT") {
          absent++;
          continue;
        }
        checked++;
        if (!STABLE_VERDICTS.has(verdict)) {
          breaking.push({
            tag: element.tag,
            role: element.role,
            selector: element.selector,
            verdict,
          });
        }
      }
    }
    states.push({
      ...base,
      status: failed && checked === 0 ? "failed" : "checked",
      ...(failed ? { reason: failed } : {}),
      checked,
      breaking,
      absent,
    });
  }
  return {
    states,
    breaking: states.reduce((sum, state) => sum + state.breaking.length, 0),
  };
}
