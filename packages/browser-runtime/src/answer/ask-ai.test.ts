import type { AskAiPrompt, CaseRunResult } from "@apty/agent-core";
import { afterEach, describe, expect, it } from "vitest";
import { forgetCaseIds, rememberCaseIds } from "../apty/case-run/known-ids.js";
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

// Owner review of 42b4cd6c: a 4.x tenant key has no shape a rule catches.
describe("askAiRun and the case's IDs", () => {
  afterEach(() => forgetCaseIds());

  it("sends no slot the tenant, application or user ID the case used", async () => {
    rememberCaseIds("yA87eWGa", "301", "user-0001");
    let sent: AskAiPrompt | undefined;
    await askAiRun({
      last: {
        question: "Create a lead is missing for user-0001",
        caseRun: {
          ...caseRun,
          version: "4.x",
          rows: [
            {
              id: "context",
              group: "Context",
              label: "Apty 4.x, tenant yA87eWGa",
              status: "pass",
              source: "page",
              version: "4.x",
            },
            {
              id: "load",
              group: "Load",
              label: "tenant-yA87eWGa/app-301/flow.json",
              status: "pass",
              source: "agent",
              version: "4.x",
            },
          ],
        },
        askDapty: { kind: "gave_up" },
      },
      slots: [
        {
          id: "A",
          label: "A",
          complete: async (prompt) => {
            sent = prompt;
            return "No Apty claim here";
          },
        },
      ],
      push: () => {},
    });

    const text = JSON.stringify(sent);
    expect(text).toContain("app-[id]/flow.json");
    for (const id of ["yA87eWGa", "301", "user-0001"]) {
      expect(text).not.toContain(id);
    }
  });
});
