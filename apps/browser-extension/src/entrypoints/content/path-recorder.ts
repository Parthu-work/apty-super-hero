/**
 * DOM Config's recorded paths, frame half. While the side panel has armed
 * a frame, a passive capture-phase listener reports each click the person
 * makes (the control it lands on, `recordedControlFor`), each double-click,
 * and that typing happened, never what was typed. It never prevents,
 * stops or changes an event. An armed frame disarms itself when the panel
 * stops re-arming it.
 *
 * The replay of a recorded step clicks only the one element its path
 * resolves to, only while it is the same control, and never a
 * destructive-looking or submit-like one.
 */
import {
  isReplayableRecordedControl,
  locateDomPath,
  type RecordedControl,
  recordedControlFor,
  recordedTargetOf,
} from "@apty/dom-snapshot";

/** @internal exported for tests */
export const PATH_RECORD_ARM = "dom-config-path-record-arm";
/** @internal exported for tests */
export const PATH_RECORD_DISARM = "dom-config-path-record-disarm";
/** @internal exported for tests */
export const PATH_RECORDED_EVENT = "dom-config-path-event";
/** @internal exported for tests */
export const CLICK_RECORDED_CONTROL = "click-dom-config-recorded-control";

/** The panel re-arms every frame well within this; a frame it forgot stops on its own. */
const ARM_TTL_MS = 30_000;
const TYPED_THROTTLE_MS = 1_000;
const OWN_UI_IDS = new Set([
  "apty-agent-content-root",
  "apty-agent-border-overlay",
]);

type PathEvent =
  | { kind: "click" | "dblclick"; control: RecordedControl }
  | { kind: "typed" };

type SendResponse = (response: unknown) => void;

let armed: { salt: string; until: number } | null = null;
let lastTypedAt = 0;

const isOwnUi = (element: Element) => OWN_UI_IDS.has(element.id);

function isArmed(now = Date.now()): boolean {
  if (armed && now > armed.until) disarm();
  return armed !== null;
}

function post(event: PathEvent): void {
  if (!armed) return;
  chrome.runtime
    .sendMessage({ request: PATH_RECORDED_EVENT, salt: armed.salt, event })
    .catch(() => {});
}

/**
 * The parts of a DOM event the recorder reads; a test can build one.
 * @internal
 */
export interface RecordableEvent {
  type: string;
  isTrusted: boolean;
  detail?: number;
  key?: string;
  target?: EventTarget | null;
  composedPath?: () => EventTarget[];
}

function isEditable(target: EventTarget | null | undefined): boolean {
  const element = target as HTMLElement | null | undefined;
  if (!element || typeof element.matches !== "function") return false;
  return (
    element.isContentEditable ||
    element.matches("input, textarea, select, [contenteditable]")
  );
}

function pathEventOf(event: RecordableEvent, salt: string): PathEvent | null {
  if (event.type === "click" || event.type === "dblclick") {
    // The second click of a double-click: the dblclick event that follows reports it.
    if (event.type === "click" && (event.detail ?? 0) >= 2) return null;
    const target = recordedTargetOf(event.composedPath?.() ?? [], isOwnUi);
    if (!target) return null;
    return { kind: event.type, control: recordedControlFor(target, { salt }) };
  }
  const typed =
    event.type === "input" ||
    (event.type === "keydown" &&
      event.key === "Enter" &&
      isEditable(event.target));
  return typed ? { kind: "typed" } : null;
}

/** @internal exported for tests: what one event reports, and whether it was sent. */
export function recordEvent(
  event: RecordableEvent,
  now = Date.now(),
): PathEvent | null {
  if (!isArmed(now) || !event.isTrusted) return null;
  const reported = pathEventOf(event, armed!.salt);
  if (!reported) return null;
  if (reported.kind === "typed") {
    if (now - lastTypedAt < TYPED_THROTTLE_MS) return null;
    lastTypedAt = now;
  }
  post(reported);
  return reported;
}

const onEvent = (event: Event) => {
  recordEvent(event);
};

const RECORDED_TYPES = ["click", "dblclick", "input", "keydown"];

function listen(on: boolean): void {
  const options = { capture: true, passive: true } as const;
  for (const type of RECORDED_TYPES) {
    if (on) window.addEventListener(type, onEvent, options);
    else window.removeEventListener(type, onEvent, options);
  }
}

/** @internal exported for tests */
export function arm(salt: string, now = Date.now()): void {
  if (!armed) listen(true);
  if (armed?.salt !== salt) lastTypedAt = 0;
  armed = { salt, until: now + ARM_TTL_MS };
}

/** @internal exported for tests */
export function disarm(): void {
  if (armed) listen(false);
  armed = null;
}

interface RecordedClickRequest {
  domPath?: unknown;
  targetId?: unknown;
  salt?: unknown;
  action?: unknown;
}

type ClickOutcome = { clicked: true } | { clicked: false; reason: string };

function press(element: Element, action: "click" | "dblclick"): void {
  const click = () =>
    typeof (element as HTMLElement).click === "function"
      ? (element as HTMLElement).click()
      : element.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            composed: true,
          }),
        );
  click();
  if (action !== "dblclick") return;
  click();
  element.dispatchEvent(
    new MouseEvent("dblclick", {
      bubbles: true,
      cancelable: true,
      composed: true,
      detail: 2,
    }),
  );
}

/** @internal exported for tests */
export function clickRecordedControl(
  request: RecordedClickRequest & Record<string, unknown>,
): ClickOutcome {
  const path = typeof request.domPath === "string" ? request.domPath : "";
  const salt = typeof request.salt === "string" ? request.salt : "";
  if (!path || typeof request.targetId !== "string") {
    return {
      clicked: false,
      reason: "No control path and identity were given.",
    };
  }
  const located = locateDomPath(document, path);
  if (!located.element) {
    return {
      clicked: false,
      reason:
        located.reason === "ambiguous"
          ? "The recorded path matches more than one element, so none is clicked."
          : "The recorded control could no longer be found.",
    };
  }
  const control = recordedControlFor(located.element, { salt });
  if (!isReplayableRecordedControl(control)) {
    return {
      clicked: false,
      reason:
        "The control looks like it saves, submits or deletes something, so it is not clicked.",
    };
  }
  if (control.targetId !== request.targetId) {
    return {
      clicked: false,
      reason:
        "The element at this path is a different control than the one recorded.",
    };
  }
  press(located.element, request.action === "dblclick" ? "dblclick" : "click");
  return { clicked: true };
}

/** Answers the recorder's messages; any other message is not this responder's (false). */
export function handlePathRecorderMessage(
  message: { request?: unknown } & Record<string, unknown>,
  sendResponse: SendResponse,
): boolean {
  switch (message?.request) {
    case PATH_RECORD_ARM:
      if (typeof message.salt !== "string" || !message.salt) {
        sendResponse({ success: false, error: "No recording salt was given." });
        return true;
      }
      arm(message.salt);
      sendResponse({ success: true, data: { armed: true } });
      return true;
    case PATH_RECORD_DISARM:
      disarm();
      sendResponse({ success: true, data: { armed: false } });
      return true;
    case CLICK_RECORDED_CONTROL:
      try {
        sendResponse({ success: true, data: clickRecordedControl(message) });
      } catch (error) {
        sendResponse({
          success: false,
          error:
            error instanceof Error
              ? error.message
              : "Failed to click the recorded control",
        });
      }
      return true;
    default:
      return false;
  }
}
