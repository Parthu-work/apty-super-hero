/**
 * Recording the SE's own clicks from a start screen to a page DOM Config
 * cannot load by URL (a shell that keeps one URL across programs, record
 * ids in the query). The frames report each click as a structural path
 * and a salted identity, never page text (`path-recorder.ts`); a label is
 * shown while recording only, and never kept. Typing only marks the path:
 * no typed value ever reaches the panel.
 *
 * Events are handled one at a time, in order: each click waits for a
 * possible second click and for the DOM to settle, then the state's
 * fingerprint is read, so the replay can confirm the arrival. A click
 * followed by another before that leaves its arrival unconfirmed (empty);
 * the replay then relies on the next control being found, unique and the
 * same, and on the page's own fingerprint at the end.
 */
import { isKeepableFrameKey } from "../dom-verify/keepable.js";
import type { RecordedPath, RecordedPathStep } from "./types.js";

export const PATH_RECORD_ARM = "dom-config-path-record-arm";
export const PATH_RECORD_DISARM = "dom-config-path-record-disarm";
/** @internal exported for tests */
export const PATH_RECORDED_EVENT = "dom-config-path-event";

/**
 * What a frame reports for the control a click landed on (`recordedControlFor`).
 * @internal
 */
export interface RecordedControlEvent {
  domPath: string;
  targetId: string;
  label: string;
  looksDestructive: boolean;
  submitLike: boolean;
}

export type PathEvent =
  | { kind: "click" | "dblclick"; control: RecordedControlEvent }
  | { kind: "typed" };

/** One step as the panel shows it while recording; the label is display only. */
export interface RecordingStepView {
  label: string;
  action: "click" | "dblclick";
  unsafe: boolean;
  /** The frame it was in has no identity that may be kept: the path is not kept after the panel closes. */
  frameNotKept: boolean;
}

export interface RecordingView {
  path: RecordedPath;
  steps: RecordingStepView[];
  /** Clicks whose frame or arrival could not be read: the path will not replay as recorded. */
  lost: number;
}

export interface PathRecorderDeps {
  /** The live frame key of the frame that reported, or null. */
  frameKeyOf(frameId: number): Promise<string | null>;
  /** Waits out a possible second click and lets the DOM settle. */
  settle(): Promise<void>;
  /** The live state's fingerprint, or null when unreadable. */
  fingerprint(): Promise<string | null>;
}

export interface PathRecorder {
  receive(event: PathEvent, frameId: number): Promise<void>;
  view(): RecordingView;
  /** Resolves once every event received so far is handled. */
  idle(): Promise<void>;
}

export interface RecordingStart {
  startUrl: string;
  startFingerprint: string;
  salt: string;
}

const isEvent = (value: unknown): value is PathEvent => {
  const event = value as PathEvent | null;
  if (!event || typeof event !== "object") return false;
  if (event.kind === "typed") return true;
  if (event.kind !== "click" && event.kind !== "dblclick") return false;
  const control = event.control as Partial<RecordedControlEvent> | undefined;
  return (
    typeof control?.domPath === "string" &&
    control.domPath !== "" &&
    typeof control.targetId === "string"
  );
};

/** Whether a message is a frame's report, for this recording's salt. */
export function pathEventOf(message: unknown, salt: string): PathEvent | null {
  const candidate = message as {
    request?: unknown;
    salt?: unknown;
    event?: unknown;
  } | null;
  if (
    candidate?.request !== PATH_RECORDED_EVENT ||
    candidate.salt !== salt ||
    !isEvent(candidate.event)
  ) {
    return null;
  }
  return candidate.event;
}

export function createPathRecorder(
  start: RecordingStart,
  deps: PathRecorderDeps,
): PathRecorder {
  const steps: RecordedPathStep[] = [];
  const views: RecordingStepView[] = [];
  let typed = false;
  let lost = 0;
  let received = 0;
  let queue = Promise.resolve();

  /**
   * The state a click led to; unconfirmed (empty) when the SE acted again
   * before it settled or was read: the screen it showed is gone.
   */
  const arrival = async (order: number) => {
    await deps.settle();
    if (received !== order) return "";
    const fingerprint = await deps.fingerprint();
    if (received !== order) return "";
    if (fingerprint === null) lost++;
    return fingerprint ?? "";
  };

  const handle = async (event: PathEvent, frameId: number, order: number) => {
    if (event.kind === "typed") {
      typed = true;
      return;
    }
    const frameKey = await deps.frameKeyOf(frameId);
    if (frameKey === null) {
      lost++;
      return;
    }
    const { control } = event;
    const unsafe = control.looksDestructive || control.submitLike;
    const last = steps.at(-1);
    if (
      event.kind === "dblclick" &&
      last &&
      last.frameKey === frameKey &&
      last.domPath === control.domPath &&
      last.targetId === control.targetId
    ) {
      last.action = "dblclick";
      last.fingerprint = await arrival(order);
      views[views.length - 1]!.action = "dblclick";
      return;
    }
    const step: RecordedPathStep = {
      frameKey,
      domPath: control.domPath,
      targetId: control.targetId,
      action: event.kind,
      fingerprint: "",
      ...(unsafe ? { unsafe: true as const } : {}),
    };
    steps.push(step);
    views.push({
      label: control.label,
      action: event.kind,
      unsafe,
      frameNotKept: !isKeepableFrameKey(frameKey),
    });
    step.fingerprint = await arrival(order);
  };

  return {
    receive(event, frameId) {
      const order = ++received;
      queue = queue
        .then(() => handle(event, frameId, order))
        .catch(() => {
          lost++;
        });
      return queue;
    },
    view: () => ({
      path: {
        startUrl: start.startUrl,
        startFingerprint: start.startFingerprint,
        salt: start.salt,
        steps: steps.map((step) => ({ ...step })),
        typed,
      },
      steps: views.map((view) => ({ ...view })),
      lost,
    }),
    idle: () => queue,
  };
}
