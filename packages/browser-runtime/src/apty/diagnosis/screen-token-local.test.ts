import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
}));

(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: "bpiondflhhdplemamgggcdajclmoeple" },
  storage: {
    local: {
      get: vi.fn(async (key: string) => ({ [key]: settings.value })),
    },
    onChanged: { addListener: vi.fn() },
  },
};

import { askAiPrompt } from "@apty/agent-core";
import { resetRedactionModeForTests } from "../../runtime/redaction-mode";
import { askDapty } from "../ask-dapty/client";
import { runCase5x } from "../case-run/case-answer";
import { caseSupportText } from "../case-run/support-copy";
import { resourcesFor, served } from "./diagnosis-test-utils";
import { loadEvidenceFrom, type ResourceSource } from "./loader";
import { stepPlayGates } from "./step-play-5x";
import type { DiagnosisResult } from "./types";

const WORKFLOW = {
  id: "wf-1",
  sourceId: "src-1",
  locales: [{ locale: "en", name: "Create a lead" }],
};
const TOKEN_FUNCTION = "(doc) => 'screen-zq8b'";
const FILES = {
  "workflow.json": [WORKFLOW],
  "workflow-src-1.json": [
    {
      id: "s1",
      sourceId: "s1",
      order: 1,
      stepType: "FLOATING",
      advanceOn: ["CLICK_NEXT"],
      element: {
        identificationType: "ELEMENT_PICKER",
        screenToken: "screen-zq8a",
      },
    },
  ],
  "app-data.json": {
    config: { domConfig: { screenTokenFunction: TOKEN_FUNCTION } },
  },
};
const NAMES = Object.keys(FILES);

function source(): ResourceSource {
  const files = served(FILES);
  const resources = resourcesFor(files);
  return {
    listResources: async () => ({ ok: true, resources }),
    getResourceBody: async (requestId) => {
      const index = resources.findIndex((r) => r.requestId === requestId);
      return { found: true, body: files[index]?.body, base64Encoded: false };
    },
  };
}

beforeEach(() => {
  settings.value = { redactionMode: "off", networkBodyCaptureDenyList: [] };
  resetRedactionModeForTests();
});

describe("screen tokens kept for the local check only (owner Q2)", () => {
  it("the loader keeps them beside the redacted JSON, never in it", async () => {
    const evidence = await loadEvidenceFrom(source(), NAMES);
    const appData = evidence.files["app-data.json"];
    const steps = evidence.files["workflow-src-1.json"];
    expect(JSON.stringify([appData?.json, steps?.json])).not.toMatch(
      /screen-zq8/,
    );
    expect(appData?.localOnly).toEqual([
      {
        path: ["config", "domConfig", "screenTokenFunction"],
        value: TOKEN_FUNCTION,
      },
    ]);
    expect(steps?.localOnly).toEqual([
      { path: [0, "element", "screenToken"], value: "screen-zq8a" },
    ]);
  });

  it("ST5-08 decides on them, and no value reaches the case, Copy for support, Ask AI anyway or Ask Dapty", async () => {
    const evidence = await loadEvidenceFrom(source(), NAMES);
    const gates = stepPlayGates(evidence, WORKFLOW, 1);
    const screen = gates.find((g) => g.ruleId === "ST5-08");
    expect(screen).toMatchObject({
      status: "fail",
      reason: "stepScreenConstantOther",
    });

    const checked = {
      packId: "element-not-found",
      cardPageId: "1",
      verifiedOn: "5.x",
      aptyVersion: "5.x",
      subject: { kind: "workflow", matched: [] },
      gates,
      verdict: {
        status: "cause_found",
        headline: screen?.detail ?? "",
        causes: [
          {
            ruleId: "ST5-08",
            cardPageId: "1",
            params: { name: "Step 1" },
            summary: screen?.detail ?? "",
            fix: "Recapture the element.",
            evidence: screen?.evidence ?? [],
          },
        ],
      },
      confidence: "likely",
      files: [],
      notChecked: [],
    } as unknown as DiagnosisResult;
    const question = "Create a lead is stuck on step 1";
    const caseRun = await runCase5x(["S-STEP"], "Create a lead", checked, {
      load: async () => evidence,
      now: 0,
    });
    expect(caseRun.issues.map((c) => c.ruleId)).toContain("ST5-08");

    const daptyBodies: string[] = [];
    await askDapty(
      {
        aiBackendURL: "https://ai.example.test",
        kbTenantId: "kb-t",
        kbApplicationIds: { "5.x": "kb-app" },
        envId: "prod",
        applicationType: "GENERIC",
      },
      "5.x",
      question,
      {
        fetch: async (_url, init) => {
          daptyBodies.push(String(init?.body));
          return new Response("", { status: 500 });
        },
      },
    );
    expect(daptyBodies.length).toBeGreaterThan(0);

    for (const [path, text] of [
      ["case", JSON.stringify(caseRun)],
      ["Copy for support", caseSupportText(caseRun)],
      ["Ask AI anyway", JSON.stringify(askAiPrompt({ question, caseRun }))],
      ["Ask Dapty", daptyBodies.join("\n")],
    ] as const) {
      expect(text, path).not.toMatch(/screen-zq8/);
    }
  });
});
