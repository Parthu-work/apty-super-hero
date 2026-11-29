import type { AskAiPrompt, CaseRunResult } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { askAiRun } from "./ask-ai";
import type { AskAiSlot } from "./runner";

const caseRun: CaseRunResult = {
  status: "clear",
  headline: "No issue found in Apty's data",
  version: "5.x",
  symptoms: ["S-LIST"],
  issues: [],
  candidates: [],
  notChecked: [],
  rows: [],
};

describe("askAiRun and KB-derived text (D-SEC1)", () => {
  it("gives Ask Dapty's reply only to a slot whose destination may receive KB text", async () => {
    const sent: Record<string, AskAiPrompt> = {};
    const slot = (id: "A" | "B", kbToModel: boolean): AskAiSlot => ({
      id,
      label: id,
      kbToModel,
      complete: async (prompt) => {
        sent[id] = prompt;
        if (id === "A")
          throw Object.assign(new Error("x"), { statusCode: 401 });
        return "No Apty claim here";
      },
    });
    const result = await askAiRun({
      last: {
        question: "Create a lead is missing",
        caseRun,
        askDapty: {
          kind: "gave_up",
          guidanceText: "Check the segment rules.",
          hasCard: false,
        },
      },
      slots: [slot("A", false), slot("B", true)],
      push: () => {},
    });
    expect(result.status).toBe("answered");
    expect(sent.A?.user).not.toContain("Check the segment rules.");
    expect(sent.A?.user).toContain("Ask Dapty gave no guidance.");
    expect(sent.B?.user).toContain("Check the segment rules.");
  });
});
