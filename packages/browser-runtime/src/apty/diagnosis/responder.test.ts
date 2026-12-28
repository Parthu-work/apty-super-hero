import {
  type AskDaptyOutcome,
  type ChecklistRow,
  type Intake,
  isLocalAnswer,
  KB_NO_CARD_INSTRUCTION,
  type SymptomId,
} from "@apty/agent-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Owner U-2: Ask Dapty is always the built-in KB; no test calls it, it gives up here.
vi.mock("../ask-dapty/client.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ask-dapty/client.js")>()),
  createAskDaptyAsker: () => async () => ({
    kind: "gave_up" as const,
    route: "stream" as const,
  }),
}));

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
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    // These checks read the Apty Client's record, which the policy allows (SE flow WP3).
    managed: {
      get: vi.fn(async () => ({ aptyClientRecord: "optional" })),
    },
  },
  tabs: { get: mockTabsGet },
};

import {
  forgetKbVersions,
  kbVersionForHost,
  rememberKbVersion,
} from "../../kb/kb-version";
import {
  resetOrgPolicyForTests,
  setOrgPolicySource,
} from "../../runtime/org-policy";
import { resetRedactionModeForTests } from "../../runtime/redaction-mode";
import { runDiagnosisTool } from "../../tools/diagnosis";
import { forgetCaseIds, withoutKnownIds } from "../case-run/known-ids";
import { saidIn } from "../case-run/said-ids";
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
import type { WhichItemOutput } from "./item-identity.js";
import { kindFiles } from "./named-item";
import {
  CASE_INTAKE,
  createDiagnosisResponder,
  namedHeldFor,
  RUN_DIAGNOSIS,
  tabUrlOf,
  transcriptOf,
} from "./responder";
import type { ClientEvidence, ContentKind, DiagnosisResult } from "./types";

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
        "our workflows are not visible in the widget",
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
    // locale-fallback.ts:18-33@3f3adba: with an English name, the player shows English.
    const result = answer?.result as DiagnosisResult;
    expect(result.gates.find((g) => g.ruleId === "CNV-13")).toMatchObject({
      status: "info",
      reason: "localeEnglish",
    });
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
            brokenHostCause: null,
            shadowMatches: 0,
            closedShadowMatches: 0,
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

describe("what the SE typed, for resolve_apty_context's ID check (hand test 2026-12-08)", () => {
  it("records every message and the values left in the intake card, per conversation", async () => {
    const respond = createDiagnosisResponder();
    await respond("hello, the app id is 0a000000-0000-7000-8000-0000000000aa", {
      runContext: { conversationId: "said-1", tabId: 1 },
    });
    await respond("Run checks", {
      runContext: { conversationId: "said-1", tabId: 1 },
      runCheck: {
        packId: "content-not-visible",
        context: { environmentId: "0e000000-0000-7000-8000-0000000000bb" },
      },
    });
    const said = saidIn("said-1");
    expect(said?.has("0a000000-0000-7000-8000-0000000000aa")).toBe(true);
    expect(said?.has("0e000000-0000-7000-8000-0000000000bb")).toBe(true);
    expect(saidIn("said-2")).toBeUndefined();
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
      'the workflow called Ledger "b" claims is not visible',
      {},
    );

    expect(answer?.transcript.split("\n")[0]).toMatch(
      /^Visibility check of workflow "Ledger \\"b\\" claims" from/,
    );
  });

  it("lists the scan's blockers when no item was named", async () => {
    const respond = createDiagnosisResponder();
    const answer = await respond(
      "our workflows are not visible in the widget",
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

describe("the model route, with no KB pack (owner U-3)", () => {
  it("leaves a symptom no check pack claims to the model, with the tab's version and no KB search", async () => {
    const answered = await createDiagnosisResponder({})(
      "the tooltip opens twice on the page",
      {},
    );
    expect(answered).toEqual({
      decision: {
        route: "model",
        version: "unknown",
        versionSource: "unknown",
      },
    });
  });

  it("runs the check the SE asked for, on words the router would leave to the model (K27, E5)", async () => {
    serveCapture();
    const respond = createDiagnosisResponder({});
    const answered = await respond(
      "the 'Take a tour' workflow vanished after Friday",
      { runCheck: { packId: "content-not-visible", kind: "workflow" } },
    );
    expect(answered).toMatchObject({
      toolName: RUN_DIAGNOSIS,
      params: { kind: "workflow", name: "Take a tour" },
      decision: { route: "check", checkPackId: "content-not-visible" },
    });
    const unknown = await respond("the tour vanished", {
      runCheck: { packId: "dapty-conversation" },
    });
    expect(unknown).toMatchObject({ decision: { route: "model" } });
    expect(unknown).not.toHaveProperty("toolName");
  });

  it("answers a check pack's symptom with the check, and no KB card beside it", async () => {
    serveCapture();
    const respond = createDiagnosisResponder({});
    const answered = await respond(
      "My workflow 'Take a tour' is not visible in the widget",
      {},
    );
    expect(answered).toMatchObject({
      toolName: RUN_DIAGNOSIS,
      decision: { route: "check", checkPackId: "content-not-visible" },
    });
    const settled = answered as { result: DiagnosisResult };
    expect(settled.result.askDapty ?? {}).not.toHaveProperty("card");
    expect(await respond("the widget is not visible", {})).toMatchObject({
      toolName: RUN_DIAGNOSIS,
    });
  });

  it("takes the version a check's files showed on this site (K12)", async () => {
    forgetKbVersions();
    const pageUrlOf = async () => "https://crm.example.com/leads/42";
    const respond = createDiagnosisResponder({ pageUrlOf });
    expect(
      (await respond("the tooltip opens twice", {}))?.decision,
    ).toMatchObject({ route: "model", version: "unknown" });
    await respond("the widget is not showing", {});
    expect(kbVersionForHost("crm.example.com")).toBe("5.x");
    expect(
      (await respond("the tooltip opens twice", {}))?.decision,
    ).toMatchObject({ route: "model", version: "5.x", versionSource: "files" });
  });

  it("takes the version a named content file says when the site's is unknown, below every other source (KB-RAG K29, B3)", async () => {
    forgetKbVersions();
    const pageUrlOf = async () => "https://acc.tenant.example/home";
    const respond = createDiagnosisResponder({ pageUrlOf });

    const answer = await respond("what does flow.json mean", {});

    expect(answer?.decision).toMatchObject({
      version: "4.x",
      versionSource: "question",
    });
    rememberKbVersion("acc.tenant.example", "5.x", "user");
    expect(
      (await respond("what does flow.json mean", {}))?.decision,
    ).toMatchObject({ version: "5.x", versionSource: "user" });
  });

  it("tells the model not to describe Apty settings on a product question, and only then (K27, F2)", async () => {
    const respond = createDiagnosisResponder({});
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

  it("names the version's source: a check's files, then the user's choice, and marks a how-to", async () => {
    forgetKbVersions();
    const pageUrlOf = async () => "https://crm.example.com/leads/42";
    const respond = createDiagnosisResponder({ pageUrlOf });
    rememberKbVersion("crm.example.com", "4.x", "user");
    expect(await respond("how do I set X", {})).toMatchObject({
      decision: { version: "4.x", versionSource: "user", howTo: true },
    });
    rememberKbVersion("crm.example.com", "5.x", "evidence");
    expect(await respond("how do I set X", {})).toMatchObject({
      decision: { version: "5.x", versionSource: "files" },
    });
  });
});

describe("a bare how-to with the KB available", () => {
  it("is still the model's to answer, so it makes no content request (se-flow e2e)", async () => {
    forgetKbVersions();
    const askDaptyOf = vi.fn(
      async (): Promise<AskDaptyOutcome> => ({
        kind: "kb_answer",
        route: "stream",
        reply: "Open Announcements and choose New [1].",
      }),
    );
    const respond = createDiagnosisResponder({
      pageUrlOf: async () => "https://crm.example.com/leads/42",
      askDaptyOf,
    });
    rememberKbVersion("crm.example.com", "5.x", "user");
    expect(
      await respond("How do I publish a workflow?", {
        runContext: { conversationId: "how-to", tabId: 3 },
      }),
    ).toMatchObject({
      decision: { route: "model", version: "5.x", howTo: true },
      modelInstruction: KB_NO_CARD_INSTRUCTION,
    });
    expect(askDaptyOf).not.toHaveBeenCalled();
  });
});

describe("the version from the Client's files (KB-RAG K27, F7)", () => {
  it("a Client reporting flow.json sets 4.x for the model turn, with no check run", async () => {
    forgetKbVersions();
    const respond = createDiagnosisResponder({
      pageUrlOf: async () => "https://ln.customer.example/app",
      observedNamesOf: async () => ["app.json", "flow.json"],
    });
    const answered = await respond("the tooltip opens twice", {});
    expect(answered?.decision).toMatchObject({
      route: "model",
      version: "4.x",
      versionSource: "files",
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
  ] as const)("%s: answers the General Ledger question in a table, with no model", async (version) => {
    const respond = createDiagnosisResponder({
      filesOf: async () => evidence(version),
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
  });
  it.each([
    "4.x",
    "5.x",
  ] as const)('%s: a workflow named with no "workflow" and a negative takes S-LAUNCH and S-AUTO, not the model (A-1)', async (version) => {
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
      filesOf,
      intakeOf,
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

  it("leaves a negative about a name no workflow has to the model (A-1)", async () => {
    const intakeOf = vi.fn();
    const respond = createDiagnosisResponder({
      filesOf: async () => evidence("5.x"),
      intakeOf,
    });
    const answered = await respond(
      "Quarterly Close is not playing what to do?",
      { runContext: {} },
    );
    expect(intakeOf).not.toHaveBeenCalled();
    expect(answered?.decision).toMatchObject({ route: "model" });
  });
});

describe("the item named in the published content, every kind on 4.x and 5.x", () => {
  const ok = (name: string, json: unknown) => ({
    name,
    status: "ok" as const,
    json,
  });
  type Rows = Partial<Record<ContentKind, string[]>>;
  const files = (version: "4.x" | "5.x", rows: Rows) => {
    const out: Record<string, ReturnType<typeof ok>> = {};
    let id = 1;
    for (const [kind, names] of Object.entries(rows)) {
      const { file } = kindFiles(version, kind as ContentKind);
      out[file] = ok(
        file,
        (names ?? []).map((name) =>
          version === "5.x"
            ? { sourceId: `src-${id++}`, name }
            : { id: id++, name: { en: name } },
        ),
      );
    }
    return out;
  };
  const namesAsked = (answer: unknown) =>
    (
      answer as { result?: Partial<WhichItemOutput> } | undefined
    )?.result?.whichItem?.items.map((i) => i.name);
  const published = (version: "4.x" | "5.x", rows: Rows) => {
    const read = files(version, rows);
    return vi.fn(async () => ({
      connection: { ok: true as const },
      observedNames:
        version === "5.x"
          ? ["workflow.json", "segment.json", ...Object.keys(read)]
          : ["flow.json", "segments.json", ...Object.keys(read)],
      files: read,
    }));
  };
  const waiting = vi.fn(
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

  it.each([
    "4.x",
    "5.x",
  ] as const)("%s: Run checks reads no file before its intake pins the IDs the message gives", async (version) => {
    const order: string[] = [];
    const read = published(version, { announcement: ["Quarter Close"] });
    const filesOf = vi.fn(async (...args: Parameters<typeof read>) => {
      order.push("files");
      return read(...args);
    });
    const intakeOf = vi.fn(
      async (context: unknown, request: { symptoms: readonly string[] }) => {
        order.push("intake");
        return waiting(context, request);
      },
    );
    await createDiagnosisResponder({ filesOf, intakeOf })(
      "the announcement 'Quarter Close' isn't showing, tenant t-1 application a-1 environment e-1",
      {
        runContext: { conversationId: `ids-given-${version}` },
        runCheck: { packId: "content-not-visible", kind: "announcement" },
      },
    );
    expect(order[0]).toBe("intake");
  });

  it("a request's kind is chosen from the words, so 5.x 'onboarding' still gets its version note when the content names a checklist", async () => {
    const filesOf = published("5.x", { checklist: ["Getting started"] });
    const intakeOf = vi.fn(
      (context: unknown, request: { symptoms: readonly string[] }) =>
        waiting(context, request),
    );
    await createDiagnosisResponder({ filesOf, intakeOf })(
      "the onboarding task 'Getting started' doesn't show",
      {
        runContext: {},
        runCheck: { packId: "content-not-visible", kind: "checklist" },
      },
    );
    expect(intakeOf.mock.calls[0]?.[1]).toMatchObject({
      symptoms: ["S-ONBOARD"],
    });
  });

  describe.each(["4.x", "5.x"] as const)("%s", (version) => {
    it("a workflow named with the widget runs its own check, not the widget's (live case 1)", async () => {
      const filesOf = published(version, {
        workflow: ["Quarter Close Review"],
      });
      const message = "why quarter close review is not visible in the widget?";
      const answered = await createDiagnosisResponder({ filesOf })(message, {
        runContext: {},
      });
      expect(answered?.params).toEqual({
        kind: "workflow",
        name: "Quarter Close Review",
      });
      await createDiagnosisResponder({ filesOf, intakeOf: waiting })(message, {
        runContext: {},
      });
      expect(waiting).toHaveBeenLastCalledWith(
        {},
        expect.objectContaining({ symptoms: ["S-LIST"] }),
      );
    });

    it("Re-check keeps the name and reads each file fresh once (live case 2 on Re-check)", async () => {
      const filesOf = published(version, { tooltip: ["Code Hint"] });
      const respond = createDiagnosisResponder({ filesOf });
      const message = "why code hint tooltip is not appearing on ledger page?";
      const runContext = { conversationId: `recheck-named-${version}` };
      await respond(message, { runContext });
      filesOf.mockClear();
      const again = await respond(message, {
        runContext,
        runCheck: {
          packId: "content-not-visible",
          kind: "tooltip",
          fresh: true,
        },
      });
      expect(again?.params).toEqual({ kind: "tooltip", name: "Code Hint" });
      const freshNames = (
        filesOf.mock.calls as unknown as Array<
          [unknown, unknown, readonly string[], { fresh?: boolean }?]
        >
      )
        .filter((call) => call[3]?.fresh === true)
        .flatMap((call) => call[2]);
      expect(freshNames).toContain(kindFiles(version, "tooltip").file);
      expect(freshNames).toHaveLength(new Set(freshNames).size);
    });

    it("a name the widget does not list still runs the widget's check", async () => {
      const filesOf = published(version, { workflow: ["Other Flow"] });
      const answered = await createDiagnosisResponder({ filesOf })(
        "why quarter close review is not visible in the widget?",
        { runContext: {} },
      );
      expect(answered?.params).toEqual({ kind: "widget" });
    });

    it("a tooltip named with no article gets its name (live case 2)", async () => {
      const filesOf = published(version, { tooltip: ["Code Hint"] });
      const answered = await createDiagnosisResponder({ filesOf })(
        "why code hint tooltip is not appearing on ledger page?",
        { runContext: {} },
      );
      expect(answered?.params).toEqual({ kind: "tooltip", name: "Code Hint" });
    });

    it("a published name with no article runs the workflow check by that name (hand test 2026-12-08)", async () => {
      const filesOf = published(version, {
        workflow: ["Create Quarterly Reports", "Vendor Setup"],
      });
      const answered = await createDiagnosisResponder({ filesOf })(
        "Create quarterly reports workflow is not visible in widget",
        { runContext: {} },
      );
      expect(answered?.params).toEqual({
        kind: "workflow",
        name: "Create Quarterly Reports",
      });
    });

    it("a name that opens like a how-to and is not published asks which workflow, the nearest first", async () => {
      const filesOf = published(version, {
        workflow: ["Vendor Setup", "How to schedule quarterly reports"],
      });
      const answered = await createDiagnosisResponder({ filesOf })(
        "How to plan quarterly reports workflow is not visible in widget",
        { runContext: {} },
      );
      expect(namesAsked(answered)).toEqual([
        "How to schedule quarterly reports",
        "Vendor Setup",
      ]);
    });

    it("a broken step balloon checks the named workflow's steps, not its start (hand test 2026-12-08)", async () => {
      const filesOf = published(version, {
        workflow: ["Set Up Team Defaults"],
      });
      const message =
        "why set up team defaults workflow ballon is coming as broken step";
      const answered = await createDiagnosisResponder({ filesOf })(message, {
        runContext: {},
      });
      expect(answered?.params).toEqual({
        kind: "workflow",
        name: "Set Up Team Defaults",
        problem: "element-not-found",
      });
      await createDiagnosisResponder({ filesOf, intakeOf: waiting })(message, {
        runContext: {},
      });
      expect(waiting).toHaveBeenLastCalledWith(
        {},
        expect.objectContaining({ symptoms: ["S-STEP"] }),
      );
    });

    it("a typed name several tooltips only contain asks which of them (hand test 2026-12-08)", async () => {
      const filesOf = published(version, {
        tooltip: ["Billing > Code", "Code Hint", "Tax Code Field", "Region"],
      });
      const answered = await createDiagnosisResponder({ filesOf })(
        "is there any visibility rule for code tooltip ?",
        { runContext: {} },
      );
      expect(namesAsked(answered)?.sort()).toEqual([
        "Billing > Code",
        "Code Hint",
        "Tax Code Field",
      ]);
    });

    it("a typed name only one published name contains is checked under that name, and the answer says no item has the name as typed", async () => {
      const filesOf = published(version, { tooltip: ["Billing > Code"] });
      const answered = await createDiagnosisResponder({ filesOf })(
        "is there any visibility rule for code tooltip ?",
        { runContext: {} },
      );
      expect(answered?.params).toEqual({
        kind: "tooltip",
        name: "Billing > Code",
      });
      // On 4.x this pack checks flows only; the case's 4.x item group checks the tooltip.
      if (version === "5.x") {
        expect((answered?.result as DiagnosisResult).namedAs).toEqual({
          typed: "code",
          name: "Billing > Code",
        });
        expect(answered?.transcript).toContain(
          "No tooltip is named “code”: this checks “Billing > Code”, the only one whose name contains it.",
        );
      }
    });

    it("a published name equal to the typed one wins over longer names that contain it (hand test 2026-12-08)", async () => {
      const filesOf = published(version, {
        tooltip: ["Code", "Code Hint", "Tax Code Field"],
      });
      const answered = await createDiagnosisResponder({ filesOf })(
        "why code tooltip is not appearing",
        { runContext: {} },
      );
      expect(answered?.params).toEqual({ kind: "tooltip", name: "Code" });
    });

    it("'is there any visibility rule for code tooltip' checks that tooltip (hand test 2026-12-08)", async () => {
      const filesOf = published(version, { tooltip: ["Billing > Code"] });
      const answered = await createDiagnosisResponder({ filesOf })(
        "is there any visibility rule for code tooltip ?",
        { runContext: {} },
      );
      expect(answered?.params).toEqual({
        kind: "tooltip",
        name: "Billing > Code",
      });
    });

    it.each([
      ["launcher", "S-LAUNCHER"],
      ["announcement", "S-ANNOUNCE"],
      ["validation", "S-VALIDATION"],
    ] as const)("the entry point rule of a %s named with no kind word runs its check (live case 3)", async (kind, symptom) => {
      const filesOf = published(version, { [kind]: ["Open Vendor Claim"] });
      const message =
        "the entry point rule for Open Vendor Claim is not working";
      const answered = await createDiagnosisResponder({ filesOf })(message, {
        runContext: {},
      });
      expect(answered?.params).toEqual({ kind, name: "Open Vendor Claim" });
      await createDiagnosisResponder({ filesOf, intakeOf: waiting })(message, {
        runContext: {},
      });
      expect(waiting).toHaveBeenLastCalledWith(
        {},
        expect.objectContaining({ symptoms: [symptom] }),
      );
    });

    it("a name two kinds publish asks which, then checks the chosen one (live case 3)", async () => {
      const filesOf = published(version, {
        workflow: ["Open Vendor Claim"],
        launcher: ["Open Vendor Claim"],
      });
      const respond = createDiagnosisResponder({ filesOf });
      const message =
        "the entry point rule for Open Vendor Claim is not working";
      const asked = await respond(message, { runContext: {} });
      expect(asked?.toolName).toBe(CASE_INTAKE);
      expect((asked?.result as { intake: Intake }).intake.kindChoices).toEqual([
        "workflow",
        "launcher",
      ]);
      const chosen = await respond(message, {
        runContext: {},
        runCheck: { packId: "content-not-visible", kind: "launcher" },
      });
      expect(chosen?.params).toEqual({
        kind: "launcher",
        name: "Open Vendor Claim",
      });
    });

    it('"not able to see" and a mistyped "workflow" run the workflow check (live case 4)', async () => {
      const filesOf = published(version, { workflow: ["Error Review"] });
      const message =
        "why I am not able to see worklfow error review in finance segment";
      const answered = await createDiagnosisResponder({ filesOf })(message, {
        runContext: {},
      });
      expect(answered?.params).toEqual({
        kind: "workflow",
        name: "Error Review",
      });
      expect(answered?.decision).toMatchObject({ route: "check" });
    });

    it("a mistyped name is checked as the nearest published one, and the result says so", async () => {
      const filesOf = published(version, {
        workflow: ["Quarter Close Review", "Vendor Setup"],
      });
      const answered = await createDiagnosisResponder({ filesOf })(
        "the workflow Quarter Colse Review is not visible",
        { runContext: {} },
      );
      expect(
        (answered?.result as DiagnosisResult | undefined)?.namedAs,
      ).toEqual({
        typed: "Quarter Colse Review",
        name: "Quarter Close Review",
        nearest: true,
      });
    });
  });

  describe("the routing matrix: every kind, both versions, twelve phrasings", () => {
    const N = "Ledger Claim Review";
    const KIND_WORD: Record<ContentKind, string> = {
      workflow: "workflow",
      tooltip: "tooltip",
      launcher: "launcher",
      announcement: "announcement",
      validation: "validation",
      checklist: "checklist",
      knowledgeContent: "knowledge content",
    };
    const phrasings = (kind: ContentKind): Array<[string, string?]> => [
      [`the ${KIND_WORD[kind]} ${N} is not showing`],
      [
        `why can't I see ${kind === "workflow" ? "worklfow" : KIND_WORD[kind]} ${N}`,
      ],
      [`I am not able to see ${N}`],
      [`${N} is not working`],
      [`${N} does not open`],
      [`entry point rule for ${N} is not working`],
      [`what is the entry point rule for ${N}`],
      [`what are the display rules of ${N}`],
      [`is ${N} in the Sales segment`, "membership"],
      [`which segments list ${N}`, "itemSegments"],
      [`why is '${N}' missing for me`],
      [`${N.toLowerCase()} not visible`],
    ];
    const rows = (["4.x", "5.x"] as const).flatMap((version) =>
      (Object.keys(KIND_WORD) as ContentKind[]).flatMap((kind) =>
        phrasings(kind).map(
          ([message, lookup]) => [version, kind, message, lookup] as const,
        ),
      ),
    );

    it("holds 168 rows", () => {
      expect(rows).toHaveLength(168);
    });

    it.each(rows)("%s %s: %s", async (version, kind, message, lookup) => {
      const filesOf = published(version, { [kind]: [N] });
      const answered = await createDiagnosisResponder({ filesOf })(message, {
        runContext: { conversationId: `matrix-${version}-${kind}` },
      });
      if (lookup) {
        expect(answered?.toolName).toBe("lookup_content");
        expect(answered?.result).toMatchObject({ question: lookup });
        return;
      }
      expect(answered?.toolName).toBe(RUN_DIAGNOSIS);
      expect(answered?.params).toMatchObject({ kind, name: N });
    });
  });

  describe("what an item's rules are (PR 139 item 2)", () => {
    const N = "Ledger Claim Review";
    const RULE_KINDS = [
      "workflow",
      "launcher",
      "tooltip",
      "announcement",
      "validation",
    ] as const;
    const QUESTIONS = [
      `what is the entry point rule for ${N}`,
      `what are the display rules of ${N}`,
      `what are the visibility conditions for ${N}`,
      `what is the segment rule of ${N}`,
    ];
    const condition = (key: string, value: string) => ({
      type: "condition",
      operator: "eq",
      left: { kind: "var", source: "localStorage", key },
      right: { kind: "literal", value },
    });
    const ok = (name: string, json: unknown) => ({
      name,
      status: "ok" as const,
      json,
    });
    /** One item with a visibility rule and one segment listing it. */
    const withRules = (version: "4.x" | "5.x", kind: ContentKind) => {
      const { file, segmentField } = kindFiles(version, kind);
      const files =
        version === "5.x"
          ? {
              [file]: ok(file, [
                { sourceId: "item-1", name: N, visibilityRuleId: "rule-1" },
              ]),
              "rule.json": ok("rule.json", [
                {
                  id: "rule-1",
                  name: "Finance users",
                  definition: {
                    type: "group",
                    operator: "AND",
                    children: [condition("team", "finance")],
                  },
                },
                {
                  id: "rule-2",
                  name: "Sales role",
                  definition: {
                    type: "group",
                    operator: "AND",
                    children: [condition("authToken", "tok-0123456789abcdef")],
                  },
                },
              ]),
              "segment.json": ok("segment.json", [
                {
                  id: "seg-1",
                  name: "Sales",
                  isActive: true,
                  ruleId: "rule-2",
                  [segmentField as string]: ["item-1"],
                },
              ]),
              ...(kind === "workflow"
                ? {
                    "workflow-item-1.json": ok("workflow-item-1.json", [
                      {
                        order: 1,
                        enableEntryPoint: true,
                        entryPointRuleId: "rule-1",
                      },
                    ]),
                  }
                : {}),
            }
          : {
              [file]: ok(file, [
                { id: 41, name: { en: N }, attachedRule: { id: 9 } },
              ]),
              "rules.json": ok("rules.json", [
                {
                  id: 9,
                  name: "Finance users",
                  ruleContextPool: {
                    customScriptPool: { a: { script: "return isFinance();" } },
                  },
                },
              ]),
              "segments.json": ok("segments.json", [
                {
                  id: 3,
                  name: "Sales",
                  conditions: [
                    [
                      {
                        key: "role",
                        relation: "equals",
                        value: ["sales"],
                        category: "user",
                      },
                    ],
                  ],
                  [segmentField as string]: [41],
                },
              ]),
            };
      return vi.fn(async () => ({
        connection: { ok: true as const },
        observedNames:
          version === "5.x"
            ? ["workflow.json", "segment.json", ...Object.keys(files)]
            : ["flow.json", "segments.json", ...Object.keys(files)],
        files,
      }));
    };

    const cases = (["4.x", "5.x"] as const).flatMap((version) =>
      RULE_KINDS.flatMap((kind) =>
        QUESTIONS.map((question) => [version, kind, question] as const),
      ),
    );

    it.each(
      cases,
    )("%s %s: %s runs the check and lists the rules as published", async (version, kind, question) => {
      const filesOf = withRules(version, kind);
      const answered = await createDiagnosisResponder({ filesOf })(question, {
        runContext: { conversationId: `rules-${version}-${kind}` },
      });
      expect(answered?.toolName).toBe(RUN_DIAGNOSIS);
      expect(answered?.params).toEqual({ kind, name: N });
      const { itemRules } = answered?.result as DiagnosisResult;
      expect(itemRules?.map((r) => [r.role, r.name])).toEqual([
        ["visibility", "Finance users"],
        ["segment", "Sales"],
        ...(version === "5.x" && kind === "workflow"
          ? [["entryPoint", "Finance users"]]
          : []),
      ]);
      if (version === "5.x") {
        // No page values were read here, so nothing is decided, and it says why.
        expect(itemRules?.[0]).toMatchObject({
          result: "unknown",
          why: expect.stringContaining("not read"),
          conditions: [
            {
              type: "localStorage.team",
              operator: "eq",
              value: '"finance"',
              result: "unknown",
            },
          ],
        });
        // The value under a token key is masked, never shown as published.
        expect(JSON.stringify(itemRules)).not.toContain("tok-0123456789abcdef");
      } else {
        expect(itemRules?.[0]).toMatchObject({
          result: "unknown",
          why: expect.stringContaining("closed rules engine"),
          conditions: [{ type: "custom script", value: "(code not shown)" }],
        });
        expect(JSON.stringify(itemRules)).not.toContain("isFinance");
        expect(itemRules?.[1]).toMatchObject({
          result: "unknown",
          why: expect.stringContaining("segment script"),
          conditions: [
            {
              type: "user.role",
              operator: "equals",
              value: expect.stringContaining("sales"),
            },
          ],
        });
      }
      expect(answered?.transcript).toContain(
        'Rule (visibility) "Finance users"',
      );
    });

    it.each([
      "4.x",
      "5.x",
    ] as const)("%s: a name two kinds publish asks which kind first", async (version) => {
      const filesOf = published(version, {
        workflow: [N],
        launcher: [N],
      });
      const asked = await createDiagnosisResponder({ filesOf })(
        `what is the entry point rule for ${N}`,
        { runContext: {} },
      );
      expect(asked?.toolName).toBe(CASE_INTAKE);
      expect((asked?.result as { intake: Intake }).intake.kindChoices).toEqual([
        "workflow",
        "launcher",
      ]);
    });

    it("5.x: each rule's result on this page, true or false, with its conditions'", async () => {
      const filesOf = withRules("5.x", "launcher");
      const ruleResultsOf = vi.fn(async (_context, evidence) => ({
        ...evidence,
        ruleEval: {
          pageUrl: "https://app.example.test/claims",
          results: { "rule-1": true, "rule-2": false },
          traces: {
            "rule-1": [
              {
                source: "localStorage",
                key: "team",
                operator: "eq",
                value: "finance",
                right: "finance",
                result: true,
              },
            ],
            "rule-2": [
              {
                source: "localStorage",
                key: "authToken",
                operator: "eq",
                why: "the page does not allow its storage to be read",
                result: "unknown",
              },
            ],
          },
          names: { "rule-1": "Finance users", "rule-2": "Sales role" },
        },
      }));
      const answered = await createDiagnosisResponder({
        filesOf,
        ruleResultsOf,
        pageUrlOf: async () => "https://app.example.test/claims",
      })(`what are the display rules of ${N}`, { runContext: {} });
      const { itemRules } = answered?.result as DiagnosisResult;
      expect(itemRules?.[0]).toMatchObject({
        result: true,
        conditions: [{ type: "localStorage.team", result: true }],
      });
      expect(itemRules?.[1]).toMatchObject({
        result: false,
        conditions: [
          {
            type: "localStorage.authToken",
            result: "unknown",
            why: "the page does not allow its storage to be read",
          },
        ],
      });
    });

    describe("5.x: a workflow's entry-point rules", () => {
      const ASKED = `what is the entry point rule for ${N} workflow`;
      /** Serves a file only when the responder asks for it by name. */
      const byName = (extra: Record<string, unknown>) => {
        const all = withRules("5.x", "workflow");
        return vi.fn(
          async (_context: unknown, _id: unknown, names: readonly string[]) => {
            const base = await all();
            const files = Object.fromEntries(
              Object.entries({
                ...Object.fromEntries(
                  Object.entries(base.files).filter(
                    ([name]) => !name.startsWith("workflow-"),
                  ),
                ),
                ...extra,
              }).filter(
                ([name]) =>
                  !name.startsWith("workflow-") || names.includes(name),
              ),
            );
            return { ...base, files } as unknown as ClientEvidence;
          },
        );
      };

      it("reads the workflow's own steps file and lists its entry-point rules", async () => {
        const filesOf = byName({
          "workflow-item-1.json": ok("workflow-item-1.json", [
            { order: 1, enableEntryPoint: true, entryPointRuleId: "rule-2" },
            { order: 2, enableEntryPoint: false, entryPointRuleId: "rule-1" },
          ]),
        });
        const answered = await createDiagnosisResponder({ filesOf })(ASKED, {
          runContext: {},
        });
        const { itemRules } = answered?.result as DiagnosisResult;
        expect(itemRules?.filter((r) => r.role === "entryPoint")).toEqual([
          expect.objectContaining({
            name: "Sales role",
            conditions: [
              expect.objectContaining({ type: "localStorage.authToken" }),
            ],
          }),
        ]);
      });

      it("says the entry-point rules are not known when the steps file cannot be read", async () => {
        const filesOf = byName({
          "workflow-item-1.json": {
            name: "workflow-item-1.json",
            status: "http_error",
            httpStatus: 404,
          },
        });
        const answered = await createDiagnosisResponder({ filesOf })(ASKED, {
          runContext: {},
        });
        const { itemRules } = answered?.result as DiagnosisResult;
        expect(itemRules?.filter((r) => r.role === "entryPoint")).toEqual([
          {
            role: "entryPoint",
            name: "workflow-item-1.json",
            result: "unknown",
            why: "the workflow's steps file was not read (http_error), so its entry-point rules are not known",
            conditions: [],
          },
        ]);
      });

      it("reads an empty steps file as a workflow with no entry points, not as a file that was not read", async () => {
        const filesOf = byName({
          "workflow-item-1.json": {
            name: "workflow-item-1.json",
            status: "empty",
            httpStatus: 200,
            json: [],
          },
        });
        const answered = await createDiagnosisResponder({ filesOf })(ASKED, {
          runContext: {},
        });
        const { itemRules } = answered?.result as DiagnosisResult;
        expect(itemRules?.filter((r) => r.role === "entryPoint")).toEqual([]);
      });

      it("says the segment rules are not known when segment.json cannot be read, and that an empty rule.json does not hold the rule", async () => {
        const filesOf = byName({
          "segment.json": {
            name: "segment.json",
            status: "http_error",
            httpStatus: 403,
          },
          "rule.json": {
            name: "rule.json",
            status: "empty",
            httpStatus: 200,
            json: [],
          },
        });
        const answered = await createDiagnosisResponder({ filesOf })(ASKED, {
          runContext: {},
        });
        const { itemRules } = answered?.result as DiagnosisResult;
        expect(itemRules?.find((r) => r.role === "segment")).toEqual({
          role: "segment",
          name: "segment.json",
          result: "unknown",
          why: "segment.json was not read (http_error), so the segments that limit this item and their rules are not known",
          conditions: [],
        });
        expect(itemRules?.find((r) => r.role === "visibility")?.why).toBe(
          "rule.json does not hold this rule",
        );
      });

      it("never takes another workflow's steps file for this one's entry points", async () => {
        const base = withRules("5.x", "workflow");
        const filesOf = vi.fn(async () => {
          const read = await base();
          const { "workflow-item-1.json": _own, ...files } = read.files;
          return {
            ...read,
            files: {
              ...files,
              "workflow-other.json": ok("workflow-other.json", [
                {
                  order: 1,
                  enableEntryPoint: true,
                  entryPointRuleId: "rule-2",
                },
              ]),
            },
          } as unknown as ClientEvidence;
        });
        const answered = await createDiagnosisResponder({ filesOf })(ASKED, {
          runContext: {},
        });
        const { itemRules } = answered?.result as DiagnosisResult;
        expect(
          itemRules?.filter((r) => r.role === "entryPoint").map((r) => r.name),
        ).toEqual(["workflow-item-1.json"]);
      });
    });

    it("answers a question that only asks for the rules as rules, not as a failure to send to support", async () => {
      const filesOf = withRules("5.x", "workflow");
      const asked = await createDiagnosisResponder({ filesOf })(
        `what are the rules present for ${N} workflow?`,
        { runContext: { conversationId: "rules-only" } },
      );
      const answer = asked?.result as DiagnosisResult;
      expect(answer.itemRules?.length).toBe(3);
      expect(answer.rulesAsked).toBe(true);
      expect(answer.verdict.nextCheck).not.toBe("sendSupport");

      const failing = await createDiagnosisResponder({ filesOf })(
        `${N} workflow is not visible, what are its rules?`,
        { runContext: { conversationId: "rules-symptom" } },
      );
      expect((failing?.result as DiagnosisResult).rulesAsked).toBeUndefined();
    });

    it.each([
      "what is an entry point rule?",
      "what are display rules",
      "how do display rules work",
      "How do I add a rule to a launcher?",
      "what is a segment",
    ])("a how-to with no published name stays with the model: %s", async (question) => {
      const filesOf = published("5.x", { launcher: [N] });
      const answered = await createDiagnosisResponder({ filesOf })(question, {
        runContext: {},
      });
      expect(answered?.toolName).not.toBe(RUN_DIAGNOSIS);
      expect(answered?.decision).toMatchObject({ route: "model" });
    });
  });

  describe("ask-first and the name lookup (PR 139 item 3)", () => {
    const ASKED = [
      [
        "workflow",
        "why I am not able to see worklfow error test in sales segment",
      ],
      ["launcher", "entry point rule for Error Test"],
    ] as const;
    const ordered = (version: "4.x" | "5.x", kind: ContentKind) => {
      const order: string[] = [];
      const read = published(version, { [kind]: ["Error Test"] });
      const filesOf = vi.fn(async (...args: Parameters<typeof read>) => {
        order.push("files");
        return read(...args);
      });
      const intakeOf = vi.fn(
        async (
          _context: unknown,
          request: {
            symptoms: readonly SymptomId[];
            given?: unknown;
            recheck?: boolean;
          },
        ): Promise<Intake> => {
          order.push("intake");
          return {
            symptoms: [...request.symptoms],
            groups: [],
            fields: [],
            missing: [],
            openPage: false,
            userCopyStep: false,
            askFirst: true,
            // As the real intake: Run checks or Re-check confirms it.
            ready: request.given !== undefined || request.recheck === true,
          };
        },
      );
      return { order, filesOf, intakeOf };
    };

    describe.each(["4.x", "5.x"] as const)("%s", (version) => {
      it.each(
        ASKED,
      )("ask-first on: the first pass reads no content file; Run checks reads only after its intake (%s)", async (kind, message) => {
        const { order, filesOf, intakeOf } = ordered(version, kind);
        const respond = createDiagnosisResponder({
          filesOf,
          intakeOf,
          askFirstOf: async () => true,
        });
        const runContext = { conversationId: `ask-first-${version}-${kind}` };
        const first = await respond(message, { runContext });
        expect(filesOf).not.toHaveBeenCalled();
        expect(order).toEqual(["intake"]);
        expect(first?.toolName).toBe(CASE_INTAKE);
        const card = first?.result as {
          intake: Intake;
          runCheck: { packId: string; kind?: string; findItem?: boolean };
        };
        expect(card.intake.itemKind).toBe(
          kind === "workflow" ? "workflow" : "undecided",
        );
        expect(card.runCheck.findItem).toBe(true);

        order.length = 0;
        const run = await respond(message, {
          runContext,
          runCheck: { ...card.runCheck, context: {} },
        });
        expect(order[0]).toBe("intake");
        expect(order).toContain("files");
        expect(run?.params).toMatchObject({ kind, name: "Error Test" });

        order.length = 0;
        filesOf.mockClear();
        const again = await respond(message, {
          runContext,
          runCheck: { packId: "content-not-visible", kind, fresh: true },
        });
        expect(order[0]).toBe("intake");
        expect(again?.params).toMatchObject({ kind, name: "Error Test" });
      });

      it("ask-first off: the lookup runs as before, then the intake", async () => {
        const { order, filesOf, intakeOf } = ordered(version, "launcher");
        await createDiagnosisResponder({
          filesOf,
          intakeOf,
          askFirstOf: async () => false,
        })("entry point rule for Error Test", { runContext: {} });
        expect(order[0]).toBe("files");
        expect(order).toContain("intake");
      });

      it.each([
        "why is the page slow today",
        "why does this take so long",
      ])("no Apty subject, no content read: %s", async (message) => {
        const { filesOf, intakeOf } = ordered(version, "workflow");
        const answered = await createDiagnosisResponder({
          filesOf,
          intakeOf,
        })(message, { runContext: {} });
        expect(filesOf).not.toHaveBeenCalled();
        expect(answered?.decision).toMatchObject({ route: "model" });
      });
    });
  });

  it("a closed or cleared case drops its conversation's named items, and only its own (PR 139 item 6a)", async () => {
    const filesOf = published("5.x", { tooltip: ["Code Hint"] });
    const respond = createDiagnosisResponder({ filesOf });
    const message = "why code hint tooltip is not appearing on ledger page?";
    await respond(message, { runContext: { conversationId: "named-a" } });
    await respond(message, { runContext: { conversationId: "named-b" } });
    expect(namedHeldFor("named-a")).toBe(1);
    forgetCase("named-a");
    expect(namedHeldFor("named-a")).toBe(0);
    expect(namedHeldFor("named-b")).toBe(1);
    forgetCase("named-b");
  });

  describe("the known limit of a one-word name", () => {
    it.each([
      "4.x",
      "5.x",
    ] as const)("%s: a one-word name counts only where the wording gives it as the name", async (version) => {
      const filesOf = published(version, { launcher: ["Approve"] });
      const respond = createDiagnosisResponder({ filesOf });
      const inPassing = await respond("I am not able to see Approve", {
        runContext: {},
      });
      expect(inPassing?.params ?? {}).not.toMatchObject({ name: "Approve" });
      const subject = await respond("Approve is not working", {
        runContext: {},
      });
      expect(subject?.params).toEqual({ kind: "launcher", name: "Approve" });
      const quoted = await respond("why is 'Approve' not showing", {
        runContext: {},
      });
      expect(quoted?.params).toEqual({ kind: "launcher", name: "Approve" });
    });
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

  it("shows the card's version in the turn's chip, not 'unknown' (A-11)", async () => {
    const respond = createDiagnosisResponder({
      intakeOf: async () =>
        waiting({
          fields: [
            { field: "version", value: "4.x", from: "given" },
            { field: "tenantId", value: "wMpRW6Wd", from: "given" },
            { field: "contentURL" },
          ],
          missing: ["contentURL"],
          openPage: true,
          pageReason: "no-apty",
        }),
    });
    const answer = await respond("why isn't my Apty widget showing?", {
      runContext: { conversationId: "s-v", tabId: 3 },
    });
    expect(answer?.decision).toMatchObject({
      version: "4.x",
      versionSource: "user",
    });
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

  // Owner review of 42b4cd6c: every export drops the intake's IDs by value.
  it("remembers the intake's IDs, so an export drops them by value", async () => {
    const respond = createDiagnosisResponder({
      intakeOf: async () => waiting(),
    });
    await respond("workflow X is missing from the widget", {
      runContext: { conversationId: "s-k", tabId: 3 },
    });
    try {
      expect(withoutKnownIds(`${TENANT} jane@example.com 5.x`)).toBe(
        "[id] [id] 5.x",
      );
    } finally {
      forgetCaseIds();
    }
  });

  it("passes the card's values on Run checks, and runs the check once ready", async () => {
    const intakeOf = vi.fn(async () => waiting({ ready: true }));
    const respond = createDiagnosisResponder({ intakeOf });
    const given = { tenantId: TENANT };

    const answer = await respond(
      'workflow "Close Books" is missing from the widget',
      {
        runContext: { conversationId: "s-r", tabId: 3 },
        runCheck: {
          packId: "content-not-visible",
          kind: "workflow",
          context: given,
        },
      },
    );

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

  it("withholds a paused rule from the streamed rows, the result and what the model reads", async () => {
    const run = async (disabled: string[]) => {
      setOrgPolicySource({
        read: async () => ({ disabledRules: disabled }),
        watch: () => () => {},
      });
      const answer = await createDiagnosisResponder({
        filesOf: async () => evidenceFrom(capture()),
        intakeOf: async () => ready,
        streamRows: true,
      })("workflow Take a tour is missing from the widget", {
        runContext: { conversationId: `s-paused-${disabled.length}`, tabId: 3 },
      });
      if (!isLocalAnswer(answer) || !answer.progress) {
        throw new Error("expected a streamed answer");
      }
      const rows: ChecklistRow[] = [];
      for await (const row of answer.progress) rows.push(row);
      const final = await answer.final;
      const { verdict, caseRun } = final?.result as DiagnosisResult;
      return {
        rows: rows.filter((row) => row.ruleId === "CNV-03"),
        stated: [...verdict.causes, ...(caseRun?.issues ?? [])].map(
          (cause) => cause.ruleId,
        ),
        transcript: final?.transcript ?? "",
      };
    };
    try {
      const open = await run([]);
      expect(open.stated).toContain("CNV-03");
      expect(open.rows.some((row) => row.status === "fail")).toBe(true);

      const paused = await run(["CNV-03"]);
      expect(paused.stated).not.toContain("CNV-03");
      expect(paused.rows.length).toBeGreaterThan(0);
      for (const row of paused.rows) {
        expect(row.status).toBe("unknown");
        expect(`${row.label} ${row.reason ?? ""}`).toContain(
          "This check is paused; collect:",
        );
      }
      expect(paused.transcript).toContain("This check is paused; collect:");
      expect(paused.transcript).not.toContain("hideFromWidget");
    } finally {
      resetOrgPolicyForTests();
    }
  });

  it("withholds a paused rule from what the page's players add to a widget answer", async () => {
    const run = async (disabledRules: string[]) => {
      setOrgPolicySource({
        read: async () => ({ disabledRules }),
        watch: () => () => {},
      });
      const answer = await createDiagnosisResponder({
        filesOf: async () => evidenceFrom(capture()),
        intakeOf: async () => ({ ...ready, symptoms: ["S-WIDGET"] }),
        page5xOf: async () => ({
          players: [
            { version: "4.x", mode: "injected", tenantId: "tenFour" },
            { version: "5.x", mode: "injected", tenantId: "tenFive" },
          ],
        }),
      })("why isn't my Apty widget showing?", {
        runContext: { conversationId: `w-${disabledRules.length}`, tabId: 3 },
      });
      const { caseRun } = answer?.result as DiagnosisResult;
      return caseRun?.candidates.map((cause) => cause.ruleId) ?? [];
    };
    try {
      expect(await run([])).toContain("LD5-COEX-01");
      expect(await run(["LD5-COEX-01"])).not.toContain("LD5-COEX-01");
    } finally {
      resetOrgPolicyForTests();
    }
  });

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
    // SE flow WP11: a workflow case reports Ask Dapty; the built-in KB gives up here (owner U-2).
    expect(rows.filter((r) => r.id === "ask-dapty").map(status)).toEqual([
      ["ask-dapty", "info", true],
      ["ask-dapty", "info", false],
    ]);
    expect(rows.filter((r) => r.id === "ask-dapty").at(-1)?.label).toBe(
      "Ask Dapty asked: gave up",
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
        filesOf: async (_run, _id, names, options) => {
          // `fresh: false` is served from what the case already read.
          if (options?.fresh !== false) asked.push(...names);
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

    const startRow4x = async (
      symptom: "S-LAUNCH" | "S-STEP",
      message: string,
      conversationId: string,
    ) => {
      const files = capture("content-4x");
      files["flow-18515.json"] = [1, 2, 3].map((id) => ({
        id,
        elementIdentificationType: 4,
        XPath: `//button[@id='s${id}']`,
        stepType: "Attached",
      }));
      const all = evidenceFrom(files);
      const respond = createDiagnosisResponder({
        filesOf: async (_run, _id, names) => ({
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
        }),
        intakeOf: async () => ({ ...fourX, symptoms: [symptom] }),
        page4xOf: async () => ({
          url: "https://crm.example.com/leads/42",
          storedLocale: null,
          persistentFractions: null,
          sessionFractions: null,
          elements: { "1": "absent", "2": "present", "3": "absent" },
        }),
        sleep: async () => {},
      });
      const answer = await respond(message, {
        runContext: { conversationId, tabId: 7 },
      });
      if (!isLocalAnswer(answer) || answer.final)
        throw new Error("expected a settled answer");
      const caseRun = (answer.result as DiagnosisResult).caseRun;
      return {
        row: caseRun?.rows.find((r) => r.ruleId === "FL4-F4-88"),
        issues: caseRun?.issues.map((c) => c.ruleId),
      };
    };

    it("F4-88: a 4.x flow that does not start, played on a page holding only a later step's element, names that step", async () => {
      const { row, issues } = await startRow4x(
        "S-LAUNCH",
        "workflow Create a lead does not start",
        "s-start4x",
      );
      expect(row?.label).toBe(
        "Starts at step 1, whose element is on another page; this page holds step 2",
      );
      expect(issues).toContain("FL4-F4-88");
    });

    it("F4-88 on S-STEP: names the start step when no step is named, and says nothing of it when a later step is", async () => {
      const unnamed = await startRow4x(
        "S-STEP",
        "the Create a lead workflow has a broken step",
        "s-start4x-step",
      );
      expect(unnamed.row?.status).toBe("fail");
      const later = await startRow4x(
        "S-STEP",
        "step 3 of the Create a lead workflow is not showing",
        "s-start4x-step3",
      );
      expect(later.row).toBeUndefined();
      expect(later.issues).not.toContain("FL4-F4-88");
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
    const runWith = async (outcome: AskDaptyOutcome) => {
      const askDaptyOf = vi.fn(async () => outcome);
      const respond = createDiagnosisResponder({
        filesOf: async () => evidenceFrom(capture()),
        intakeOf: async () => ready,
        askDaptyOf,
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
      expect(runs.map((run) => run.result.askDapty?.kind)).toEqual([
        "kb_answer",
        "gave_up",
        "error",
        "not_set_up",
      ]);
    });

    it("adds no KB card and no card state, whatever Ask Dapty answers (owner U-3)", async () => {
      for (const outcome of [
        ...Object.values(OUTCOMES),
        { kind: "web_or_unknown", route: "stream", reply: "See the docs." },
      ] as AskDaptyOutcome[]) {
        const run = await runWith(outcome);
        expect(run.result.askDapty?.kind).toBe(outcome.kind);
        for (const removed of ["card", "cardsUnavailable", "cardsGateOpen"]) {
          expect(run.result.askDapty, outcome.kind).not.toHaveProperty(removed);
        }
      }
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
      const after = await answer.after;
      expect(after).toMatchObject({ askDapty: { kind: "kb_answer" } });
      expect(after?.askDapty).not.toHaveProperty("cardsGateOpen");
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
      let reads = 0;
      const respond = createDiagnosisResponder({
        filesOf: async () => {
          // The first read finds the item, before the checks and Ask Dapty start.
          reads += 1;
          if (reads > 1) await filesHeld;
          return evidenceFrom(capture());
        },
        intakeOf: async () => ready,
        askDaptyOf,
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
      // Owner C11-1: Ask Dapty's text is never kept for a model.
      expect(lastCaseOf("s-dapty")?.askDapty).toEqual({ kind: "kb_answer" });
    });

    it("the widget check says when a 4.x and a 5.x player are both on the page", async () => {
      const respond = createDiagnosisResponder({
        intakeOf: async () => ({ ...ready, symptoms: ["S-WIDGET"] }),
        page5xOf: async () => ({
          players: [
            { version: "5.x", mode: "injected", tenantId: "five" },
            { version: "4.x", mode: "injected", tenantId: "four" },
          ],
        }),
      });
      const answer = await respond("the widget is not visible", {
        runContext: {},
      });
      expect(answer).toMatchObject({
        result: {
          packId: "widget-not-visible",
          caseRun: { candidates: [{ ruleId: "LD5-COEX-01" }] },
        },
        transcript: expect.stringContaining("Possible causes: [LD5-COEX-01]"),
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

  it("a question about a workflow's rules keeps the case's rows but lists no possible causes", async () => {
    const files = (): ClientEvidence => {
      const all = evidenceFrom(capture());
      const rules = all.files["rule.json"];
      return {
        ...all,
        files: {
          ...all.files,
          "application-script.json": {
            name: "application-script.json",
            status: "ok",
            json: [
              {
                id: "s1",
                name: "Tier",
                executeOn: "DOM_CHANGE",
                scriptContent: "return 'gold'",
              },
            ],
          },
          "rule.json": {
            name: "rule.json",
            status: "ok",
            json: [
              ...(Array.isArray(rules?.json) ? rules.json : []),
              {
                id: "r-aug",
                name: "Gold tier",
                definition: {
                  type: "condition",
                  operator: "eq",
                  left: { kind: "var", source: "augmentation", key: "tier" },
                  right: { kind: "literal", value: "gold" },
                },
              },
            ],
          },
        },
      };
    };
    const caseOf = async (question: string) => {
      const respond = createDiagnosisResponder({
        filesOf: async () => files(),
        intakeOf: async () => ({
          ...ready,
          groups: [...ready.groups, "Scripts"],
        }),
      });
      const runContext = { conversationId: question, tabId: 3 };
      let answer = await respond(question, { runContext });
      // The intake card's Run checks sends the question again with its check.
      if (isLocalAnswer(answer) && answer.toolName === CASE_INTAKE) {
        const { runCheck } = answer.result as {
          runCheck: { packId: "content-not-visible"; kind?: ContentKind };
        };
        answer = await respond(question, { runContext, runCheck });
      }
      if (!isLocalAnswer(answer) || answer.final) {
        throw new Error("expected a settled answer");
      }
      return (answer.result as DiagnosisResult).caseRun;
    };

    const failing = await caseOf(
      "workflow Create a lead is missing from the widget",
    );
    expect(failing?.candidates.map((c) => c.ruleId)).toContain("SCR-14");

    const rules = await caseOf("what are the rules of Create a lead workflow?");
    expect(rules?.rows.map((r) => r.ruleId)).toContain("SCR-14");
    expect(rules?.candidates).toEqual([]);
    expect(rules?.status).not.toBe("candidates");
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
      intakeOf: async () =>
        ({ ready: true, symptoms: [], fields: [] }) as Intake,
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
    vi.fn(
      async (
        _run: unknown,
        _id: unknown,
        names: readonly string[],
        _options?: { fresh?: boolean },
      ) => {
        const picked = Object.fromEntries(
          names.flatMap((n) => (n in all ? [[n, all[n]]] : [])),
        );
        const evidence = evidenceFrom(picked as never);
        // Later reads (steps, languages, locales) name no environment here.
        const envScoped = names.includes("workflow.json");
        if (!envScoped) delete evidence.envId;
        return evidence;
      },
    );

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
              brokenHostCause: null,
              shadowMatches: 0,
              closedShadowMatches: 0,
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
      sleep: async () => {},
    });
    const answer = await respond(
      "the 'Take a tour' workflow doesn't open when I click it",
      { runContext: { conversationId: "d3-a5", tabId: 3 } },
    );
    if (!isLocalAnswer(answer)) throw new Error("expected a local answer");
    const result = ((await answer.final) ?? answer).result as DiagnosisResult;
    // Four looks at the start step, then one at each of the 3 steps (LC5-05).
    expect(probe).toHaveBeenCalledTimes(7);
    expect(
      result.verdict.causes.some((c) => c.summary.startsWith("The start step")),
    ).toBe(true);
    expect(result.gates.find((g) => g.ruleId === "LC5-05")?.reason).toBe(
      "noStepHere",
    );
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
              brokenHostCause: null,
              shadowMatches: 0,
              closedShadowMatches: 0,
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
    const reads = filesOf.mock.calls.flatMap(([, , names, options]) =>
      options?.fresh === false ? [] : names,
    );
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

  it("ENV5-01: reads another environment only when the message names it", async () => {
    const otherListOf = vi.fn(async () => []);
    const respond = createDiagnosisResponder({
      filesOf: readsOf(capture() as Record<string, unknown>),
      pageUrlOf: async () => PAGE,
      intakeOf: async () => ready,
      otherListOf,
    });
    const rows = async (said: string, conversationId: string) => {
      const answer = await respond(said, {
        runContext: { conversationId, tabId: 3 },
      });
      if (!isLocalAnswer(answer)) throw new Error("expected a local answer");
      const result = ((await answer.final) ?? answer).result as DiagnosisResult;
      return result.caseRun?.rows.filter((r) => r.ruleId === "ENV5-01") ?? [];
    };
    const problem = "My workflow 'Take a tour' is not visible in the widget";
    expect(await rows(problem, "env-none")).toEqual([]);
    expect(otherListOf).not.toHaveBeenCalled();
    expect(
      await rows(`${problem}, but it is in Production`, "env-named"),
    ).toHaveLength(3);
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

describe("a feature this version names differently, or lacks (owner C15 step 4)", () => {
  const PAGE = "https://uat.crm.example.com/leads/42";
  const intakeFor =
    (version: "4.x" | "5.x", ready = true) =>
    async (_context: unknown, request: { symptoms: readonly SymptomId[] }) =>
      ({
        symptoms: [...request.symptoms],
        groups: [],
        fields: [{ field: "version", value: version, from: "page" }],
        missing: ready ? [] : ["userId"],
        openPage: false,
        userCopyStep: false,
        askFirst: false,
        ready,
      }) as Intake;
  const settledOf = async (answer: unknown) => {
    if (!isLocalAnswer(answer as never)) throw new Error("expected an answer");
    const local = answer as { final?: Promise<{ result: unknown }> };
    return ((await local.final) ?? (answer as { result: unknown }))
      .result as DiagnosisResult;
  };

  it("5.x: onboarding runs the checklist checks and says what 5.x calls it", async () => {
    const intakeOf = vi.fn(intakeFor("5.x"));
    const respond = createDiagnosisResponder({
      filesOf: async () => evidenceFrom(capture()),
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const result = await settledOf(
      await respond("the onboarding task 'Getting started' doesn't show", {
        runContext: { conversationId: "c15-onboard-5x", tabId: 3 },
      }),
    );
    expect(intakeOf).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ symptoms: ["S-CHECKLIST"] }),
    );
    expect(result.subject.kind).toBe("checklist");
    expect(result.caseRun?.symptoms).toEqual(["S-CHECKLIST"]);
    expect(result.caseRun?.versionNotes).toEqual([
      expect.objectContaining({
        kind: "renamed",
        version: "5.x",
        name: "checklists",
      }),
    ]);
    expect(result.verdict.causes.map((c) => c.summary).join(" ")).not.toMatch(
      /workflow/i,
    );
  });

  // Owner P4-Q1 (decision D-15): a clean console proves nothing on either version.
  it.each([
    [
      "5.x",
      "LD5-W5-06",
      "Start-up errors are logged only at debug level, so a clean console doesn't prove the widget started",
    ],
    ["4.x", "LD4-D-15", "A clean console proves nothing for the 4.x player"],
  ] as const)("%s: the logs case says a clean console proves nothing (%s)", async (version, ruleId, label) => {
    const respond = createDiagnosisResponder({
      filesOf: async () =>
        evidenceFrom(capture(version === "4.x" ? "content-4x" : undefined)),
      pageUrlOf: async () => PAGE,
      intakeOf: vi.fn(intakeFor(version)),
      streamRows: true,
    });
    const result = await settledOf(
      await respond("any errors in the console?", {
        runContext: { conversationId: `logs-${version}`, tabId: 3 },
      }),
    );
    expect(result.caseRun?.symptoms).toEqual(["S-LOGS"]);
    const rows = (result as { checklist?: ChecklistRow[] }).checklist ?? [];
    expect(rows.filter((row) => row.ruleId === ruleId)).toEqual([
      expect.objectContaining({ label, status: "unknown" }),
    ]);
  });

  it("4.x: a checklist runs the onboarding checks and says what 4.x calls it", async () => {
    const intakeOf = vi.fn(intakeFor("4.x"));
    const respond = createDiagnosisResponder({
      filesOf: async () => evidenceFrom(capture("content-4x")),
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const result = await settledOf(
      await respond("the checklist 'New starter' isn't showing", {
        runContext: { conversationId: "c15-checklist-4x", tabId: 3 },
      }),
    );
    expect(intakeOf).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ symptoms: ["S-ONBOARD"] }),
    );
    expect(result.subject.kind).toBe("workflow");
    expect(result.caseRun?.symptoms).toEqual(["S-ONBOARD"]);
    expect(result.caseRun?.versionNotes).toEqual([
      expect.objectContaining({
        kind: "renamed",
        version: "4.x",
        name: "onboarding",
      }),
    ]);
  });

  it("4.x: a reminder is not in the version: no checks, no files, no case, no intake card, the closest feature not verified", async () => {
    const filesOf = vi.fn(async () => evidenceFrom(capture("content-4x")));
    const intakeOf = vi.fn(intakeFor("4.x", false));
    const respond = createDiagnosisResponder({
      filesOf,
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const answer = await respond(
      "the reminder for 'Create a lead' never showed",
      { runContext: { conversationId: "c15-remind-4x", tabId: 3 } },
    );
    expect(answer?.toolName).toBe(RUN_DIAGNOSIS);
    expect(answer).not.toHaveProperty("progress");
    const result = await settledOf(answer);
    expect(result.notInVersion).toMatchObject({
      kind: "notInVersion",
      version: "4.x",
      feature: "reminders",
      closest: ["autoTriggerFrequency", "recurringAnnouncements"],
      suggest: "S-AUTO",
    });
    expect(result.verdict).toMatchObject({
      status: "out_of_scope",
      causes: [],
    });
    expect(result.caseRun).toBeUndefined();
    expect(result.checklist).toBeUndefined();
    expect(filesOf).not.toHaveBeenCalled();
    expect(intakeOf).toHaveBeenCalledTimes(1);
    expect((answer as { transcript?: string }).transcript).toContain(
      "Apty 4.x has no reminders. Close 4.x features, each NOT VERIFIED as the same: workflow auto-trigger frequency, then recurring announcements. For a workflow that keeps coming back, ask about it as a workflow that starts by itself.",
    );
  });

  it.each([
    "Dapty is not answering my user",
    "The AI assistant is off",
    'The chat only says "Sorry, I was unable to generate a response"',
  ])("4.x: the widget's Ask Dapty chat is not in the version (%s): the conversation and files are never read, and no close feature is claimed", async (question) => {
    const filesOf = vi.fn(async () => evidenceFrom(capture("content-4x")));
    const daptyOf = vi.fn();
    const daptyFilesOf = vi.fn();
    const intakeOf = vi.fn(intakeFor("4.x", false));
    const respond = createDiagnosisResponder({
      filesOf,
      daptyOf,
      daptyFilesOf,
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const answer = await respond(question, {
      runContext: { conversationId: "parity-dapty-4x", tabId: 3 },
    });
    expect(answer?.toolName).toBe(RUN_DIAGNOSIS);
    const result = await settledOf(answer);
    expect(result.notInVersion).toEqual({
      kind: "notInVersion",
      version: "4.x",
      asked: "S-DAPTY",
      feature: "widgetAiChat",
      closest: [],
    });
    expect(result.verdict).toMatchObject({
      status: "out_of_scope",
      headline:
        "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49).",
      causes: [],
    });
    expect(result.caseRun).toBeUndefined();
    expect(filesOf).not.toHaveBeenCalled();
    expect(daptyOf).not.toHaveBeenCalled();
    expect(daptyFilesOf).not.toHaveBeenCalled();
    expect((answer as { transcript?: string }).transcript).toBe(
      "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49). No check ran.",
    );
  });

  it.each([
    "4.x",
    "5.x",
  ] as const)("%s: feedback on the Agent's own Ask Dapty answer is not routed to the widget's chat (owner P4-Q2)", async (version) => {
    const daptyOf = vi.fn();
    const intakeOf = vi.fn(intakeFor(version));
    const respond = createDiagnosisResponder({
      filesOf: async () => evidenceFrom(capture()),
      daptyOf,
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const answer = await respond("Ask Dapty's answer above was wrong", {
      runContext: { conversationId: `kb-feedback-${version}`, tabId: 3 },
    });
    const result = isLocalAnswer(answer as never)
      ? await settledOf(answer)
      : undefined;
    expect(result?.packId).not.toBe("dapty-conversation");
    expect(result?.notInVersion).toBeUndefined();
    expect(daptyOf).not.toHaveBeenCalled();
    for (const [, request] of intakeOf.mock.calls) {
      expect(request.symptoms).not.toContain("S-DAPTY");
    }
  });

  // Owner P4-Q2: only the widget's chat is missing in 4.x; the Agent's own Ask Dapty runs.
  it("4.x: a workflow case still asks the Agent's own Ask Dapty beside the checks", async () => {
    const askDaptyOf = vi.fn(
      async (): Promise<AskDaptyOutcome> => ({
        kind: "gave_up",
        route: "stream",
      }),
    );
    const respond = createDiagnosisResponder({
      filesOf: async () => evidenceFrom(capture("content-4x")),
      pageUrlOf: async () => PAGE,
      intakeOf: vi.fn(intakeFor("4.x")),
      askDaptyOf,
    });
    const answer = await respond(
      "workflow 'Create a lead' doesn't start automatically",
      { runContext: { conversationId: "parity-kb-4x", tabId: 3 } },
    );
    const result = await settledOf(answer);
    expect(result.notInVersion).toBeUndefined();
    expect(result.caseRun?.version).toBe("4.x");
    expect(askDaptyOf).toHaveBeenCalledWith(
      "4.x",
      "Apty 4.x: workflow 'Create a lead' doesn't start automatically",
      expect.any(AbortSignal),
    );
  });

  it.each([
    ["5.x", "the 'Employee onboarding' workflow doesn't start"],
    ["4.x", "the 'Employee onboarding' workflow doesn't start"],
    ["5.x", "the 'Month-end checklist' workflow doesn't start"],
    ["4.x", "the 'Month-end checklist' workflow doesn't start"],
  ] as const)("%s: a name holding the feature's word does not change the item's type: %s", async (version, message) => {
    const intakeOf = vi.fn(intakeFor(version));
    const respond = createDiagnosisResponder({
      filesOf: async () =>
        evidenceFrom(capture(version === "5.x" ? "content-5x" : "content-4x")),
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const result = await settledOf(
      await respond(message, {
        runContext: { conversationId: `c15-name-${version}`, tabId: 3 },
      }),
    );
    const asked = intakeOf.mock.calls.map(([, request]) => request.symptoms);
    expect(asked.flat()).not.toEqual(expect.arrayContaining(["S-ONBOARD"]));
    expect(asked.flat()).not.toEqual(expect.arrayContaining(["S-CHECKLIST"]));
    expect(asked.flat().some((s) => s === "S-AUTO" || s === "S-LAUNCH")).toBe(
      true,
    );
    expect(result.subject.kind).toBe("workflow");
    expect(result.caseRun?.versionNotes).toBeUndefined();
  });

  it.each([
    ["5.x", "checklist", undefined],
    ["4.x", "workflow", "onboarding"],
  ] as const)("%s: a checklist whose name holds 'workflow' still runs the checklist feature's checks", async (version, kind, name) => {
    const intakeOf = vi.fn(intakeFor(version));
    const respond = createDiagnosisResponder({
      filesOf: async () =>
        evidenceFrom(capture(version === "5.x" ? "content-5x" : "content-4x")),
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const result = await settledOf(
      await respond("the checklist 'Sales workflow basics' isn't showing", {
        runContext: { conversationId: `c15-wfname-${version}`, tabId: 3 },
      }),
    );
    expect(result.subject.kind).toBe(kind);
    expect(result.caseRun?.symptoms).toEqual([
      version === "5.x" ? "S-CHECKLIST" : "S-ONBOARD",
    ]);
    expect(result.caseRun?.versionNotes?.map((n) => n.name)).toEqual(
      name ? [name] : undefined,
    );
  });

  it("a message naming two kinds checks both, though the item is known to be one of them", async () => {
    const respond = createDiagnosisResponder({
      filesOf: async () => evidenceFrom(capture()),
      pageUrlOf: async () => PAGE,
      intakeOf: vi.fn(intakeFor("5.x")),
    });
    const symptomsOf = async (message: string) =>
      (
        await settledOf(
          await respond(message, {
            runContext: { conversationId: `both-${message}`, tabId: 3 },
          }),
        )
      ).caseRun?.symptoms;
    expect(
      await symptomsOf("the 'Owner help' tooltip/launcher isn't showing"),
    ).toEqual(["S-TOOLTIP", "S-LAUNCHER"]);
    expect(await symptomsOf("the 'Owner help' tooltip isn't showing")).toEqual([
      "S-TOOLTIP",
    ]);
    // A kind's word in the name names no second kind.
    expect(
      await symptomsOf("the 'New launcher guide' tooltip isn't showing"),
    ).toEqual(["S-TOOLTIP"]);
  });

  it("5.x: 'the onboarding tasks aren't showing' runs the checklist checks with the note", async () => {
    const intakeOf = vi.fn(intakeFor("5.x"));
    const respond = createDiagnosisResponder({
      filesOf: async () => evidenceFrom(capture()),
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const result = await settledOf(
      await respond("the onboarding tasks aren't showing", {
        runContext: { conversationId: "c15-tasks-5x", tabId: 3 },
      }),
    );
    expect(result.subject.kind).toBe("checklist");
    expect(result.caseRun?.symptoms).toEqual(["S-CHECKLIST"]);
    expect(result.caseRun?.versionNotes).toEqual([
      expect.objectContaining({ kind: "renamed", name: "checklists" }),
    ]);
  });

  it("5.x: a reminder keeps its own checks", async () => {
    const intakeOf = vi.fn(intakeFor("5.x"));
    const respond = createDiagnosisResponder({
      filesOf: async () => evidenceFrom(capture()),
      pageUrlOf: async () => PAGE,
      intakeOf,
    });
    const result = await settledOf(
      await respond("the reminder for 'Create a lead' never showed", {
        runContext: { conversationId: "c15-remind-5x", tabId: 3 },
      }),
    );
    expect(result.notInVersion).toBeUndefined();
    expect(result.caseRun?.symptoms).toEqual(["S-REMIND"]);
    expect(result.caseRun?.versionNotes).toBeUndefined();
  });

  describe("an unquoted message naming two kinds (owner 3b)", () => {
    const AMBIGUOUS = "the Sales workflow basics checklist isn't showing";
    const respondFor = (version: "4.x" | "5.x") => {
      const filesOf = vi.fn(async () =>
        evidenceFrom(capture(version === "5.x" ? "content-5x" : "content-4x")),
      );
      const pageUrlOf = vi.fn(async () => PAGE);
      const intakeOf = vi.fn(intakeFor(version));
      return {
        respond: createDiagnosisResponder({ filesOf, pageUrlOf, intakeOf }),
        filesOf,
        intakeOf,
      };
    };

    it.each([
      "5.x",
      "4.x",
    ] as const)("%s: asks which kind before any intake or file read", async (version) => {
      const { respond, filesOf, intakeOf } = respondFor(version);
      const answer = await respond(AMBIGUOUS, {
        runContext: { conversationId: `3b-ask-${version}`, tabId: 3 },
      });
      expect(answer?.toolName).toBe(CASE_INTAKE);
      const result = (
        answer as {
          result: { intake: Intake; runCheck: { packId: string } };
        }
      ).result;
      expect(result.intake).toMatchObject({
        kindChoices: ["workflow", "checklist"],
        symptoms: [],
        fields: [],
        ready: false,
      });
      expect(result.runCheck).toEqual({ packId: "content-not-visible" });
      expect(intakeOf).not.toHaveBeenCalled();
      expect(filesOf).not.toHaveBeenCalled();
      expect((answer as { transcript?: string }).transcript).toBe(
        "Asks which kind of item it is: workflow or checklist. No file was read.",
      );
    });

    it.each([
      ["5.x", "checklist", "S-CHECKLIST", undefined],
      ["4.x", "workflow", "S-ONBOARD", "onboarding"],
    ] as const)("%s: choosing Checklist runs that version's checklist feature", async (version, kind, symptom, name) => {
      const { respond, intakeOf } = respondFor(version);
      const result = await settledOf(
        await respond(AMBIGUOUS, {
          runContext: { conversationId: `3b-checklist-${version}`, tabId: 3 },
          runCheck: {
            packId: "content-not-visible",
            kind: "checklist",
            context: {},
          },
        }),
      );
      expect(intakeOf.mock.calls[0]?.[1].symptoms).toEqual(["S-CHECKLIST"]);
      expect(result.subject).toMatchObject({ kind });
      expect(result.caseRun?.symptoms).toEqual([symptom]);
      expect(result.caseRun?.versionNotes?.map((n) => n.name)).toEqual(
        name ? [name] : undefined,
      );
    });

    it("5.x: choosing Workflow asks which one, and the pick runs its checks", async () => {
      const { respond, intakeOf } = respondFor("5.x");
      const runContext = { conversationId: "3b-workflow-5x", tabId: 3 };
      const runCheck = { packId: "content-not-visible", kind: "workflow" };
      const asked = await respond(AMBIGUOUS, { runContext, runCheck });
      const [first] = (asked as unknown as { result: WhichItemOutput }).result
        .whichItem.items;
      if (!first) throw new Error("expected an item to pick");
      const answer = await respond(AMBIGUOUS, {
        runContext,
        runCheck: { ...runCheck, item: first },
      });
      expect(answer?.toolName).toBe(RUN_DIAGNOSIS);
      const result = await settledOf(answer);
      expect(result.subject).toMatchObject({
        kind: "workflow",
        name: first.name,
      });
      expect(intakeOf.mock.calls.at(-1)?.[1].symptoms).toEqual(["S-LIST"]);
    });

    it("4.x, ask-first: the IDs card after the choice sends the chosen kind, not the onboarding route's", async () => {
      const intakeOf = vi.fn(intakeFor("4.x", false));
      const respond = createDiagnosisResponder({
        filesOf: async () => evidenceFrom(capture("content-4x")),
        pageUrlOf: async () => PAGE,
        intakeOf,
      });
      const answer = await respond(AMBIGUOUS, {
        runContext: { conversationId: "3b-ids-4x", tabId: 3 },
        runCheck: { packId: "content-not-visible", kind: "checklist" },
      });
      expect(answer?.toolName).toBe(CASE_INTAKE);
      expect(
        (answer as { result: { runCheck: { kind?: string } } }).result.runCheck,
      ).toEqual({ packId: "content-not-visible", kind: "checklist" });
    });

    it("4.x: Re-check reuses the chosen kind, though the card sends the onboarding route's kind", async () => {
      const { respond, intakeOf } = respondFor("4.x");
      const runContext = { conversationId: "3b-recheck-4x", tabId: 3 };
      await settledOf(
        await respond(AMBIGUOUS, {
          runContext,
          runCheck: { packId: "content-not-visible", kind: "checklist" },
        }),
      );
      intakeOf.mockClear();
      const again = await respond(AMBIGUOUS, {
        runContext,
        runCheck: {
          packId: "content-not-visible",
          kind: "workflow",
          fresh: true,
        },
      });
      expect(again?.toolName).toBe(RUN_DIAGNOSIS);
      const result = await settledOf(again);
      expect(intakeOf.mock.calls[0]?.[1].symptoms).toEqual(["S-CHECKLIST"]);
      expect(result.caseRun?.symptoms).toEqual(["S-ONBOARD"]);
      expect(result.caseRun?.versionNotes?.map((n) => n.name)).toEqual([
        "onboarding",
      ]);
    });

    it("the pin is the conversation's: another chat's Re-check of the same words keeps the kind it sends", async () => {
      const { respond, intakeOf } = respondFor("5.x");
      await settledOf(
        await respond(AMBIGUOUS, {
          runContext: { conversationId: "3b-pin-a", tabId: 3 },
          runCheck: { packId: "content-not-visible", kind: "checklist" },
        }),
      );
      intakeOf.mockClear();
      await settledOf(
        await respond(AMBIGUOUS, {
          runContext: { conversationId: "3b-pin-b", tabId: 3 },
          runCheck: {
            packId: "content-not-visible",
            kind: "workflow",
            fresh: true,
          },
        }),
      );
      expect(intakeOf.mock.calls[0]?.[1].symptoms).toEqual(["S-LIST"]);
    });

    it.each([
      [AMBIGUOUS, ["workflow", "checklist"]],
      [
        "the Payroll workflow setup tooltip isn't showing",
        ["workflow", "tooltip"],
      ],
    ] as const)("after a choice, a new two-kind message in the same chat asks again: %s", async (message, kinds) => {
      const { respond } = respondFor("5.x");
      const runContext = { conversationId: "3b-ask-again", tabId: 3 };
      await settledOf(
        await respond(AMBIGUOUS, {
          runContext,
          runCheck: { packId: "content-not-visible", kind: "checklist" },
        }),
      );
      const answer = await respond(message, { runContext });
      expect(answer?.toolName).toBe(CASE_INTAKE);
      expect(
        (answer as { result: { intake: Intake } }).result.intake.kindChoices,
      ).toEqual(kinds);
    });

    it.each([
      ["Employee onboarding workflow doesn't start", ["S-LAUNCH", "S-AUTO"]],
      ["the tooltip on the workflow step isn't showing", ["S-LIST"]],
    ] as const)("%s: one kind, so the question is which item", async (message, symptoms) => {
      const { respond, intakeOf } = respondFor("5.x");
      const answer = await respond(message, {
        runContext: { conversationId: "3b-one-kind", tabId: 3 },
      });
      expect((answer as { result?: unknown }).result).toMatchObject({
        whichItem: { kind: "workflow" },
      });
      expect(intakeOf.mock.calls[0]?.[1].symptoms).toEqual(symptoms);
    });
  });
});
