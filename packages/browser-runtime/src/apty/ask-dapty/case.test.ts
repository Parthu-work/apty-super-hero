import type { AskDaptyOutcome, ChecklistRow } from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";
import { asksDaptyFor, runCaseAskDapty } from "./case.js";

const GAVE_UP: AskDaptyOutcome = { kind: "gave_up", route: "stream" };

const run = (overrides: Partial<Parameters<typeof runCaseAskDapty>[0]>) => {
  const rows: ChecklistRow[] = [];
  const ask = vi.fn(async () => GAVE_UP);
  const result = runCaseAskDapty({
    question: "workflow not starting",
    version: "5.x",
    when: "parallel",
    checks: new Promise(() => {}),
    ask,
    push: (row) => rows.push(row),
    ...overrides,
  });
  return { rows, ask, result };
};

describe("runCaseAskDapty", () => {
  it("asks beside the checks in parallel mode, without waiting for them", async () => {
    const { rows, ask, result } = run({});
    expect(await result).toEqual({
      kind: "gave_up",
      label: "Ask Dapty asked: gave up",
      cardsGateOpen: true,
    });
    expect(ask).toHaveBeenCalledWith("5.x", "Apty 5.x: workflow not starting");
    expect(rows.map((r) => [r.label, r.pending ?? false])).toEqual([
      ["Ask Dapty: asking…", true],
      ["Ask Dapty asked: gave up", false],
    ]);
  });

  it("in nothing-found mode, asks only after the checks find nothing", async () => {
    const issue = run({
      when: "nothing-found",
      checks: Promise.resolve("issue"),
    });
    expect(await issue.result).toBeUndefined();
    expect(issue.ask).not.toHaveBeenCalled();
    expect(issue.rows).toEqual([]);

    const nothing = run({
      when: "nothing-found",
      checks: Promise.resolve("nothing"),
    });
    expect((await nothing.result)?.kind).toBe("gave_up");
  });

  it("does not ask while the Apty version is unknown", async () => {
    const { rows, ask, result } = run({ version: undefined });
    expect((await result)?.kind).toBe("not_set_up");
    expect(ask).not.toHaveBeenCalled();
    expect(rows).toHaveLength(1);
  });

  it("reads a thrown call as an error, so the case still settles", async () => {
    const { result } = run({
      ask: vi.fn(async () => Promise.reject(new Error("x"))),
    });
    expect((await result)?.kind).toBe("error");
  });
});

describe("asksDaptyFor", () => {
  it("is for the case symptoms: every symptom but the widget's from Phase 3", () => {
    expect(asksDaptyFor(["S-AUTO"])).toBe(true);
    expect(asksDaptyFor(["S-WIDGET"])).toBe(false);
    expect(asksDaptyFor([])).toBe(false);
    expect(asksDaptyFor(["S-TOOLTIP"])).toBe(true);
    expect(asksDaptyFor(["S-VALIDATION"])).toBe(true);
    expect(asksDaptyFor(["S-ANNOUNCE"])).toBe(true);
    expect(asksDaptyFor(["S-LOGS"])).toBe(true);
  });
});

describe("the question names the item kind (Phase 2 step 4)", () => {
  it("prefixes a tool item's or Phase 3 feature's question with its kind; a workflow question is unchanged", async () => {
    const tooltip = run({
      question: "Save help not showing",
      symptoms: ["S-TOOLTIP"],
    });
    await tooltip.result;
    expect(tooltip.ask).toHaveBeenCalledWith(
      "5.x",
      "Apty 5.x tooltip: Save help not showing",
    );
    const both = run({
      question: "button does nothing",
      symptoms: ["S-LAUNCHER", "S-VALIDATION"],
    });
    await both.result;
    expect(both.ask).toHaveBeenCalledWith(
      "5.x",
      "Apty 5.x launcher or validation: button does nothing",
    );
    const announcement = run({
      question: "it keeps showing",
      symptoms: ["S-ANNOUNCE"],
    });
    await announcement.result;
    expect(announcement.ask).toHaveBeenCalledWith(
      "5.x",
      "Apty 5.x announcement: it keeps showing",
    );
    const kc = run({ question: "article missing", symptoms: ["S-KC"] });
    await kc.result;
    expect(kc.ask).toHaveBeenCalledWith(
      "5.x",
      "Apty 5.x knowledge content: article missing",
    );
    const flow = run({ symptoms: ["S-AUTO"] });
    await flow.result;
    expect(flow.ask).toHaveBeenCalledWith(
      "5.x",
      "Apty 5.x: workflow not starting",
    );
  });
});

describe("one KB application for both versions (D-KB)", () => {
  it("names the case's version in the question and on the guidance", async () => {
    const ask = vi.fn(
      async (): Promise<AskDaptyOutcome> => ({
        kind: "kb_answer",
        route: "stream",
        reply: "Clear hide in widget on the flow.",
      }),
    );
    const summary = await runCaseAskDapty({
      question: "flow not in the widget",
      version: "4.x",
      when: "parallel",
      checks: new Promise(() => {}),
      ask,
      push: () => {},
    });
    expect(ask).toHaveBeenCalledWith("4.x", "Apty 4.x: flow not in the widget");
    expect(summary?.guidance?.title).toBe("Ask Dapty guidance · KB · Apty 4.x");
  });
});
