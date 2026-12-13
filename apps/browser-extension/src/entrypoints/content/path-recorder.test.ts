import { buildComposedDomPath, recordedControlFor } from "@apty/dom-snapshot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  arm,
  CLICK_RECORDED_CONTROL,
  disarm,
  handlePathRecorderMessage,
  PATH_RECORD_ARM,
  PATH_RECORD_DISARM,
  PATH_RECORDED_EVENT,
  type RecordableEvent,
  recordEvent,
} from "./path-recorder";

const sendMessage = vi.fn();
const SALT = "salt-1";

function clickOn(
  element: Element,
  type: "click" | "dblclick" = "click",
  detail = 1,
): RecordableEvent {
  const path: EventTarget[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    path.push(node);
  }
  return { type, isTrusted: true, detail, composedPath: () => path };
}

function ask(message: Record<string, unknown>) {
  let reply: unknown;
  const handled = handlePathRecorderMessage(message, (response) => {
    reply = response;
  });
  return { handled, reply: reply as { success: boolean; data?: unknown } };
}

beforeEach(() => {
  sendMessage.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  document.body.innerHTML = `
    <div id="apty-agent-content-root"><button>Agent</button></div>
    <table role="grid"><tbody>
      <tr role="row"><td role="gridcell"><span id="po">PO 4471 Acme</span></td></tr>
      <tr role="row"><td role="gridcell"><button id="del">Delete</button></td></tr>
    </tbody></table>
    <form><button id="go" type="submit">Go</button></form>
    <input id="qty" />`;
});

afterEach(() => {
  disarm();
  vi.unstubAllGlobals();
});

describe("recordEvent", () => {
  it("reports nothing until armed, and stops once the arming lapses", () => {
    const po = document.getElementById("po")!;
    expect(recordEvent(clickOn(po))).toBeNull();
    arm(SALT, 1_000);
    expect(recordEvent(clickOn(po), 2_000)?.kind).toBe("click");
    expect(recordEvent(clickOn(po), 1_000 + 31_000)).toBeNull();
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("sends the clicked control with no page text in its path or identity", () => {
    arm(SALT);
    const reported = recordEvent(clickOn(document.getElementById("po")!));
    expect(reported).toMatchObject({
      kind: "click",
      control: { role: "gridcell", looksDestructive: false },
    });
    const sent = sendMessage.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ request: PATH_RECORDED_EVENT, salt: SALT });
    const { domPath, targetId } = sent.event.control;
    expect(`${domPath} ${targetId}`).not.toMatch(/4471|Acme/);
  });

  it("leaves the second click of a double-click to the dblclick event", () => {
    arm(SALT);
    const po = document.getElementById("po")!;
    expect(recordEvent(clickOn(po, "click", 2))).toBeNull();
    expect(recordEvent(clickOn(po, "dblclick", 2))?.kind).toBe("dblclick");
  });

  it("ignores untrusted events and clicks in the agent's own UI", () => {
    arm(SALT);
    const po = clickOn(document.getElementById("po")!);
    expect(recordEvent({ ...po, isTrusted: false })).toBeNull();
    const agent = document.querySelector("#apty-agent-content-root button")!;
    expect(recordEvent(clickOn(agent))).toBeNull();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("reports typing without its value, at most once a second", () => {
    arm(SALT);
    const qty = document.getElementById("qty")!;
    expect(recordEvent({ type: "input", isTrusted: true }, 5_000)).toEqual({
      kind: "typed",
    });
    expect(recordEvent({ type: "input", isTrusted: true }, 5_500)).toBeNull();
    expect(
      recordEvent(
        { type: "keydown", key: "Enter", target: qty, isTrusted: true },
        6_100,
      ),
    ).toEqual({ kind: "typed" });
    expect(
      recordEvent(
        { type: "keydown", key: "a", target: qty, isTrusted: true },
        8_000,
      ),
    ).toBeNull();
    expect(JSON.stringify(sendMessage.mock.calls)).not.toContain("value");
  });

  it("does not record untrusted DOM events dispatched on the page", () => {
    handlePathRecorderMessage(
      { request: PATH_RECORD_ARM, salt: SALT },
      vi.fn(),
    );
    document.getElementById("po")!.click();
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe("handlePathRecorderMessage", () => {
  it("arms with a salt, disarms, and leaves other messages alone", () => {
    expect(ask({ request: PATH_RECORD_ARM }).reply.success).toBe(false);
    expect(ask({ request: PATH_RECORD_ARM, salt: SALT }).reply.success).toBe(
      true,
    );
    expect(recordEvent(clickOn(document.getElementById("po")!))).not.toBeNull();
    ask({ request: PATH_RECORD_DISARM });
    expect(recordEvent(clickOn(document.getElementById("po")!))).toBeNull();
    expect(ask({ request: "something-else" }).handled).toBe(false);
  });

  const replay = (element: Element, extra: Record<string, unknown> = {}) => {
    const control = recordedControlFor(element, { salt: SALT });
    return ask({
      request: CLICK_RECORDED_CONTROL,
      domPath: buildComposedDomPath(element),
      targetId: control.targetId,
      salt: SALT,
      ...extra,
    }).reply.data as { clicked: boolean; reason?: string };
  };

  it("clicks the recorded control, double-clicking when recorded so", () => {
    const cell = document.querySelector('[role="gridcell"]')!;
    const seen: string[] = [];
    for (const type of ["click", "dblclick"]) {
      cell.addEventListener(type, () => seen.push(type));
    }
    expect(replay(cell)).toEqual({ clicked: true });
    expect(replay(cell, { action: "dblclick" })).toEqual({ clicked: true });
    expect(seen).toEqual(["click", "click", "click", "dblclick"]);
  });

  it("refuses a control that changed, or that looks destructive or submit-like", () => {
    const cell = document.querySelector('[role="gridcell"]')!;
    const changed = replay(cell, { targetId: "other" });
    expect(changed).toMatchObject({ clicked: false });
    expect(changed.reason).toMatch(/different control/);

    const del = document.getElementById("del")!;
    const onDelete = vi.fn();
    del.addEventListener("click", onDelete);
    expect(replay(del).clicked).toBe(false);
    expect(replay(document.getElementById("go")!).clicked).toBe(false);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("refuses a path that no longer resolves to exactly one element", () => {
    const reply = ask({
      request: CLICK_RECORDED_CONTROL,
      domPath: "table > tbody > tr",
      targetId: "x",
      salt: SALT,
    }).reply.data as { clicked: boolean };
    expect(reply.clicked).toBe(false);
    expect(
      (
        ask({ request: CLICK_RECORDED_CONTROL, salt: SALT }).reply.data as {
          clicked: boolean;
        }
      ).clicked,
    ).toBe(false);
  });
});
