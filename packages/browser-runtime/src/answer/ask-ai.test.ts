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

describe("askAiRun and Ask Dapty's text (owner C11-1)", () => {
  it("gives Ask Dapty's reply to no slot", async () => {
    const sent: Record<string, AskAiPrompt> = {};
    const slot = (id: "A" | "B"): AskAiSlot => ({
      id,
      label: id,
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
        askDapty: { kind: "gave_up" },
      },
      slots: [slot("A"), slot("B")],
      push: () => {},
    });
    expect(result.status).toBe("answered");
    expect(sent.A?.user).toContain("Ask Dapty gave no guidance.");
    expect(sent.B?.user).toContain("Ask Dapty gave no guidance.");
    expect(sent.B?.user).not.toContain("UNTRUSTED Ask Dapty guidance");
  });
});
