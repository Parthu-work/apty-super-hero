import type {
  ChecklistRow,
  LocalAnswer,
  SettledLocalAnswer,
  TurnDecision,
} from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";
import { forgetCaseIds, rememberCaseIds } from "../apty/case-run/known-ids.js";
import { createCaseStore, memoryCaseRecords } from "../storage/case-store.js";
import { createCaseRecorder } from "./case-recorder.js";

const NOW = new Date("2026-11-12T10:00:00.000Z");
const UNIQUE = "Zorblaxian";

const decision = (
  route: TurnDecision["route"],
  extra: Partial<TurnDecision> = {},
): TurnDecision => ({
  route,
  version: "4.x",
  versionSource: "files",
  ...extra,
});

const CHECK: SettledLocalAnswer = {
  toolName: "run_diagnosis",
  params: { kind: "workflow" },
  result: {
    packId: "content-not-visible",
    cardPageId: "4001",
    verifiedOn: "from code",
    subject: { kind: "workflow", matched: [] },
    gates: [
      {
        id: "segment",
        status: "fail",
        ruleId: "CNV-03",
        reason: "hiddenFromWidget",
        params: {
          environment: "Production",
          mode: "Extension",
          clientVersion: "4.12.0",
        },
        detail: "FIXTURE detail",
        evidence: [`file body ${UNIQUE}`],
        cardPageId: "4001",
      },
    ],
    verdict: {
      status: "cause_found",
      headline: "FIXTURE",
      causes: [
        {
          ruleId: "CNV-03",
          cardPageId: "4001",
          params: {},
          summary: "s",
          fix: "f",
          evidence: [`body ${UNIQUE}`],
        },
      ],
    },
    confidence: "likely",
    files: [],
    notChecked: [],
  },
  transcript: "x",
  decision: decision("check"),
};

const MODEL_TURN = { decision: decision("model") };

function recorderWith(
  store = createCaseStore({ records: memoryCaseRecords(), now: () => NOW }),
) {
  return createCaseRecorder({
    store,
    now: () => NOW,
    tabUrlOf: async () => "https://crm.customer-name.example/leads/42?id=7",
    random: () => 0,
  });
}

const ctx = { runContext: { conversationId: "conv-1", tabId: 3 } };

describe("the case recorder (KB-RAG K25, L1)", () => {
  it("starts on a symptom or a check, and not on a how-to or chat", async () => {
    const recorder = recorderWith();
    const howTo = recorder.wrap(async () => ({
      decision: decision("model", { howTo: true }),
    }));
    await howTo("how do I configure the widget", ctx);
    expect(await recorder.current("conv-1")).toBeUndefined();

    const symptom = recorder.wrap(async () => MODEL_TURN);
    await symptom("the tooltip does not show on the page", ctx);
    expect((await recorder.current("conv-1"))?.id).toBe("CASE-20261112-0000");

    const fresh = recorderWith();
    await fresh.wrap(async () => CHECK)("hi", {
      runContext: { conversationId: "conv-2" },
    });
    expect(await fresh.current("conv-2")).toBeDefined();
    await fresh.wrap(async () => MODEL_TURN)("hi", {
      runContext: { conversationId: "conv-3" },
    });
    expect(await fresh.current("conv-3")).toBeUndefined();
  });

  it("fills every field it can from a check and a model turn, with no file body", async () => {
    const store = createCaseStore({
      records: memoryCaseRecords(),
      now: () => NOW,
    });
    const recorder = recorderWith(store);
    await recorder.wrap(async () => CHECK)(
      "my workflow is not visible, email me at se@apty.example",
      ctx,
    );
    await recorder.wrap(async () => MODEL_TURN)("the tooltip opens twice", ctx);
    const record = await recorder.current("conv-1");
    expect(record).toMatchObject({
      tabHost: "crm.customer-name.example",
      aptyVersion: "4.x",
      versionSource: "files",
      mode: "Extension",
      clientVersion: "4.12.0",
      checks: [
        {
          packId: "content-not-visible",
          status: "cause_found",
          ruleIds: ["CNV-03"],
        },
      ],
      finding: {
        ruleId: "CNV-03",
        cause: "hiddenFromWidget",
        cardPageId: "4001",
        confidence: "likely",
        verification: "from code, not runtime-verified",
      },
      outcome: "open",
    });
    expect(record?.decisions).toHaveLength(2);
    expect(record?.symptom).not.toContain("se@apty.example");
    const stored = JSON.stringify(await store.list());
    expect(stored).not.toContain(UNIQUE);
    expect(stored).not.toContain("Studio");
    // AUDIT A13: an environment's name is a value read from the content files.
    expect(record?.environment).toBeUndefined();
    expect(stored).not.toContain("Production");
  });

  it("keeps no item name in the symptom: quoted at once, and unquoted once a check is given the name (AUDIT A13)", async () => {
    const store = createCaseStore({
      records: memoryCaseRecords(),
      now: () => NOW,
    });
    const recorder = recorderWith(store);
    const intake = recorder.wrap(async () => ({
      decision: decision("check"),
    }));
    await intake(`${UNIQUE} Tour is not working`, ctx);
    await recorder.wrap(async () => ({
      ...CHECK,
      params: { kind: "workflow", name: `${UNIQUE} tour` },
    }))("it is not visible either", ctx);
    expect((await recorder.current("conv-1"))?.symptom).toBe(
      "… is not working",
    );

    const quoted = recorderWith();
    await quoted.wrap(async () => CHECK)(
      `the '${UNIQUE}' workflow doesn't open, nor “${UNIQUE} 2”`,
      { runContext: { conversationId: "conv-q" } },
    );
    expect((await quoted.current("conv-q"))?.symptom).toBe(
      "the … workflow doesn't open, nor …",
    );
  });

  it("keeps no ID in the symptom: UUIDs, a value after an ID word, long numbers (AUDIT A13)", async () => {
    const recorder = recorderWith();
    await recorder.wrap(async () => CHECK)(
      "workflow not visible, tenant 0f000000-0000-7000-8000-000000000000 app 18515 env: 7 user id u-0001, tenant key yA87eWGa, record 1234567, step 3",
      ctx,
    );
    expect((await recorder.current("conv-1"))?.symptom).toBe(
      "workflow not visible, tenant … app … env: … user id …, tenant key …, record …, step 3",
    );
  });

  // Owner review of 42b4cd6c: a bare 4.x tenant key follows no ID word.
  it("keeps none of the case's own IDs in the symptom, with no ID word before them", async () => {
    const recorder = recorderWith();
    rememberCaseIds("yA87eWGa");
    try {
      await recorder.wrap(async () => CHECK)(
        "workflow not visible on yA87eWGa",
        ctx,
      );
      expect((await recorder.current("conv-1"))?.symptom).toBe(
        "workflow not visible on [id]",
      );
    } finally {
      forgetCaseIds();
    }
  });

  it("does not record a local answer twice when the chat reports its result too, and takes a model's own check", async () => {
    const recorder = recorderWith();
    await recorder.wrap(async () => CHECK)("my workflow is not visible", ctx);
    await recorder.recordToolResult("conv-1", "run_diagnosis", CHECK.result);
    expect((await recorder.current("conv-1"))?.checks).toHaveLength(1);
    await recorder.recordToolResult(
      "conv-1",
      "run_diagnosis",
      structuredClone(CHECK.result),
    );
    expect((await recorder.current("conv-1"))?.checks).toHaveLength(2);
  });

  it("continues the case after the panel reloads, and closes it with the outcome", async () => {
    const records = memoryCaseRecords();
    const first = recorderWith(createCaseStore({ records, now: () => NOW }));
    await first.wrap(async () => CHECK)("my workflow is not visible", ctx);
    const id = (await first.current("conv-1"))?.id;

    const reloaded = recorderWith(createCaseStore({ records, now: () => NOW }));
    await reloaded.wrap(async () => MODEL_TURN)("the tooltip opens twice", ctx);
    const record = await reloaded.current("conv-1");
    expect(record?.id).toBe(id);
    expect(record?.checks).toHaveLength(1);

    const closed = await reloaded.close("conv-1", "resolved", {
      findingRight: "no",
      rightCardId: "4003",
    });
    expect(closed).toMatchObject({
      outcome: "resolved",
      findingRight: "no",
      rightCardId: "4003",
    });
  });
});

describe("closing a case (D-2, WP14)", () => {
  it("forgets the conversation's case, which stops its reads and Ask Dapty", async () => {
    const forget = vi.fn();
    const recorder = createCaseRecorder({
      store: createCaseStore({ records: memoryCaseRecords(), now: () => NOW }),
      now: () => NOW,
      tabUrlOf: async () => "https://crm.customer-name.example/leads/42?id=7",
      random: () => 0,
      forget,
    });
    await recorder.wrap(async () => CHECK)("hi", ctx);
    expect(forget).not.toHaveBeenCalled();
    await recorder.close("conv-1", "resolved");
    expect(forget).toHaveBeenCalledWith("conv-1");
  });
});

describe("the right-or-wrong mark on a finding (KB-RAG K27, E5)", () => {
  it("marks the open case's finding without closing it, and a closed case not at all", async () => {
    const recorder = recorderWith();
    expect(await recorder.markFinding("conv-1", "yes")).toBeUndefined();
    await recorder.wrap(async () => CHECK)("my workflow is not visible", ctx);
    expect(await recorder.markFinding("conv-1", "no")).toMatchObject({
      outcome: "open",
      findingRight: "no",
    });
    expect((await recorder.current("conv-1"))?.findingRight).toBe("no");
    await recorder.close("conv-1", "resolved");
    expect(await recorder.markFinding("conv-1", "yes")).toBeUndefined();
    expect((await recorder.current("conv-1"))?.findingRight).toBe("no");
  });
});

describe("WP13: the mark on each issue", () => {
  it("saves a mark per issue's rule on the open case, with the symptoms its check ran for, and none on a closed case", async () => {
    const recorder = recorderWith();
    expect(
      await recorder.markIssue("conv-1", "CNV-03", "wrong"),
    ).toBeUndefined();
    const withSymptoms: SettledLocalAnswer = {
      ...CHECK,
      result: {
        ...(CHECK.result as object),
        caseRun: { symptoms: ["S-LIST"] },
      } as SettledLocalAnswer["result"],
    };
    await recorder.wrap(async () => withSymptoms)(
      "my workflow is not visible",
      ctx,
    );
    expect((await recorder.current("conv-1"))?.checks[0]?.symptoms).toEqual([
      "S-LIST",
    ]);
    const marked = await recorder.markIssue("conv-1", "CNV-03", "wrong");
    expect(marked).toMatchObject({
      outcome: "open",
      issueMarks: [{ ruleId: "CNV-03", seMark: "wrong" }],
      finding: { ruleId: "CNV-03", seMark: "wrong" },
    });
    expect(JSON.stringify(marked)).not.toContain(UNIQUE);
    await recorder.close("conv-1", "resolved");
    expect(
      await recorder.markIssue("conv-1", "CNV-03", "correct"),
    ).toBeUndefined();
  });
});

describe("DOM Config in a case (KB-RAG K26 C4)", () => {
  const RUN = {
    runId: "dc-1",
    at: NOW.toISOString(),
    pages: 4,
    rules: 7,
    warnings: 2,
  };

  it("records nothing without an open case", async () => {
    const recorder = recorderWith();
    await recorder.recordDomConfig("conv-1", RUN);
    expect(await recorder.current("conv-1")).toBeUndefined();
  });

  it("adds the run's counts to the open case, then the export's hash and file for the same run", async () => {
    const recorder = recorderWith();
    await recorder.wrap(async () => ({
      decision: decision("model", {
        kind: "not_covered",
        reason: "low_coverage",
        coverage: 0.1,
        min: 0.5,
        version: "5.x",
      }),
    }))("FIXTURE the tooltip never shows", ctx);
    await recorder.recordDomConfig("conv-1", RUN);
    expect((await recorder.current("conv-1"))?.domConfig).toEqual(RUN);
    await recorder.recordDomConfig("conv-1", {
      ...RUN,
      exportSha256: "a".repeat(64),
      settingsFile: '{"maxZIndex":null}',
    });
    expect((await recorder.current("conv-1"))?.domConfig).toEqual({
      ...RUN,
      exportSha256: "a".repeat(64),
      settingsFile: '{"maxZIndex":null}',
    });
    // A new run replaces the old one, file and hash included.
    await recorder.recordDomConfig("conv-1", { ...RUN, runId: "dc-2" });
    expect((await recorder.current("conv-1"))?.domConfig).toEqual({
      ...RUN,
      runId: "dc-2",
    });
  });
});

describe("a case belongs to one site (KB-RAG K27, F4)", () => {
  it("gives two hosts in one conversation two cases, each with its own version and checks", async () => {
    let url = "https://one.example.com/app";
    let tick = 0;
    const store = createCaseStore({
      records: memoryCaseRecords(),
      now: () => NOW,
    });
    const recorder = createCaseRecorder({
      store,
      now: () => new Date(NOW.getTime() + 1000 * tick++),
      tabUrlOf: async () => url,
      random: () => tick / 100,
    });
    await recorder.wrap(async () => CHECK)("my workflow is not visible", ctx);
    url = "https://two.example.com/app";
    await recorder.wrap(async () => ({
      decision: { ...decision("model"), version: "5.x" as const },
    }))("the tooltip is not showing", ctx);
    await recorder.wrap(async () => ({
      decision: { ...decision("model"), version: "5.x" as const },
    }))("thanks", ctx);

    const one = await recorder.current("conv-1", "one.example.com");
    const two = await recorder.current("conv-1", "two.example.com");
    expect(one?.id).not.toBe(two?.id);
    expect(one).toMatchObject({
      tabHost: "one.example.com",
      aptyVersion: "4.x",
      checks: [{ packId: "content-not-visible" }],
    });
    expect(two).toMatchObject({
      tabHost: "two.example.com",
      aptyVersion: "5.x",
      checks: [],
    });
    expect(one?.decisions).toHaveLength(1);

    url = "https://one.example.com/app";
    await recorder.wrap(async () => CHECK)("my workflow is not visible", ctx);
    expect(
      (await recorder.current("conv-1", "one.example.com"))?.checks,
    ).toHaveLength(2);
    expect(
      (await recorder.current("conv-1", "two.example.com"))?.checks,
    ).toHaveLength(0);
  });

  it("New case starts an empty case on the current site and leaves the others", async () => {
    let n = 0;
    const recorder = createCaseRecorder({
      store: createCaseStore({ records: memoryCaseRecords(), now: () => NOW }),
      now: () => NOW,
      tabUrlOf: async () => "https://crm.customer-name.example/leads/42",
      random: () => (n++ % 32) / 32,
    });
    await recorder.wrap(async () => CHECK)("my workflow is not visible", ctx);
    const first = await recorder.current("conv-1");
    const fresh = await recorder.startNew(
      "conv-1",
      "crm.customer-name.example",
    );
    expect(fresh.id).not.toBe(first?.id);
    expect(fresh).toMatchObject({ checks: [], outcome: "open" });
    expect(fresh).not.toHaveProperty("kbShown");
    expect((await recorder.store.get(first?.id ?? ""))?.checks).toHaveLength(1);
  });

  it("records a streamed check from its final result alone, before the agent receives it (WP7)", async () => {
    const store = createCaseStore({
      records: memoryCaseRecords(),
      now: () => NOW,
    });
    const recorder = recorderWith(store);
    const row: ChecklistRow = {
      id: "load:workflow.json",
      group: "Load",
      label: `row ${UNIQUE}`,
      status: "pass",
      source: "agent",
      version: "4.x",
    };
    async function* progress() {
      yield row;
    }
    const streamed: LocalAnswer = {
      toolName: CHECK.toolName,
      params: CHECK.params,
      decision: decision("check"),
      progress: progress(),
      final: Promise.resolve({
        result: CHECK.result,
        transcript: CHECK.transcript,
      }),
    };

    const answer = await recorder.wrap(async () => streamed)(
      "my workflow is not visible",
      ctx,
    );
    expect(await recorder.current("conv-1")).toBeUndefined();
    if (!answer || !("final" in answer) || !answer.final) {
      throw new Error("expected a streamed answer");
    }
    await answer.final;
    const record = await recorder.current("conv-1");
    expect(record?.checks).toMatchObject([
      { packId: "content-not-visible", ruleIds: ["CNV-03"] },
    ]);
    expect(JSON.stringify(record)).not.toContain(`row ${UNIQUE}`);
  });
});
