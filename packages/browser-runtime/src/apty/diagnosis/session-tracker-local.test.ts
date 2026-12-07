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
import { runCase4x } from "../case-run/case-answer";
import { caseSupportText } from "../case-run/support-copy";
import {
  capture,
  evidenceFrom,
  resourcesFor,
  served,
} from "./diagnosis-test-utils";
import { loadEvidenceFrom, type ResourceSource } from "./loader";

const MARKER = "tracker-zq8c";
const FLAGS = {
  widgetSessionTracker: { key: "widgetSessionTracker", note: MARKER },
  customTabOrder: { key: "customTabOrder", status: true },
  clientVersion: "4.16.0",
};

function source(): ResourceSource {
  const files = served({ "feature-flag.json": FLAGS });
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

describe("the 4.x session tracker flag kept for the local D-41 check only (owner A3)", () => {
  it("the loader keeps it beside the redacted JSON, never in it", async () => {
    const evidence = await loadEvidenceFrom(source(), ["feature-flag.json"]);
    const flags = evidence.files["feature-flag.json"];
    expect(JSON.stringify(flags?.json)).not.toContain(MARKER);
    expect(flags?.localOnly).toEqual([
      {
        path: ["widgetSessionTracker"],
        value: JSON.stringify(FLAGS.widgetSessionTracker),
        json: true,
      },
    ]);
  });

  it("D-41 sees it, and its value reaches neither the case, Copy for support, Ask AI anyway nor Ask Dapty", async () => {
    const loaded = (await loadEvidenceFrom(source(), ["feature-flag.json"]))
      .files["feature-flag.json"];
    const files = capture("content-4x");
    files["langs.json"] = [{ id: 1, code: "en", default: true }];
    const all = evidenceFrom(files);
    const question = "The flow 'Close a deal' is not in the widget";
    const caseRun = await runCase4x(["S-LIST"], "Close a deal", {
      load: async (names) => ({
        ...all,
        files: Object.fromEntries(
          names.map((n) => [
            n,
            n === "feature-flag.json" && loaded
              ? loaded
              : (all.files[n] ?? {
                  name: n,
                  status: "http_error",
                  httpStatus: 404,
                }),
          ]),
        ),
      }),
      readPage: async () => ({
        url: "https://crm.example.com/leads/42",
        htmlLang: "en",
        storedLocale: null,
        persistentFractions: null,
        sessionFractions: null,
        baseTagPresent: true,
        elements: {},
      }),
      pageUrl: "https://crm.example.com/leads/42",
      now: 0,
    });
    const d41 = caseRun.issues.find((c) => c.ruleId === "LD4-D-41");
    expect(d41?.evidence).toContain(
      "feature-flag.json: widgetSessionTracker has no status",
    );

    const daptyBodies: string[] = [];
    await askDapty(
      {
        aiBackendURL: "https://ai.example.test",
        kbTenantId: "kb-t",
        kbApplicationIds: { "4.x": "kb-app" },
        envId: "prod",
        applicationType: "GENERIC",
      },
      "4.x",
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
      expect(text, path).not.toContain(MARKER);
    }
  });
});
