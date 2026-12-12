/**
 * D-SEC3: with an org policy's redaction floor, the mode the sanitizer runs
 * in is never weaker than the floor, whatever is stored; with the floor gone,
 * the SE's own choice applies again.
 */
import { type AgentInputItem, STORAGE_KEYS } from "@apty/agent-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let managedPolicy: Record<string, unknown> = {};

type ChangeListener = (
  changes: Record<string, { newValue?: unknown }>,
  area: string,
) => void;
let listeners: ChangeListener[] = [];

import { resetOrgPolicyForTests } from "./org-policy";
import { createOutboundSanitizer } from "./outbound-sanitizer";
import {
  currentRedactionMode,
  getRedactionMode,
  resetRedactionModeForTests,
} from "./redaction-mode";

/** A personal-data field Standard masks and Off sends as it is. */
const RESULT = JSON.stringify({ username: "jtestpatient", segment: "sales" });

function toolResult(): AgentInputItem[] {
  return [
    {
      type: "function_call_result",
      callId: "c1",
      name: "search_elements",
      status: "completed",
      output: { type: "text", text: RESULT },
    } as AgentInputItem,
  ];
}

async function sent(): Promise<string> {
  const sanitize = createOutboundSanitizer({ getMode: currentRedactionMode });
  return JSON.stringify(await sanitize(toolResult(), { tools: [] }));
}

describe("the redaction floor in the sanitizer (D-SEC3)", () => {
  beforeEach(() => {
    listeners = [];
    managedPolicy = {};
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: async () => ({
            [STORAGE_KEYS.SETTINGS]: { redactionMode: "off" },
          }),
        },
        managed: { get: async () => managedPolicy },
        onChanged: {
          addListener: (l: ChangeListener) => listeners.push(l),
          removeListener: (l: ChangeListener) => {
            listeners = listeners.filter((x) => x !== l);
          },
        },
      },
    });
    resetOrgPolicyForTests();
    resetRedactionModeForTests();
  });

  afterEach(() => {
    resetOrgPolicyForTests();
    vi.unstubAllGlobals();
  });

  it("runs as Standard with stored Off under a Standard floor, and as Off once the floor is gone", async () => {
    managedPolicy = { redactionFloor: "standard" };
    expect(await getRedactionMode()).toBe("standard");
    expect(await sent()).not.toContain("jtestpatient");

    managedPolicy = {};
    for (const l of listeners) l({}, "managed");
    await vi.waitFor(() => expect(currentRedactionMode()).toBe("off"));
    expect(await sent()).toContain("jtestpatient");
  });
});
