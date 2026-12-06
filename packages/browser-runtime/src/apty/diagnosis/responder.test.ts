import {
  type AskDaptyOutcome,
  type ChecklistRow,
  type Intake,
  isLocalAnswer,
  KB_NO_CARD_INSTRUCTION,
} from "@apty/agent-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const EXT_ID = "abcdefghijklmnopabcdefghijklmnop";
const ATTACKER_ID = "p".repeat(32);

const mockSendMessage = vi.hoisted(() => vi.fn());
const mockTabsGet = vi.hoisted(() => vi.fn());
const settings = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
}));

(globalThis as { chrome?: unknown }).chrome = {
  runtime: {
    id: "bpiondflhhdplemamgggcdajclmoeple",
    sendMessage: mockSendMessage,
    lastError: undefined as { message: string } | undefined,
  },
  storage: {
    local: {
      get: vi.fn(async (key: string) => ({ [key]: settings.value })),
    },
    onChanged: { addListener: vi.fn() },
    // These checks read the Apty Client's record, which the policy allows (SE flow WP3);
    // Ask Dapty is off so no test calls the built-in KB (D-KB-DEFAULT).
    managed: {
      get: vi.fn(async () => ({
        aptyClientRecord: "optional",
        askDapty: { enabled: false },
      })),
    },
  },
  tabs: { get: mockTabsGet },
};

import {
  forgetKbVersions,
  kbVersionForHost,
  rememberKbVersion,
} from "../../kb/kb-version";
import { resetRedactionModeForTests } from "../../runtime/redaction-mode";
import { runDiagnosisTool } from "../../tools/diagnosis";
import type { ElementProbe } from "../element-probe";
import {
  caseReplay,
  forgetCase,
  setReplaySourceFactoryForTests,
} from "../replay/case-replay";
import { createReplaySource } from "../replay/content-source";
import { createAptyFiles } from "./apty-files";
import {
  capture,
  evidenceFrom,
  resourcesFor,
  served,
} from "./diagnosis-test-utils";
import tourSteps from "./fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import {
  CASE_INTAKE,
  createDiagnosisResponder,
  RUN_DIAGNOSIS,
  tabUrlOf,
  transcriptOf,
} from "./responder";
import type { DiagnosisResult } from "./types";

function serveCapture() {
  const files = served(capture());
  const resources = resourcesFor(files);
  mockSendMessage.mockImplementation(
    (
      _id: string,
      message: { type: string; requestId?: string },
      callback: (r: unknown) => void,
    ) => {
      if (message.type === "apty-debug-agent:list-observed-resources") {
        callback({ resources });
      } else if (message.type === "apty-debug-agent:get-resource-body") {
        const index = resources.findIndex(
          (r) => r.requestId === message.requestId,
        );
        callback({ found: true, body: files[index]?.body });
      } else {
        callback(undefined);
      }
    },
  );
}

beforeEach(() => {
  mockSendMessage.mockReset();
  settings.value = {
    redactionMode: "strict",
    networkBodyCaptureDenyList: [],
    clientExtensionId: EXT_ID,
  };
  resetRedactionModeForTests();
  serveCapture();
});

describe("createDiagnosisResponder", () => {
  it("answers a visibility question from the Client's files", async () => {
    const respond = createDiagnosisResponder();

    const answer = await respond(
      "My workflow 'Take a tour' is not visible in the widget",
      {},
    );

    expect(answer?.toolName).toBe(RUN_DIAGNOSIS);
    expect(answer?.params).toEqual({ kind: "workflow", name: "Take a tour" });
    const result = answer?.result as DiagnosisResult;
    expect(result.verdict.causes[0]?.ruleId).toBe("CNV-03");
    expect(answer?.transcript).toContain("CNV-03");
    expect(mockSendMessage.mock.calls.every((c) => c[0] === EXT_ID)).toBe(true);
  });

  it("leaves anything it does not recognise to the model, without contacting the Client", async () => {
    const respond = createDiagnosisResponder();

    expect(
      isLocalAnswer(await respond("How do I publish a workflow?", {})),
    ).toBe(false);
    expect(isLocalAnswer(await respond("get segments.json", {}))).toBe(false);
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("answers a widget question for the page open in the conversation's tab, without putting its URL in the answer", async () => {
    const pageUrlOf = vi.fn(async () => "https://intranet.other.example/home");
    const respond = createDiagnosisResponder({ pageUrlOf });

    const answer = await respond("the Apty widget is not appearing", {
      runContext: { conversationId: "s-1", tabId: 4 },
    });

    expect(pageUrlOf).toHaveBeenCalledWith({ conversationId: "s-1", tabId: 4 });
    expect(answer?.params).toEqual({ kind: "widget" });
    const result = answer?.result as DiagnosisResult;
    expect(result.packId).toBe("widget-not-visible");
    expect(result.verdict.causes[0]?.ruleId).toBe("WNV-02");
    expect(answer?.transcript).toMatch(/^Widget visibility check from/);
    expect(JSON.stringify(answer)).not.toContain("intranet.other.example");
  });

  it("answers a logs question from the Client and the page console of the conversation's tab", async () => {
    const pageConsoleOf = vi.fn(async () => ({
      ok: true as const,
      lines: [{ level: "debug", message: "No active application found" }],
      framesRead: 1,
      framesDisabled: 0,
    }));
    const respond = createDiagnosisResponder({ pageConsoleOf });

    const answer = await respond("any errors in the console?", {
      runContext: { conversationId: "s-3", tabId: 6 },
    });

    expect(pageConsoleOf).toHaveBeenCalledWith({
      conversationId: "s-3",
      tabId: 6,
    });
    expect(answer?.params).toEqual({ kind: "logs" });
    const result = answer?.result as DiagnosisResult;
    expect(result.packId).toBe("logs-and-errors");
    expect(result.verdict.causes[0]?.ruleId).toBe("LOG-01");
    expect(answer?.transcript).toMatch(/^Logs and errors check from/);
  });

  it("applies the URL policy to an answer given without the model, as to any tool result (1)", async () => {
    const respond = createDiagnosisResponder();

    const answer = await respond(
      'the workflow "https://crm.example.com/patient?mrn=12345" is not visible',
      { runContext: {} },
    );

    expect(answer?.transcript).toContain("Visibility check of workflow");
    expect(answer?.transcript).not.toContain("mrn=12345");
    expect(JSON.stringify(answer?.result)).not.toContain("mrn=12345");
  });

  it("asks a source for the 4.x files only once its calls show a 4.x tenant", async () => {
    const fiveX = vi.fn(async () => evidenceFrom(capture()));
    await createDiagnosisResponder({ filesOf: fiveX })(
      "the Apty widget is not appearing",
      {},
    );
    await createDiagnosisResponder({ filesOf: fiveX })(
      "My workflow 'Take a tour' is not visible in the widget",
      {},
    );
    for (const [, , names] of fiveX.mock.calls as unknown as [
      unknown,
      unknown,
      string[],
    ][]) {
      expect(names).not.toContain("feature-flag.json");
      expect(names).not.toContain("flow.json");
    }
    const fourX = vi.fn(async () => evidenceFrom(capture("content-4x")));
    await createDiagnosisResponder({ filesOf: fourX })(
      "the Apty widget is not appearing",
      {},
    );
    expect(fourX.mock.calls.map((call) => call[2])).toContainEqual(
      expect.arrayContaining(["feature-flag.json"]),
    );
  });

  it("says when a 4.x check read its files from the page's network capture (K15)", async () => {
    const filesOf = vi.fn(async () => ({
      ...evidenceFrom(capture("content-4x")),
      fromCapture: true,
    }));
    const respond = createDiagnosisResponder({ filesOf });
    const answer = await respond("the Apty widget is not appearing", {
      runContext: { conversationId: "s-9", tabId: 9 },
    });
    const result = answer?.result as DiagnosisResult;
    expect(result.aptyVersion).toBe("4.x");
    expect(result.filesFromCapture).toBe(true);
    expect(answer?.transcript.split("\n")[0]).toMatch(
      /from the Apty files in the page's network capture/,
    );
  });

  it("reads every check's files for the conversation's tab, and says when they came from Apty's content CDN", async () => {
    const filesOf = vi.fn(
      async (
        _runContext: unknown,
        _id: string | undefined,
        _names: readonly string[],
      ) => ({
        ...evidenceFrom(capture()),
        fromCdn: true,
      }),
    );
    const respond = createDiagnosisResponder({ filesOf });
    const runContext = { conversationId: "s-9", tabId: 9 };

    const widget = await respond("the Apty widget is not appearing", {
      runContext,
    });
    const content = await respond(
      "My workflow 'Take a tour' is not visible in the widget",
      { runContext },
    );

    expect(filesOf).toHaveBeenCalledWith(
      runContext,
      EXT_ID,
      expect.arrayContaining(["app-urls.json", "segment.json"]),
    );
    for (const answer of [widget, content]) {
      expect((answer?.result as DiagnosisResult).filesFromCdn).toBe(true);
      expect(answer?.transcript.split("\n")[0]).toMatch(
        /from the content files on Apty's content CDN/,
      );
    }
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("reads the CDN and gives a verdict when the connected Client has nothing for the tab, and keeps 5.x for the site (KB-RAG K29, B4)", async () => {
    const files = served(capture());
    const bodies = new Map(
      resourcesFor(files).map((r, i) => [r.requestId, files[i]?.body ?? ""]),
    );
    const cdn = vi.fn(() => ({
      listResources: async () => ({
        ok: true as const,
        resources: resourcesFor(files),
      }),
      getResourceBody: async (requestId: string) => ({
        found: true,
        body: bodies.get(requestId),
        base64Encoded: false,
      }),
      probe: async () => ({ ok: true as const }),
      storedChat: async () => "not-requested" as const,
    }));
    const connectedButEmpty = createAptyFiles({
      clientFiles: async () => ({
        connection: { ok: true },
        observedNames: [],
        files: {},
      }),
      cdn,
    });
    const respond = createDiagnosisResponder({
      filesOf: connectedButEmpty.files,
      pageUrlOf: async () => "https://acc.tenant.example/app",
    });

    const answer = await respond("the Apty widget is not appearing", {
      runContext: { conversationId: "s-4", tabId: 4 },
    });
    const result = answer?.result as DiagnosisResult;

    expect(cdn).toHaveBeenCalled();
    expect(result.filesFromCdn).toBe(true);
    expect(result.files.some((f) => f.status === "ok")).toBe(true);
    expect(kbVersionForHost("acc.tenant.example")).toBe("5.x");
  });

  it("says a check of a HAR file read the HAR's files, not the Client's (N14)", async () => {
    const result = (
      await createDiagnosisResponder()(
        "my workflow is not visible in the widget",
        { runContext: {} },
      )
    )?.result as DiagnosisResult;

    expect(transcriptOf(result).split("\n")[0]).toMatch(
      /from the Apty Client's files/,
    );
    const fromHar = transcriptOf(result, "har").split("\n")[0];
    expect(fromHar).toMatch(/from the HAR file's Apty files/);
    expect(fromHar).not.toMatch(/Apty Client/);
  });

  it("passes the language the message named to the check", async () => {
    const answer = await createDiagnosisResponder()(
      "the Create a lead workflow is not showing for French users",
      {},
    );

    expect(answer?.params).toEqual({
      kind: "workflow",
      name: "Create a lead",
      language: "fr",
    });
    expect((answer?.result as DiagnosisResult).verdict.causes[0]?.ruleId).toBe(
      "CNV-13",
    );
    expect(answer?.transcript).toContain(
      'Visibility check of workflow "Create a lead" for French users',
    );
  });

  it("runs an item's stored selector in the conversation's tab, and keeps the selector out of the answer", async () => {
    const probe = vi.fn(async () => ({
      ok: true as const,
      frames: [
        {
          depth: 0,
          sameOriginAsTop: true,
          answered: true,
          test: {
            invalid: false,
            matchCount: 2,
            renderedCount: 2,
            brokenHostIndex: null,
            shadowMatches: 0,
            chosen: { rendered: true, inViewport: true },
          },
        },
      ],
    }));
    const elementProbeOf = vi.fn(() => probe);
    const respond = createDiagnosisResponder({ elementProbeOf });

    const answer = await respond(
      "the 'Lead source help' tooltip is on the wrong element",
      { runContext: { conversationId: "s-4", tabId: 7 } },
    );

    expect(elementProbeOf).toHaveBeenCalledWith({
      conversationId: "s-4",
      tabId: 7,
    });
    expect(probe).toHaveBeenCalledWith(
      expect.objectContaining({ selector: 'select[name="lead_source"]' }),
    );
    expect(answer?.params).toEqual({
      kind: "tooltip",
      problem: "element-not-found",
      name: "Lead source help",
    });
    const result = answer?.result as DiagnosisResult;
    expect(result.verdict.causes[0]?.ruleId).toBe("SEL-08");
    expect(answer?.transcript).toMatch(
      /^Selector check of tooltip "Lead source help" from the Apty Client's files/,
    );
    expect(JSON.stringify(answer)).not.toContain("lead_source");
  });

  it("answers a page where nothing can be selected from DOM Health's audit of the tab", async () => {
    const domHealthOf = vi.fn(async () => undefined);
    const respond = createDiagnosisResponder({ domHealthOf });

    const answer = await respond(
      "Apty cannot select any elements on this page",
      { runContext: { conversationId: "s-5", tabId: 8 } },
    );

    expect(domHealthOf).toHaveBeenCalledWith({
      conversationId: "s-5",
      tabId: 8,
    });
    expect(answer?.params).toEqual({ kind: "page" });
    expect((answer?.result as DiagnosisResult).packId).toBe("page-readiness");
    expect(answer?.transcript).toMatch(
      /^Page selection check from DOM Health's audit of the page/,
    );
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("answers with a named no-data result when no Client is saved", async () => {
    const respond = createDiagnosisResponder({
      clientExtensionId: async () => undefined,
    });

    const answer = await respond("my workflow is not visible", {});

    expect((answer?.result as DiagnosisResult).verdict.status).toBe("no_data");
    expect(answer?.transcript).toContain(
      "No Apty Client extension ID is saved.",
    );
  });
});

describe("tabUrlOf", () => {
  it("reads the URL of the conversation's own tab, and nothing without one", async () => {
    mockTabsGet.mockResolvedValue({ url: "https://crm.example.com/leads" });

    expect(await tabUrlOf({ tabId: 9 })).toBe("https://crm.example.com/leads");
    expect(mockTabsGet).toHaveBeenCalledWith(9);
    expect(await tabUrlOf({ conversationId: "pending" })).toBeUndefined();
    mockTabsGet.mockRejectedValue(new Error("No tab with id: 9"));
    expect(await tabUrlOf({ tabId: 9 })).toBeUndefined();
  });
});

describe("transcriptOf", () => {
  it("keeps the verdict, rules, open items and what was not checked for later turns", async () => {
    const respond = createDiagnosisResponder();
    const answer = await respond(
      "the Create a lead workflow is not visible",
      {},
    );

    const transcript = answer?.transcript ?? "";

    expect(transcript).toContain(
      'Visibility check of workflow "Create a lead"',
    );
    expect(transcript).toContain("KB card 1496842241");
    expect(transcript).toContain("Result: candidates.");
    expect(transcript).toContain("- Open: The user must match the rule");
    expect(transcript).toContain("Not checked from the files:");
  });

  it("quotes the item's name so it cannot read as the check's own words", async () => {
    const answer = await createDiagnosisResponder()(
      'the workflow called Take "a" tour is not visible',
      {},
    );

    expect(answer?.transcript.split("\n")[0]).toMatch(
      /^Visibility check of workflow "Take \\"a\\" tour" from/,
    );
  });

  it("lists the scan's blockers when no item was named", async () => {
    const respond = createDiagnosisResponder();
    const answer = await respond(
      "my workflow is not visible in the widget",
      {},
    );

    expect(transcriptOf(answer?.result as DiagnosisResult)).toContain(
      "- Take a tour: hidden",
    );
  });
});

describe("run_diagnosis", () => {
  it("checks from the saved Client only, ignoring an ID smuggled into the call", async () => {
    const result = (await runDiagnosisTool.invoke(
      {} as never,
      JSON.stringify({
        kind: "workflow",
        name: "Export a report",
        extensionId: ATTACKER_ID,
      }),
    )) as DiagnosisResult;

    expect(result.verdict.causes[0]?.ruleId).toBe("CNV-07");
    const contacted = new Set(mockSendMessage.mock.calls.map((c) => c[0]));
    expect([...contacted]).toEqual([EXT_ID]);
  });

  it("runs the selector check when the model asks for an element that is not found, and needs a web page in the tab", async () => {
    mockTabsGet.mockResolvedValue({ url: "chrome://newtab/" });

    const result = (await runDiagnosisTool.invoke(
      { context: { conversationId: "s-6", tabId: 3 } } as never,
      JSON.stringify({
        kind: "tooltip",
        name: "Lead source help",
        problem: "element-not-found",
      }),
    )) as DiagnosisResult;

    expect(result.packId).toBe("element-not-found");
    expect(result.gates.find((g) => g.id === "lookup")?.reason).toBe(
      "noPageToProbe",
    );
  });

  it("runs the widget check for the tool's own tab when the model asks for kind widget", async () => {
    mockTabsGet.mockResolvedValue({ url: "https://intranet.other.example/" });

    const result = (await runDiagnosisTool.invoke(
      { context: { conversationId: "s-2", tabId: 5 } } as never,
      JSON.stringify({ kind: "widget" }),
    )) as DiagnosisResult;

    expect(mockTabsGet).toHaveBeenCalledWith(5);
    expect(result.packId).toBe("widget-not-visible");
    expect(result.verdict.causes[0]?.ruleId).toBe("WNV-02");
  });
});

describe("the KB matches answer (KB-RAG K6)", () => {
  const matches = {
    status: "ok" as const,
    results: [
      {
        cite: "kb://202#L1",
        title: "FIXTURE tooltip opens twice",
        layer: 1 as const,
        heading: "Layer 1: FIXTURE",
        verifiedOn: "Verified on: FIXTURE.",
        notVerified: false,
        score: 3.2,
        text: "- In Studio, clear the FIXTURE Double Trigger setting.",
      },
    ],
  };

  const answer = {
    kind: "answer" as const,
    result: {
      ...matches,
      source: "kb" as const,
      cards: [{ pageId: "202", layer: 1 as const }],
    },
    packs: [{ version: "5.x", sha256: "0123456789ab" }],
  };
  const noMatch = {
    kind: "not_covered" as const,
    reason: "low_coverage" as const,
    coverage: 0.42,
    min: 0.5,
    topPageId: "202",
    version: "unknown" as const,
    packs: [{ version: "5.x", sha256: "0123456789ab" }],
  };

  it("answers a symptom no check pack claims from the KB pack, as a search_kb call", async () => {
    const kbMatchesOf = vi.fn(async () => answer);
    const respond = createDiagnosisResponder({ kbMatchesOf });
    const answered = await respond("the tooltip opens twice on the page", {});
    expect(kbMatchesOf).toHaveBeenCalledWith(
      "the tooltip opens twice on the page",
      { modelAvailable: false, version: "unknown" },
    );
    expect(answered).toMatchObject({
      toolName: "search_kb",
      params: { query: "the tooltip opens twice on the page", topK: 3 },
      result: answer.result,
      decision: {
        route: "kb",
        version: "unknown",
        versionSource: "unknown",
        packs: [{ version: "5.x", sha256: "0123456789ab" }],
        kb: { kind: "answer", status: "ok", pageIds: ["202"] },
      },
    });
    expect(
      JSON.parse((answered as { transcript?: string })?.transcript ?? "{}"),
    ).toEqual(answer.result);
  });

  it("offers the check a top card belongs to beside the cards, never in what the model reads (K27, E5)", async () => {
    const checkCard = {
      kind: "answer" as const,
      result: {
        ...answer.result,
        results: [{ ...matches.results[0], cite: "kb://1496842241#L1" }],
        cards: [{ pageId: "1496842241", layer: 1 as const }],
      },
      packs: answer.packs,
    };
    const respond = createDiagnosisResponder({
      kbMatchesOf: async () => checkCard,
    });
    const answered = await respond("the tour vanished from the list", {});
    expect((answered as { result?: unknown })?.result).toMatchObject({
      runCheck: { packId: "content-not-visible", kind: "workflow" },
    });
    expect((answered as { transcript?: string })?.transcript).not.toContain(
      "runCheck",
    );
    const other = await createDiagnosisResponder({
      kbMatchesOf: async () => answer,
    })("the tooltip opens twice on the page", {});
    expect((other as { result?: object })?.result).not.toHaveProperty(
      "runCheck",
    );
  });

  it("runs the check the SE asked for from a card, on words the router would leave to the KB (K27, E5)", async () => {
    serveCapture();
    const kbMatchesOf = vi.fn(async () => answer);
    const respond = createDiagnosisResponder({ kbMatchesOf });
    const answered = await respond(
      "the 'Take a tour' workflow vanished after Friday",
      { runCheck: { packId: "content-not-visible", kind: "workflow" } },
    );
    expect(answered).toMatchObject({
      toolName: RUN_DIAGNOSIS,
      params: { kind: "workflow", name: "Take a tour" },
      decision: { route: "check", checkPackId: "content-not-visible" },
    });
    // Owner decision (WP11): a workflow case with Ask Dapty not set up looks
    // up the card for the question, beside the check, never instead of it.
    expect(kbMatchesOf).toHaveBeenCalledTimes(1);
    const unknown = await respond("the tour vanished", {
      runCheck: { packId: "dapty-conversation" },
    });
    expect(unknown).toMatchObject({ toolName: "search_kb" });
  });

  it("never answers in place of a check pack", async () => {
    serveCapture();
    const kbMatchesOf = vi.fn(async () => answer);
    const respond = createDiagnosisResponder({ kbMatchesOf });
    const answered = await respond(
      "My workflow 'Take a tour' is not visible in the widget",
      {},
    );
    expect(answered).toMatchObject({
      toolName: RUN_DIAGNOSIS,
      decision: { route: "check", checkPackId: "content-not-visible" },
    });
    // Owner decision (WP11): the workflow case shows the card beside the
    // check's result; it is never the answer and never in the transcript.
    const settled = answered as {
      result: DiagnosisResult;
      transcript: string;
    };
    expect(settled.result.askDapty?.card?.result).toEqual(answer.result);
    expect(settled.transcript).not.toContain("FIXTURE");

    kbMatchesOf.mockClear();
    const widget = await respond("the widget is not visible", {});
    expect(widget).toMatchObject({ toolName: RUN_DIAGNOSIS });
    expect(kbMatchesOf).not.toHaveBeenCalled();
  });

  it("tells the KB search whether a model can take what the cards cannot match", async () => {
    const kbMatchesOf = vi.fn(async () => noMatch);
    const respond = createDiagnosisResponder({
      kbMatchesOf,
      modelAvailable: () => true,
    });
    await respond("小部件没有显示", {});
    expect(kbMatchesOf).toHaveBeenCalledWith("小部件没有显示", {
      modelAvailable: true,
      version: "unknown",
    });
  });

  it("searches the KB for the version a check's files showed on this site (K12)", async () => {
    forgetKbVersions();
    const pageUrlOf = async () => "https://crm.example.com/leads/42";
    const kbMatchesOf = vi.fn(async () => noMatch);
    const respond = createDiagnosisResponder({ pageUrlOf, kbMatchesOf });
    await respond("the tooltip opens twice", {});
    expect(kbMatchesOf).toHaveBeenLastCalledWith("the tooltip opens twice", {
      modelAvailable: false,
      version: "unknown",
    });
    await respond("the widget is not showing", {});
    expect(kbVersionForHost("crm.example.com")).toBe("5.x");
    await respond("the tooltip opens twice", {});
    expect(kbMatchesOf).toHaveBeenLastCalledWith("the tooltip opens twice", {
      modelAvailable: false,
      version: "5.x",
    });
  });

  it("takes the version a named content file says when the site's is unknown, below every other source (KB-RAG K29, B3)", async () => {
    forgetKbVersions();
    const pageUrlOf = async () => "https://acc.tenant.example/home";
    const kbMatchesOf = vi.fn(async () => noMatch);
    const respond = createDiagnosisResponder({ pageUrlOf, kbMatchesOf });

    const answer = await respond("what does flow.json mean", {});

    expect(kbMatchesOf).toHaveBeenLastCalledWith("what does flow.json mean", {
      modelAvailable: false,
      version: "4.x",
    });
    expect(answer?.decision).toMatchObject({
      version: "4.x",
      versionSource: "question",
    });
    rememberKbVersion("acc.tenant.example", "5.x", "user");
    await respond("what does flow.json mean", {});
    expect(kbMatchesOf).toHaveBeenLastCalledWith("what does flow.json mean", {
      modelAvailable: false,
      version: "5.x",
    });
  });

  it("leaves the message to the model when the KB has nothing above its threshold, with the reason", async () => {
    const respond = createDiagnosisResponder({
      kbMatchesOf: async () => noMatch,
    });
    expect(await respond("the tooltip opens twice", {})).toEqual({
      decision: {
        route: "model",
        version: "unknown",
        versionSource: "unknown",
        packs: [{ version: "5.x", sha256: "0123456789ab" }],
        kb: {
          kind: "not_covered",
          reason: "low_coverage",
          coverage: 0.42,
          min: 0.5,
          topPageId: "202",
          version: "unknown",
        },
      },
      modelInstruction: KB_NO_CARD_INSTRUCTION,
    });
  });

  it("answers a setting no card has from the KB, with no model call (K27, F2)", async () => {
    const unknownSetting = {
      kind: "unknown_setting" as const,
      result: {
        status: "not_covered" as const,
        source: "kb" as const,
        cards: [],
        reason: "unknown_setting" as const,
        missingPhrases: ["FIXTURE Glow Pulse Switch"],
        closest: [
          {
            cite: "kb://202",
            title: "FIXTURE tooltip opens twice",
            site: "fixture.atlassian.net",
            space: "FX",
            aptyVersion: "5.x" as const,
          },
        ],
        results: [],
      },
      coverage: 0.6,
      min: 0.5,
      topPageId: "202",
      version: "unknown" as const,
      packs: [{ version: "5.x", sha256: "0123456789ab" }],
    };
    const respond = createDiagnosisResponder({
      kbMatchesOf: async () => unknownSetting,
      modelAvailable: () => true,
    });
    const answered = await respond(
      "where is the FIXTURE Glow Pulse Switch",
      {},
    );
    expect(answered).toMatchObject({
      toolName: "search_kb",
      result: unknownSetting.result,
      decision: {
        route: "kb",
        kb: { kind: "not_covered", reason: "unknown_setting" },
      },
    });
  });

  it("tells the model not to describe Apty settings on a product question the KB could not search, and only then (K27, F2)", async () => {
    const noPack = { kind: "no_pack" as const, version: "unknown" as const };
    const respond = createDiagnosisResponder({
      kbMatchesOf: async () => noPack,
    });
    expect(
      await respond("how much does an Apty licence cost", {}),
    ).toMatchObject({ modelInstruction: KB_NO_CARD_INSTRUCTION });
    expect(
      await respond("which menu holds the FIXTURE export", {}),
    ).toMatchObject({ modelInstruction: KB_NO_CARD_INSTRUCTION });
    expect(
      await respond("summarise this page for me please", {}),
    ).not.toHaveProperty("modelInstruction");
  });

  it("names the version's source: a check's files, then the user's choice", async () => {
    forgetKbVersions();
    const pageUrlOf = async () => "https://crm.example.com/leads/42";
    const respond = createDiagnosisResponder({
      pageUrlOf,
      kbMatchesOf: async () => ({ kind: "how_to" }),
    });
    rememberKbVersion("crm.example.com", "4.x", "user");
    expect(await respond("how do I set X", {})).toMatchObject({
      decision: {
        version: "4.x",
        versionSource: "user",
        kb: { kind: "how_to" },
      },
    });
    rememberKbVersion("crm.example.com", "5.x", "evidence");
    expect(await respond("how do I set X", {})).toMatchObject({
      decision: { version: "5.x", versionSource: "files" },
    });
  });
});

describe("the version from the Client's files (KB-RAG K27, F7)", () => {
  it("a Client reporting flow.json sets 4.x before the KB search, with no check run", async () => {
    forgetKbVersions();
    const kbMatchesOf = vi.fn(async () => ({
      kind: "no_pack" as const,
      version: "4.x" as const,
    }));
    const respond = createDiagnosisResponder({
      pageUrlOf: async () => "https://ln.customer.example/app",
      observedNamesOf: async () => ["app.json", "flow.json"],
      kbMatchesOf,
    });
    const answered = await respond("the tooltip opens twice", {});
    expect(kbMatchesOf).toHaveBeenCalledWith("the tooltip opens twice", {
      modelAvailable: false,
      version: "4.x",
    });
    expect(answered?.decision).toMatchObject({
      version: "4.x",
      versionSource: "files",
    });
  });
});

describe("a check's record names the loaded packs (KB-RAG K27, F8)", () => {
  it("lists the packs in use, not none", async () => {
    serveCapture();
    const respond = createDiagnosisResponder({
      loadedPacksOf: async () => [
        { version: "4.x", sha256: "0123456789ab" },
        { version: "5.x", sha256: "fedcba987654" },
      ],
    });
    const answered = await respond(
      "My workflow 'Take a tour' is not visible in the widget",
      {},
    );
    expect(answered?.decision).toMatchObject({
      route: "check",
      packs: [
        { version: "4.x", sha256: "0123456789ab" },
        { version: "5.x", sha256: "fedcba987654" },
      ],
    });
  });
});

describe("lookups from the content files (KB-RAG K27, E4)", () => {
  const ok = (name: string, json: unknown) => ({
    name,
    status: "ok" as const,
    json,
  });
  const evidence = (version: "4.x" | "5.x") => ({
    connection: { ok: true as const },
    observedNames:
      version === "5.x"
        ? ["workflow.json", "segment.json"]
        : ["flow.json", "segments.json"],
    files:
      version === "5.x"
        ? {
            "workflow.json": ok("workflow.json", [
              { sourceId: "wf-1", name: "Alpha Ledger Page" },
            ]),
            "segment.json": ok("segment.json", [
              {
                id: "s-1",
                name: "All Users",
                isActive: true,
                workflowIds: ["wf-1"],
              },
            ]),
          }
        : {
            "flow.json": ok("flow.json", [
              { id: 11, name: { en: "Alpha Ledger Page" } },
            ]),
            "segments.json": ok("segments.json", [
              { id: 21, name: "All Users", flows: [11] },
            ]),
          },
  });

  it.each([
    "4.x",
    "5.x",
  ] as const)("%s: answers the General Ledger question in a table, with no KB search and no model", async (version) => {
    const kbMatchesOf = vi.fn();
    const respond = createDiagnosisResponder({
      kbMatchesOf,
      filesOf: async () => evidence(version),
      modelAvailable: () => true,
    });
    const answered = await respond(
      "check if Alpha Ledger Page workflow is present in all-users segment",
      {},
    );
    expect(isLocalAnswer(answered)).toBe(true);
    expect(answered).toMatchObject({
      toolName: "lookup_content",
      result: {
        aptyVersion: version,
        status: "answered",
        rows: [["Alpha Ledger Page", "All Users", "@yes", expect.any(String)]],
      },
      decision: { route: "file_fetch" },
    });
    expect(kbMatchesOf).not.toHaveBeenCalled();
  });
  it.each([
    "4.x",
    "5.x",
  ] as const)('%s: a workflow named with no "workflow" and a negative takes S-LAUNCH and S-AUTO, not the KB cards (A-1)', async (version) => {
    const kbMatchesOf = vi.fn();
    const filesOf = vi.fn(async () => evidence(version));
    const intakeOf = vi.fn(
      async (_context: unknown, request: { symptoms: readonly string[] }) =>
        ({
          symptoms: [...request.symptoms],
          groups: [],
          fields: [],
          missing: [],
          openPage: false,
          userCopyStep: false,
          askFirst: true,
          ready: false,
        }) as Intake,
    );
    const respond = createDiagnosisResponder({
      kbMatchesOf,
      filesOf,
      intakeOf,
      modelAvailable: () => true,
    });
    const answered = await respond(
      "Alpha Ledger Page is not playing what to do?",
      { runContext: {} },
    );
    expect(answered?.toolName).toBe(CASE_INTAKE);
    expect(intakeOf).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ symptoms: ["S-LAUNCH", "S-AUTO"] }),
    );
    expect(kbMatchesOf).not.toHaveBeenCalled();
    expect(filesOf.mock.calls[0]?.[3]).toBeUndefined();

    const rerun = await respond(
      "Alpha Ledger Page is not playing what to do?",
      {
        runContext: {},
        runCheck: { packId: "content-not-visible", kind: "workflow" },
      },
    );
    expect(rerun?.toolName).toBe(CASE_INTAKE);
    expect(intakeOf).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ symptoms: ["S-LAUNCH", "S-AUTO"] }),
    );
  });

  it("leaves a negative about a name no workflow has to the KB cards (A-1)", async () => {
    const kbMatchesOf = vi.fn(async () => ({
      kind: "no_pack" as const,
      version: "unknown" as const,
    }));
    const intakeOf = vi.fn();
    const respond = createDiagnosisResponder({
      kbMatchesOf,
      filesOf: async () => evidence("5.x"),
      intakeOf,
      modelAvailable: () => true,
    });
    await respond("Quarterly Close is not playing what to do?", {
      runContext: {},
    });
    expect(intakeOf).not.toHaveBeenCalled();
    expect(kbMatchesOf).toHaveBeenCalled();
  });
});

describe("the intake (SE flow WP6)", () => {
  const TENANT = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const waiting = (over: Partial<Intake> = {}): Intake => ({
    symptoms: ["S-LIST"],
    groups: ["Context", "Platform", "Load", "Widget", "Item"],
    fields: [
      { field: "version", value: "5.x", from: "page" },
      { field: "tenantId", value: TENANT, from: "page" },
      { field: "userId", value: "jane@example.com", from: "page" },
    ],
    missing: [],
    openPage: false,
    userCopyStep: false,
    askFirst: true,
    ready: false,
    ...over,
  });

  it("returns the card, and reads no content file, while the intake is not ready", async () => {
    const filesOf = vi.fn();
    const intakeOf = vi.fn(async () => waiting());
    const respond = createDiagnosisResponder({ filesOf, intakeOf });

    const answer = await respond(
      "workflow Onboarding is missing from the widget",
      {
        runContext: { conversationId: "s-in", tabId: 3 },
      },
    );

    expect(intakeOf).toHaveBeenCalledWith(
      { conversationId: "s-in", tabId: 3 },
      {
        message: "workflow Onboarding is missing from the widget",
        symptoms: ["S-LIST"],
      },
    );
    expect(answer?.toolName).toBe(CASE_INTAKE);
    const result = answer?.result as {
      intake: Intake;
      runCheck: { packId: string; kind?: string };
    };
    expect(result.runCheck).toEqual({
      packId: "content-not-visible",
      kind: "workflow",
    });
    expect(filesOf).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("never shows or writes out a user ID read from the page", async () => {
    const respond = createDiagnosisResponder({
      intakeOf: async () => waiting(),
    });
    const answer = await respond("workflow X is missing from the widget", {
      runContext: { conversationId: "s-u", tabId: 3 },
    });
    expect(JSON.stringify(answer)).not.toContain("jane@example.com");
    const user = (answer?.result as { intake: Intake }).intake.fields.find(
      (field) => field.field === "userId",
    );
    expect(user).toEqual({ field: "userId", from: "page" });
  });

  it("passes the card's values on Run checks, and runs the check once ready", async () => {
    const intakeOf = vi.fn(async () => waiting({ ready: true }));
    const respond = createDiagnosisResponder({ intakeOf });
    const given = { tenantId: TENANT };

    const answer = await respond("workflow X is missing from the widget", {
      runContext: { conversationId: "s-r", tabId: 3 },
      runCheck: {
        packId: "content-not-visible",
        kind: "workflow",
        context: given,
      },
    });

    expect(intakeOf).toHaveBeenCalledWith(
      { conversationId: "s-r", tabId: 3 },
      expect.objectContaining({ given }),
    );
    expect(answer?.toolName).toBe(RUN_DIAGNOSIS);
  });

  it("asks no intake for a bare how-to; from Phase 3 every symptom takes one", async () => {
    const intakeOf = vi.fn(async () => waiting());
    const respond = createDiagnosisResponder({ intakeOf });

    await respond("How do I publish a workflow?", {});
    expect(intakeOf).not.toHaveBeenCalled();

    await respond("any errors in the console?", { runContext: {} });
    expect(intakeOf).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ symptoms: ["S-LOGS"] }),
    );
    await respond("the announcement on Save is not visible", {
      runContext: {},
    });
    expect(intakeOf).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ symptoms: ["S-ANNOUNCE"] }),
    );

    await respond("the tooltip on Save is not visible", { runContext: {} });
    expect(intakeOf).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ symptoms: ["S-TOOLTIP"] }),
    );

    await respond("the workflow does not start automatically", {
      runContext: {},
    });
    expect(intakeOf).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ symptoms: ["S-AUTO"] }),
    );
  });
});

describe("the live checklist (SE flow WP7)", () => {
  const CONTEXT = {
    version: "5.x" as const,
    contentURL: "https://content.apty.ai",
    tenantId: "0f8fad5b-d9cb-469f-a165-70867728950e",
    idsFrom: { tenant: "page" as const },
  };
  const ready: Intake = {
    symptoms: ["S-LIST"],
    groups: ["Context", "Platform", "Load", "Widget", "Item"],
    fields: [
      { field: "version", value: "5.x", from: "page" },
      { field: "tenantId", value: CONTEXT.tenantId, from: "page" },
    ],
    missing: [],
    openPage: false,
    userCopyStep: false,
    askFirst: false,
    ready: true,
  };

  it("streams the context row and a row per file the case reads, then settles to the same result", async () => {
    setReplaySourceFactoryForTests((deps) => ({
      ...createReplaySource(deps),
      fetchFile: async (_context, file) =>
        file === "rule.json"
          ? { ok: false, failure: "not_published", detail: "404", path: file }
          : ({
              ok: true,
              path: file,
              httpStatus: 200,
              text: "[]",
              json: [],
            } as never),
    }));
    const filesOf = vi.fn(
      async (_run: unknown, _id: unknown, names: readonly string[]) => {
        const { source } = caseReplay("s-live");
        for (const name of ["workflow.json", "rule.json"]) {
          if (names.includes(name)) await source.fetchFile(CONTEXT, name);
        }
        return evidenceFrom(capture());
      },
    );
    const respond = createDiagnosisResponder({
      filesOf,
      intakeOf: async () => ready,
      streamRows: true,
    });

    const answer = await respond(
      "workflow Create a lead is missing from the widget",
      {
        runContext: { conversationId: "s-live", tabId: 3 },
      },
    );
    if (!isLocalAnswer(answer) || !answer.progress) {
      throw new Error("expected a streamed answer");
    }
    const rows: ChecklistRow[] = [];
    for await (const row of answer.progress) rows.push(row);
    const final = await answer.final;
    // SE flow WP10: the case also streams its groups' decision rows.
    expect(rows.some((r) => r.id.startsWith("5.x:"))).toBe(true);

    // Ask Dapty starts beside the checks (WP11, C7), so its rows interleave with the file rows.
    const status = (r: ChecklistRow) => [r.id, r.status, r.pending ?? false];
    expect(
      rows
        .filter((r) => !r.id.startsWith("5.x:") && r.id !== "ask-dapty")
        .map(status),
    ).toEqual([
      ["context", "pass", false],
      ["load:workflow.json", "unknown", true],
      ["load:workflow.json", "pass", false],
      ["load:rule.json", "unknown", true],
      ["load:rule.json", "info", false],
    ]);
    // SE flow WP11: a workflow case reports Ask Dapty; the policy here turns it off.
    expect(rows.filter((r) => r.id === "ask-dapty").map(status)).toEqual([
      ["ask-dapty", "info", true],
      ["ask-dapty", "info", false],
    ]);
    expect(rows.filter((r) => r.id === "ask-dapty").at(-1)?.label).toBe(
      "Ask Dapty: turned off by your organization's policy",
    );
    expect((final.result as DiagnosisResult).packId).toBe(
      "content-not-visible",
    );
    expect(final.transcript).toMatch(
      /^Visibility check of workflow "Create a lead"/,
    );
    expect(final.decision?.route).toBe("check");
    // The model reads only the transcript: no row reaches it.
    expect(final.transcript).not.toContain("load:workflow.json");
    // Owner U-1: the completed result keeps the checklist, settled and without evidence.
    const kept = (final.result as DiagnosisResult).checklist ?? [];
    expect(
      kept
        .filter((r) => !r.id.startsWith("5.x:") && r.id !== "ask-dapty")
        .map(status),
    ).toEqual([
      ["context", "pass", false],
      ["load:workflow.json", "pass", false],
      ["load:rule.json", "info", false],
    ]);
    expect(kept.some((r) => r.id.startsWith("5.x:"))).toBe(true);
    expect(kept.every((r) => r.evidence === undefined)).toBe(true);
    // Ask Dapty settles after the result: its row joins the kept checklist then.
    const after = (await answer.after) as { checklist?: ChecklistRow[] };
    expect(
      after.checklist?.filter((r) => r.id === "ask-dapty").map(status),
    ).toEqual([["ask-dapty", "info", false]]);
  });

  describe("the case run (SE flow WP10)", () => {
    const fourX: Intake = {
      ...ready,
      fields: [{ field: "version", value: "4.x", from: "page" }],
    };
    const respondWith = (page4xOf = vi.fn(async () => undefined)) => {
      const asked: string[] = [];
      const respond = createDiagnosisResponder({
        filesOf: async (_run, _id, names) => {
          asked.push(...names);
          const all = evidenceFrom(capture("content-4x"));
          return {
            ...all,
            files: Object.fromEntries(
              names.map((n) => [
                n,
                all.files[n] ?? {
                  name: n,
                  status: "http_error" as const,
                  httpStatus: 404,
                },
              ]),
            ),
          };
        },
        intakeOf: async () => fourX,
        page4xOf,
      });
      return { respond, asked, page4xOf };
    };

    it("answers a 4.x workflow symptom from the WP9 groups, with the case on the result", async () => {
      const { respond, asked, page4xOf } = respondWith();
      const answer = await respond(
        "workflow Close a deal is missing from the widget",
        {
          runContext: { conversationId: "s-case4x", tabId: 7 },
        },
      );
      if (!isLocalAnswer(answer) || answer.final)
        throw new Error("expected a settled answer");
      const result = answer.result as DiagnosisResult;
      expect(result.aptyVersion).toBe("4.x");
      expect(result.caseRun?.status).toBe("issues");
      expect(result.caseRun?.issues.map((c) => c.ruleId)).toContain(
        "FL4-F4-05",
      );
      expect(result.caseRun?.question).toBe(
        "workflow Close a deal is missing from the widget",
      );
      expect(answer.transcript).toContain("hidden from the widget");
      expect(asked).toHaveLength(new Set(asked).size);
      expect(page4xOf).toHaveBeenCalledWith(
        { conversationId: "s-case4x", tabId: 7 },
        expect.objectContaining({ baseTag: "FIXTURE" }),
      );
    });

    it("marks the rows that changed on Re-check", async () => {
      const { respond } = respondWith();
      const ask = () =>
        respond("workflow Close a deal is missing from the widget", {
          runContext: { conversationId: "s-recheck", tabId: 7 },
          runCheck: {
            packId: "content-not-visible",
            kind: "workflow",
            fresh: true,
          },
        });
      const first = await ask();
      const again = await ask();
      if (
        !isLocalAnswer(first) ||
        !isLocalAnswer(again) ||
        first.final ||
        again.final
      ) {
        throw new Error("expected settled answers");
      }
      expect(
        (first.result as DiagnosisResult).caseRun?.changed,
      ).toBeUndefined();
      expect((again.result as DiagnosisResult).caseRun?.changed).toEqual([]);
    });
  });

  describe("Ask Dapty beside the checks (SE flow WP11)", () => {
    const OUTCOMES: Record<string, AskDaptyOutcome> = {
      kb: { kind: "kb_answer", route: "stream", reply: "Open the tab [1]." },
      gaveUp: { kind: "gave_up", route: "stream" },
      error: { kind: "error", route: "stream", reason: "timeout" },
      unset: { kind: "not_set_up", reason: "no_policy" },
    };
    const CARD = {
      kind: "answer" as const,
      result: {
        status: "ok" as const,
        source: "kb" as const,
        results: [
          {
            cite: "kb://303#L1",
            title: "FIXTURE workflow does not start",
            layer: 1 as const,
            heading: "Layer 1: FIXTURE",
            verifiedOn: "Verified on: FIXTURE.",
            notVerified: false,
            score: 3,
            text: "- Turn on the FIXTURE auto-trigger.",
          },
        ],
        cards: [{ pageId: "303", layer: 1 as const }],
      },
      packs: [{ version: "5.x", sha256: "0123456789ab" }],
    };
    let kbMatchesOf = vi.fn(async () => CARD);
    beforeEach(() => {
      kbMatchesOf = vi.fn(async () => CARD);
    });
    const runWith = async (
      outcome: AskDaptyOutcome,
      when: "parallel" | "nothing-found" = "parallel",
    ) => {
      const askDaptyOf = vi.fn(async () => outcome);
      const respond = createDiagnosisResponder({
        kbMatchesOf,
        filesOf: async () => evidenceFrom(capture()),
        intakeOf: async () => ready,
        askDaptyOf,
        askDaptyWhenOf: async () => when,
        streamRows: true,
      });
      const answer = await respond(
        "workflow Create a lead is missing from the widget",
        { runContext: { conversationId: "s-dapty", tabId: 3 } },
      );
      if (!isLocalAnswer(answer) || !answer.progress) {
        throw new Error("expected a streamed answer");
      }
      const rows: ChecklistRow[] = [];
      for await (const row of answer.progress) rows.push(row);
      const final = await answer.final;
      // C7: Ask Dapty arrives after the result; the chat merges it in.
      const after = await answer.after;
      return {
        rows,
        final,
        result: { ...(final.result as DiagnosisResult), ...after },
        askDaptyOf,
      };
    };

    it("gives identical check rows, causes and transcript whatever Ask Dapty answers", async () => {
      const runs = await Promise.all(
        Object.values(OUTCOMES).map((outcome) => runWith(outcome)),
      );
      const checksOf = (run: (typeof runs)[number]) => ({
        rows: run.rows.filter((r) => r.id !== "ask-dapty"),
        verdict: run.result.verdict,
        gates: run.result.gates,
        transcript: run.final.transcript,
      });
      for (const run of runs.slice(1)) {
        expect(checksOf(run)).toEqual(
          checksOf(runs[0] as (typeof runs)[number]),
        );
      }
      expect(runs.map((run) => run.result.askDapty?.cardsGateOpen)).toEqual([
        false,
        true,
        true,
        true,
      ]);
    });

    it("looks up the KB card for the question only when Ask Dapty did not answer from the KB", async () => {
      const kb = await runWith(OUTCOMES.kb as AskDaptyOutcome);
      expect(kbMatchesOf).not.toHaveBeenCalled();
      expect(kb.result.askDapty?.card).toBeUndefined();

      for (const key of ["gaveUp", "error", "web"]) {
        kbMatchesOf.mockClear();
        const run = await runWith(
          (OUTCOMES[key] ?? {
            kind: "web_or_unknown",
            route: "stream",
            reply: "See the docs.",
          }) as AskDaptyOutcome,
        );
        expect(kbMatchesOf).toHaveBeenCalledWith(
          "workflow Create a lead is missing from the widget",
          expect.objectContaining({ version: "5.x" }),
        );
        expect(run.result.askDapty?.card).toEqual({
          query: "workflow Create a lead is missing from the widget",
          result: CARD.result,
        });
        // A card is guidance beside the result, never a cause or model text.
        expect(run.final.transcript).not.toContain("FIXTURE");
      }
    });

    it("looks up the card when Ask Dapty is not set up, as for a give-up", async () => {
      const run = await runWith(OUTCOMES.unset as AskDaptyOutcome);
      expect(kbMatchesOf).toHaveBeenCalledTimes(1);
      expect(run.result.askDapty?.card?.result).toEqual(CARD.result);
    });

    it("shows no card when the cards have none for the question", async () => {
      kbMatchesOf = vi.fn(async () => ({
        kind: "not_covered",
        reason: "low_coverage",
        coverage: 0.1,
        min: 0.5,
        version: "5.x",
        packs: [],
      })) as never;
      const run = await runWith(OUTCOMES.gaveUp as AskDaptyOutcome);
      expect(run.result.askDapty?.card).toBeUndefined();
    });

    it("says the KB cards are unavailable when no KB pack is loaded (A-7)", async () => {
      kbMatchesOf = vi.fn(async () => ({
        kind: "no_pack",
        version: "5.x",
      })) as never;
      for (const key of ["gaveUp", "unset"]) {
        const run = await runWith(OUTCOMES[key] as AskDaptyOutcome);
        expect(run.result.askDapty?.card).toBeUndefined();
        expect(run.result.askDapty?.cardsUnavailable).toBe("no_pack");
      }
      const answered = await runWith(OUTCOMES.kb as AskDaptyOutcome);
      expect(answered.result.askDapty?.cardsUnavailable).toBeUndefined();
    });

    it("shows the guidance to the SE and keeps it out of the transcript", async () => {
      const { result, final, askDaptyOf } = await runWith(
        OUTCOMES.kb as AskDaptyOutcome,
      );
      // D-2: Ask Dapty is asked with the case's signal, which closing the case fires.
      expect(askDaptyOf).toHaveBeenCalledWith(
        "5.x",
        "Apty 5.x: workflow Create a lead is missing from the widget",
        expect.any(AbortSignal),
      );
      const signal = askDaptyOf.mock.calls[0]?.[2] as AbortSignal;
      expect(signal.aborted).toBe(false);
      forgetCase("s-dapty");
      expect(signal.aborted).toBe(true);
      expect(result.askDapty?.guidance).toEqual({
        title: "Ask Dapty guidance · KB · Apty 5.x",
        text: "Open the tab [1].",
      });
      expect(final.transcript).not.toContain("Open the tab");
    });

    it("in nothing-found mode, asks only when the checks found no issue", async () => {
      const { result, askDaptyOf } = await runWith(
        OUTCOMES.gaveUp as AskDaptyOutcome,
        "nothing-found",
      );
      const nothingFound = ["no_cause_in_data", "no_data"].includes(
        result.verdict.status,
      );
      expect(askDaptyOf).toHaveBeenCalledTimes(nothingFound ? 1 : 0);
      expect(result.askDapty !== undefined).toBe(nothingFound);
    });

    it("settles the result before Ask Dapty answers, and adds the guidance after (C7)", async () => {
      let answerNow: (o: AskDaptyOutcome) => void = () => {};
      const askDaptyOf = vi.fn(
        () =>
          new Promise<AskDaptyOutcome>((resolve) => {
            answerNow = resolve;
          }),
      );
      const respond = createDiagnosisResponder({
        filesOf: async () => evidenceFrom(capture()),
        intakeOf: async () => ready,
        askDaptyOf,
        askDaptyWhenOf: async () => "parallel",
        streamRows: true,
      });
      const answer = await respond(
        "workflow Create a lead is missing from the widget",
        { runContext: { conversationId: "s-c7", tabId: 3 } },
      );
      if (!isLocalAnswer(answer) || !answer.progress || !answer.after) {
        throw new Error("expected a streamed answer with an after part");
      }
      for await (const _row of answer.progress) {
        // drained
      }
      const final = await answer.final;
      expect((final.result as DiagnosisResult).askDapty).toBeUndefined();
      answerNow(OUTCOMES.kb as AskDaptyOutcome);
      expect(await answer.after).toMatchObject({
        askDapty: { kind: "kb_answer", cardsGateOpen: false },
      });
    });

    it("joins Ask Dapty's outcome to the remembered case even when Ask Dapty settles first (WP12)", async () => {
      const { lastCaseOf } = await import("../case-run/case-answer.js");
      let releaseFiles: () => void = () => {};
      const filesHeld = new Promise<void>((resolve) => {
        releaseFiles = resolve;
      });
      const askDaptyOf = vi.fn(async () => {
        queueMicrotask(releaseFiles);
        return OUTCOMES.gaveUp as AskDaptyOutcome;
      });
      const respond = createDiagnosisResponder({
        filesOf: async () => {
          await filesHeld;
          return evidenceFrom(capture());
        },
        intakeOf: async () => ready,
        askDaptyOf,
        askDaptyWhenOf: async () => "parallel",
        streamRows: true,
      });
      const answer = await respond(
        "workflow Create a lead is missing from the widget",
        { runContext: { conversationId: "s-wp12-order", tabId: 3 } },
      );
      if (!isLocalAnswer(answer) || !answer.progress || !answer.after) {
        throw new Error("expected a streamed answer with an after part");
      }
      for await (const _row of answer.progress) {
        // drained
      }
      await answer.final;
      await answer.after;
      expect(lastCaseOf("s-wp12-order")?.askDapty).toMatchObject({
        kind: "gave_up",
      });
    });

    it("after a timeout offers Retry, and asks again only when the SE presses it (owner A4)", async () => {
      const timeout: AskDaptyOutcome = {
        kind: "error",
        route: "stream",
        reason: "timeout",
      };
      const timedOut = await runWith(timeout);
      expect(timedOut.result.askDapty).toMatchObject({
        label: "Ask Dapty didn't answer in time",
        retry: true,
      });
      expect(timedOut.askDaptyOf).toHaveBeenCalledTimes(1);

      const askDaptyOf = vi.fn(async () => OUTCOMES.kb as AskDaptyOutcome);
      const respond = createDiagnosisResponder({
        askDaptyOf,
        pageUrlOf: async () => "https://crm.example.com/leads/42",
      });
      const answer = await respond(
        "workflow Create a lead is missing from the widget",
        {
          runContext: { conversationId: "s-dapty", tabId: 3 },
          runCheck: { packId: "ask-dapty" },
        },
      );
      if (!isLocalAnswer(answer) || !answer.final) {
        throw new Error("expected a streamed Retry answer");
      }
      expect(answer.toolName).toBe("ask_dapty_retry");
      const settled = await answer.final;
      expect(askDaptyOf).toHaveBeenCalledWith(
        "5.x",
        "Apty 5.x: workflow Create a lead is missing from the widget",
        expect.any(AbortSignal),
        { retry: true },
      );
      expect(settled.result).toMatchObject({
        askDapty: {
          kind: "kb_answer",
          guidance: { title: "Ask Dapty guidance · KB · Apty 5.x" },
        },
      });
      expect(settled.transcript).not.toContain("Open the tab");
      const { lastCaseOf } = await import("../case-run/case-answer.js");
      expect(lastCaseOf("s-dapty")?.askDapty).toMatchObject({
        kind: "kb_answer",
        guidanceText: "Open the tab [1].",
      });
    });

    it("is not asked for a non-workflow symptom", async () => {
      const askDaptyOf = vi.fn(async () => OUTCOMES.kb as AskDaptyOutcome);
      const respond = createDiagnosisResponder({
        intakeOf: async () => ({ ...ready, symptoms: ["S-WIDGET"] }),
        askDaptyOf,
      });
      await respond("the widget is not visible", { runContext: {} });
      expect(askDaptyOf).not.toHaveBeenCalled();
    });
  });

  it("answers settled, with no rows, unless asked to stream", async () => {
    const respond = createDiagnosisResponder({
      filesOf: async () => evidenceFrom(capture()),
      intakeOf: async () => ready,
    });
    const answer = await respond(
      "workflow Create a lead is missing from the widget",
      {
        runContext: { conversationId: "s-flat", tabId: 3 },
      },
    );
    expect(answer && "progress" in answer).toBe(false);
    expect(isLocalAnswer(answer) && answer.result).toBeTruthy();
  });
});

describe("the user's file for S-AUTO (SE flow WP8)", () => {
  it("reads it only for a workflow that does not start by itself, and decides the frequency", async () => {
    const userFileOf = vi.fn(async () => ({
      name: "users/{userId}.json",
      status: "ok" as const,
      json: {
        toolsCompletionProgress: {
          autoTriggerData: {
            flows: {
              "0c000000-0000-7000-8000-000000000001": {
                "step-1": "2026-11-20T09:00:00Z",
              },
            },
          },
        },
      },
    }));
    const files = evidenceFrom(capture());
    const workflows = (
      files.files["workflow.json"]?.json as Array<Record<string, unknown>>
    ).map((w) =>
      w.sourceId === "0c000000-0000-7000-8000-000000000001"
        ? {
            ...w,
            stepsAutoTrigger: [
              {
                id: "t1",
                stepType: "ATTACHED",
                attachedRule: {
                  id: "r1",
                  ruleAction: {
                    type: "AUTO_TRIGGER",
                    toolDetails: {
                      toolType: "WORKFLOW",
                      toolId: "x",
                      stepId: "step-1",
                    },
                    metaData: { action: "START", frequency: "ONCE", delay: 0 },
                  },
                },
              },
            ],
          }
        : w,
    );
    const evidence = {
      ...files,
      files: {
        ...files.files,
        "workflow.json": {
          ...files.files["workflow.json"],
          name: "workflow.json",
          status: "ok" as const,
          json: workflows,
        },
      },
    };
    const respond = createDiagnosisResponder({
      filesOf: async () => evidence,
      intakeOf: async () => ({ ready: true, symptoms: [] }) as Intake,
      userFileOf,
    });

    const auto = await respond(
      "workflow 'Create a lead' does not start automatically anymore",
      {
        runContext: { conversationId: "s-auto", tabId: 3 },
      },
    );
    const result = (isLocalAnswer(auto) && auto.result) as DiagnosisResult;
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("AT5-03");
    expect(JSON.stringify(result)).not.toContain("jane");
    expect(userFileOf).toHaveBeenCalledTimes(1);

    await respond("workflow 'Create a lead' is missing from the widget", {
      runContext: { conversationId: "s-list", tabId: 3 },
    });
    expect(userFileOf).toHaveBeenCalledTimes(1);
  });
});

describe("the case's files as the browser reads them (D-3 findings)", () => {
  const TOUR_FILE = "workflow-0c000000-0000-7000-8000-000000000002.json";
  const PAGE = "https://uat.crm.example.com/leads/42";
  const ready: Intake = {
    symptoms: ["S-LIST"],
    groups: ["Context", "Platform", "Load", "Widget", "Item"],
    fields: [{ field: "version", value: "5.x", from: "page" }],
    missing: [],
    openPage: false,
    userCopyStep: false,
    askFirst: false,
    ready: true,
  };
  /** Each read as the loader returns it: only the first read, with workflow.json, names the environment. */
  const readsOf = (all: Record<string, unknown>) =>
    vi.fn(async (_run: unknown, _id: unknown, names: readonly string[]) => {
      const picked = Object.fromEntries(
        names.flatMap((n) => (n in all ? [[n, all[n]]] : [])),
      );
      const evidence = evidenceFrom(picked as never);
      // Later reads (steps, languages, locales) name no environment here.
      const envScoped = names.includes("workflow.json");
      if (!envScoped) delete evidence.envId;
      return evidence;
    });

  it("A-5: the start step's element is checked when its steps file came in its own read", async () => {
    const files = {
      ...(capture() as Record<string, unknown>),
      [TOUR_FILE]: tourSteps,
    };
    const probe = vi.fn(
      async (): Promise<ElementProbe> => ({
        ok: true,
        frames: [
          {
            depth: 0,
            sameOriginAsTop: true,
            answered: true,
            test: {
              invalid: false,
              matchCount: 0,
              renderedCount: 0,
              brokenHostIndex: null,
              shadowMatches: 0,
              chosen: null,
            },
          },
        ],
      }),
    );
    const respond = createDiagnosisResponder({
      filesOf: readsOf(files),
      pageUrlOf: async () => PAGE,
      intakeOf: async () => ({ ...ready, symptoms: ["S-LAUNCH"] }),
      elementProbeOf: () => probe,
    });
    const answer = await respond(
      "the 'Take a tour' workflow doesn't open when I click it",
      { runContext: { conversationId: "d3-a5", tabId: 3 } },
    );
    if (!isLocalAnswer(answer)) throw new Error("expected a local answer");
    const result = ((await answer.final) ?? answer).result as DiagnosisResult;
    expect(probe).toHaveBeenCalled();
    expect(
      result.verdict.causes.some((c) => c.summary.startsWith("The start step")),
    ).toBe(true);
  });

  it("Phase 3: a case that runs User history reads the user's file once, and one that does not never reads it", async () => {
    const userFileOf = vi.fn(async () => ({
      name: "users/{userId}.json",
      status: "ok" as const,
      json: { toolsCompletionProgress: { announcements: [] } },
    }));
    const respond = createDiagnosisResponder({
      filesOf: readsOf(capture() as Record<string, unknown>),
      pageUrlOf: async () => PAGE,
      intakeOf: async () => ({ ...ready, symptoms: ["S-ANNOUNCE"] }),
      userFileOf,
    });
    const answer = await respond(
      "the 'Quarter close reminder' announcement isn't showing",
      { runContext: { conversationId: "p3-user", tabId: 3 } },
    );
    if (!isLocalAnswer(answer)) throw new Error("expected a local answer");
    const result = ((await answer.final) ?? answer).result as DiagnosisResult;
    expect(userFileOf).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result.caseRun?.rows)).not.toContain(
      "file was not read",
    );

    const list = createDiagnosisResponder({
      filesOf: readsOf(capture() as Record<string, unknown>),
      pageUrlOf: async () => PAGE,
      intakeOf: async () => ({ ...ready, symptoms: ["S-LIST"] }),
      userFileOf,
    });
    const listed = await list(
      "workflow 'Create a lead' is missing from the widget",
      {
        runContext: { conversationId: "p3-list", tabId: 3 },
      },
    );
    if (isLocalAnswer(listed)) await listed.final;
    expect(userFileOf).toHaveBeenCalledTimes(1);
  });

  it("Phase 2 step 4: a 5.x tooltip case probes the tooltip's own element, reading tooltip.json once", async () => {
    const files = capture() as Record<string, unknown>;
    const probe = vi.fn(
      async (): Promise<ElementProbe> => ({
        ok: true,
        frames: [
          {
            depth: 0,
            sameOriginAsTop: true,
            answered: true,
            test: {
              invalid: false,
              matchCount: 0,
              renderedCount: 0,
              brokenHostIndex: null,
              shadowMatches: 0,
              chosen: null,
            },
          },
        ],
      }),
    );
    const filesOf = readsOf(files);
    const respond = createDiagnosisResponder({
      filesOf,
      pageUrlOf: async () => PAGE,
      intakeOf: async () => ({ ...ready, symptoms: ["S-TOOLTIP"] }),
      elementProbeOf: () => probe,
    });
    const answer = await respond(
      "the 'Lead source help' tooltip is not showing for French users",
      { runContext: { conversationId: "p2-tooltip", tabId: 3 } },
    );
    if (!isLocalAnswer(answer)) throw new Error("expected a local answer");
    const result = ((await answer.final) ?? answer).result as DiagnosisResult;
    expect(probe).toHaveBeenCalled();
    const rows = result.caseRun?.rows ?? [];
    expect(rows.find((r) => r.ruleId === "TP5-T5-04")?.status).toBe("fail");
    expect(rows.find((r) => r.ruleId === "TP5-T5-02")?.status).toBe("pass");
    const reads = filesOf.mock.calls.flatMap(([, , names]) => names);
    expect(reads.filter((n) => n === "tooltip.json")).toHaveLength(1);
  });

  it("A-10: keeps the environment of the first read, so the second application's list is read", async () => {
    const files = capture() as Record<string, unknown>;
    const [first] = files["app-urls.json"] as Record<string, unknown>[];
    files["app-urls.json"] = [
      first,
      {
        id: "0a000000-0000-7000-8000-0000000000ff",
        environments: [
          {
            ...((first as { environments: Record<string, unknown>[] })
              .environments[0] as Record<string, unknown>),
            id: "0e000000-0000-7000-8000-0000000000ff",
            urls: ["https://uat.crm.example.com/leads"],
          },
        ],
      },
    ];
    const otherListOf = vi.fn(async () => [
      {
        id: "y",
        sourceId: "y",
        locales: [{ locale: "en", name: "Lead tour" }],
      },
    ]);
    const respond = createDiagnosisResponder({
      filesOf: readsOf(files),
      pageUrlOf: async () => PAGE,
      intakeOf: async () => ready,
      otherListOf,
    });
    const answer = await respond(
      "My workflow 'Lead tour' is not visible in the widget",
      { runContext: { conversationId: "d3-a10", tabId: 3 } },
    );
    if (!isLocalAnswer(answer)) throw new Error("expected a local answer");
    const result = ((await answer.final) ?? answer).result as DiagnosisResult;
    expect(otherListOf).toHaveBeenCalledTimes(1);
    expect(result.caseRun?.issues.map((c) => c.ruleId)).toContain("CTX5-W5-03");
  });

  it.each([
    [
      "5.x",
      "content-5x",
      {
        applicationId: "0a000000-0000-7000-8000-000000000001",
        environmentId: "0e000000-0000-7000-8000-000000000002",
      },
      "My workflow 'Take a tour' is not visible in the widget",
      ["CNV-01", "LD5-W5-77", "CTX5-W5-03"],
    ],
    [
      "4.x",
      "content-4x",
      { applicationId: "301", environmentId: "1" },
      "My workflow 'Close a deal' is not visible in the widget",
      ["W4X-00", "W4X-02", "LD4-P4-06", "CTX4-P4-06"],
    ],
  ] as const)("%s, all three IDs given: no page address rows, one not-checked row (WP15)", async (version, set, ids, message, dropped) => {
    const all = capture(set);
    const filesOf = vi.fn(
      async (_run: unknown, _id: unknown, names: readonly string[]) => ({
        ...evidenceFrom(
          Object.fromEntries(
            names.flatMap((n) =>
              n in all && n !== "app-urls.json" ? [[n, all[n]]] : [],
            ),
          ) as never,
        ),
        envId:
          version === "5.x" ? `env-${ids.environmentId}` : ids.environmentId,
        fromCdn: true,
        fromReplay: true,
        replayVersion: version,
        idsGiven: ids,
      }),
    );
    const respond = createDiagnosisResponder({
      filesOf,
      pageUrlOf: async () => PAGE,
      intakeOf: async () => ({
        ...ready,
        fields: [{ field: "version", value: version, from: "given" }],
      }),
    });
    const answer = await respond(message, {
      runContext: { conversationId: `d3-ids-${version}`, tabId: 3 },
    });
    if (!isLocalAnswer(answer)) throw new Error("expected a local answer");
    const result = ((await answer.final) ?? answer).result as DiagnosisResult;
    const rows = result.caseRun?.rows ?? [];
    expect(
      rows.filter((r) => (dropped as readonly string[]).includes(r.ruleId)),
    ).toEqual([]);
    expect(result.caseRun?.notChecked).toContain(
      "Page address matching, because you gave the IDs",
    );
  });

  it("Re-check reads the pass's files fresh, and a read later in the pass from the case's cache", async () => {
    const filesOf = readsOf(capture() as Record<string, unknown>);
    const respond = createDiagnosisResponder({
      filesOf,
      pageUrlOf: async () => PAGE,
      intakeOf: async () => ready,
    });
    const ask = async (fresh: boolean) => {
      filesOf.mockClear();
      const answer = await respond(
        "My workflow 'Take a tour' is not visible in the widget",
        {
          runContext: { conversationId: "d3-recheck", tabId: 3 },
          runCheck: {
            packId: "content-not-visible",
            kind: "workflow",
            ...(fresh ? { fresh } : {}),
          },
        },
      );
      if (isLocalAnswer(answer)) await answer.final;
      return filesOf.mock.calls.map((call) => call[3]);
    };

    expect(await ask(false)).not.toContainEqual({ fresh: true });
    const recheck = await ask(true);
    expect(recheck[0]).toEqual({ fresh: true });
    expect(recheck.every((o) => o !== undefined)).toBe(true);
  });

  it("Re-check asks the intake as a re-check, so ask-first does not wait again (owner A6)", async () => {
    const intakeOf = vi.fn(async () => ready);
    const respond = createDiagnosisResponder({
      filesOf: readsOf(capture() as Record<string, unknown>),
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    for (const fresh of [false, true]) {
      const answer = await respond(
        "My workflow 'Take a tour' is not visible in the widget",
        {
          runContext: { conversationId: "a6-recheck", tabId: 3 },
          runCheck: {
            packId: "content-not-visible",
            kind: "workflow",
            ...(fresh ? { fresh } : {}),
          },
        },
      );
      if (isLocalAnswer(answer)) await answer.final;
    }
    expect(intakeOf.mock.calls.map(([, request]) => request.recheck)).toEqual([
      undefined,
      true,
    ]);
  });
});
