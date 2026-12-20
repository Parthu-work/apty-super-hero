import { beforeEach, describe, expect, it, vi } from "vitest";

const EXT_ID = "abcdefghijklmnopabcdefghijklmnop";
const AGENT_ID = "bpiondflhhdplemamgggcdajclmoeple";

const mockSendMessage = vi.hoisted(() => vi.fn());
const settings = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
}));

(globalThis as { chrome?: unknown }).chrome = {
  runtime: {
    id: AGENT_ID,
    sendMessage: mockSendMessage,
    lastError: undefined as { message: string } | undefined,
  },
  storage: {
    local: {
      get: vi.fn(async (key: string) => ({ [key]: settings.value })),
    },
    onChanged: { addListener: vi.fn() },
  },
};

import { setOrgPolicySource } from "../../runtime/org-policy";
import { resetRedactionModeForTests } from "../../runtime/redaction-mode";
import { asCall } from "../replay/case-replay";
import { MAX_BODY_CHARS_ACCEPTED } from "../service-worker-diagnostics";
import type { AptyObservedResource } from "../types";
import {
  capture,
  resourcesFor,
  type ServedFile,
  served,
} from "./diagnosis-test-utils";
import { loadClientEvidence, loadEvidenceFrom } from "./loader";
import { publishing4x } from "./publishing-4x";

// These tests cover the Apty Client's record, which the policy must allow (SE flow WP3).
setOrgPolicySource({
  read: async () => ({ aptyClientRecord: "optional" }),
  watch: () => () => {},
});

/** A Client that lists `files` and answers body requests for them. */
function serve(files: ServedFile[], lastError?: string) {
  const resources = resourcesFor(files);
  const bodyRequests: string[] = [];
  mockSendMessage.mockImplementation(
    (
      _id: string,
      message: { type: string; requestId?: string },
      callback: (r: unknown) => void,
    ) => {
      if (lastError) {
        chrome.runtime.lastError = { message: lastError };
        callback(undefined);
        chrome.runtime.lastError = undefined;
        return;
      }
      if (message.type === "apty-debug-agent:list-observed-resources") {
        callback({ resources });
        return;
      }
      if (message.type === "apty-debug-agent:get-resource-body") {
        bodyRequests.push(message.requestId ?? "");
        const index = resources.findIndex(
          (r) => r.requestId === message.requestId,
        );
        const body = files[index]?.body;
        callback(body === undefined ? { found: false } : { found: true, body });
        return;
      }
      callback(undefined);
    },
  );
  return { bodyRequests };
}

const NAMES = ["workflow.json", "segment.json", "app-urls.json"];

beforeEach(() => {
  mockSendMessage.mockReset();
  chrome.runtime.lastError = undefined;
  settings.value = { redactionMode: "strict", networkBodyCaptureDenyList: [] };
  resetRedactionModeForTests();
});

describe("loadClientEvidence", () => {
  it("reads every named file through redaction and keeps the content intact", async () => {
    const files = capture();
    serve(served(files));

    const evidence = await loadClientEvidence(EXT_ID, NAMES);

    expect(evidence.connection).toEqual({ ok: true });
    expect(evidence.envId).toBe("env-0e000000-0000-7000-8000-000000000002");
    expect(evidence.tenantId).toMatch(/^tenant-/);
    expect(evidence.files["workflow.json"]?.status).toBe("ok");
    expect(evidence.files["workflow.json"]?.json).toEqual(
      files["workflow.json"],
    );
    expect(evidence.files["segment.json"]?.json).toEqual(files["segment.json"]);
    expect(evidence.observedNames).toContain("rule.json");
    expect(mockSendMessage.mock.calls.every((c) => c[0] === EXT_ID)).toBe(true);
  });

  it("names a file the Client did not report", async () => {
    serve([{ name: "segment.json", body: "[]" }]);

    const evidence = await loadClientEvidence(EXT_ID, NAMES);

    expect(evidence.files["workflow.json"]).toEqual({
      name: "workflow.json",
      status: "not_observed",
    });
    expect(evidence.files["segment.json"]?.status).toBe("empty");
  });

  it("reports an HTTP error, a failed request and a body that is not JSON", async () => {
    serve([
      { name: "workflow.json", body: '{"error":"Forbidden"}', status: 403 },
      { name: "segment.json", failed: true },
      { name: "app-urls.json", body: "<html>gateway</html>" },
    ]);

    const evidence = await loadClientEvidence(EXT_ID, NAMES);

    expect(evidence.files["workflow.json"]).toMatchObject({
      status: "http_error",
      httpStatus: 403,
    });
    expect(evidence.files["segment.json"]).toMatchObject({
      status: "failed",
      detail: "net::ERR_FAILED",
    });
    expect(evidence.files["app-urls.json"]?.status).toBe("unparsable");
  });

  it("reports an HTTP error whose body is an HTML or XML error page as the HTTP error, not as a body that is not JSON", async () => {
    serve([
      {
        name: "workflow.json",
        body: "<?xml version='1.0'?><Error><Code>AccessDenied</Code></Error>",
        status: 403,
      },
      { name: "segment.json", body: "<html>Not Found</html>", status: 404 },
    ]);

    const evidence = await loadClientEvidence(EXT_ID, NAMES);

    expect(evidence.files["workflow.json"]).toMatchObject({
      status: "http_error",
      httpStatus: 403,
    });
    expect(evidence.files["segment.json"]).toMatchObject({
      status: "http_error",
      httpStatus: 404,
    });
  });

  it("never asks the Client for a body on the deny list, by path or by host", async () => {
    settings.value = {
      redactionMode: "strict",
      networkBodyCaptureDenyList: ["/workflow.json"],
    };
    resetRedactionModeForTests();
    const { bodyRequests } = serve(served(capture()));

    const byPath = await loadClientEvidence(EXT_ID, ["workflow.json"]);
    expect(byPath.files["workflow.json"]).toMatchObject({
      status: "body_denied",
      detail: "/workflow.json",
    });
    expect(bodyRequests).toEqual([]);

    settings.value = {
      redactionMode: "strict",
      networkBodyCaptureDenyList: ["apty.example"],
    };
    resetRedactionModeForTests();
    const byHost = await loadClientEvidence(EXT_ID, NAMES);
    expect(
      Object.values(byHost.files).map((f) => [f.status, f.detail]),
    ).toEqual([
      ["body_denied", "apty.example"],
      ["body_denied", "apty.example"],
      ["body_denied", "apty.example"],
    ]);
  });

  it("reports a body the Client did not keep, such as one over its size limit", async () => {
    const big = JSON.stringify([{ pad: "x".repeat(MAX_BODY_CHARS_ACCEPTED) }]);
    serve([{ name: "workflow.json", body: big }]);

    const evidence = await loadClientEvidence(EXT_ID, ["workflow.json"]);

    expect(evidence.files["workflow.json"]?.status).toBe("body_unavailable");
  });

  it("falls back to an older call of the file when the newest has no body", async () => {
    const files = capture();
    serve([
      { name: "workflow.json", body: JSON.stringify(files["workflow.json"]) },
      { name: "workflow.json" },
    ]);

    const evidence = await loadClientEvidence(EXT_ID, ["workflow.json"]);

    expect(evidence.files["workflow.json"]?.status).toBe("ok");
  });

  it("says why the Client could not be reached", async () => {
    serve([], "Could not establish connection. Receiving end does not exist.");

    const evidence = await loadClientEvidence(EXT_ID, NAMES);

    expect(evidence.connection.ok).toBe(false);
    expect(evidence.files).toEqual({});
  });

  it("says when no Client is configured", async () => {
    const evidence = await loadClientEvidence(undefined, NAMES);

    expect(evidence.connection).toEqual({
      ok: false,
      failure: "not_configured",
      message: "No Apty Client extension ID is saved.",
    });
    expect(mockSendMessage).not.toHaveBeenCalled();
  });
});

describe("loadEvidenceFrom and the content host's not-found page", () => {
  it("reads a 200 whose body is the CloudFront not-found page as a 404, not as a published file", async () => {
    const url = "https://client.apty.example/tenant-t/app-a/env-e/tooltip.json";
    const evidence = await loadEvidenceFrom(
      {
        listResources: async () => ({
          ok: true,
          resources: [
            {
              requestId: "1",
              url,
              method: "GET",
              status: 200,
              timestamp: 1,
              hasBody: true,
            },
          ],
        }),
        getResourceBody: async () => ({
          found: true,
          body: JSON.stringify({ message: "No data found", status: 404 }),
          base64Encoded: false,
        }),
      },
      ["tooltip.json"],
    );
    expect(evidence.files["tooltip.json"]).toEqual({
      name: "tooltip.json",
      status: "http_error",
      httpStatus: 404,
    });
  });
});

describe("owner push 3e: a feature-flag.json the 4.x player cannot load either", () => {
  const CDN4 = "https://cdn.apty.io";
  const path = "tenant-yA87eWGa/feature-flag.json";
  const one = (resource: AptyObservedResource, body?: string) => ({
    listResources: async () => ({ ok: true as const, resources: [resource] }),
    getResourceBody: async () =>
      body === undefined
        ? { found: false as const, reason: "none" as const }
        : { found: true as const, body, base64Encoded: false },
  });

  it("the 5.x-style 200 not-found body is HTTP 404: the player spreads it over its defaults, so publishing is off", async () => {
    const evidence = await loadEvidenceFrom(
      one(
        {
          requestId: "1",
          url: `${CDN4}/${path}`,
          method: "GET",
          status: 200,
          timestamp: 1,
          hasBody: true,
        },
        JSON.stringify({ status: 404, message: "Not Found" }),
      ),
      ["feature-flag.json"],
    );
    expect(evidence.files["feature-flag.json"]).toMatchObject({
      status: "http_error",
      httpStatus: 404,
    });
    expect(publishing4x(evidence)).toBe("off");
  });

  it("a replayed body that is not JSON carries notJson to the loaded file; a network failure does not", async () => {
    const replayed = (failure: "unparsable" | "network", detail: string) =>
      asCall(
        {
          ok: false,
          file: "feature-flag.json",
          path,
          failure,
          httpStatus: failure === "unparsable" ? 200 : undefined,
          detail,
        },
        CDN4,
        0,
        1,
      )?.resource as AptyObservedResource;
    const notJson = await loadEvidenceFrom(
      one(replayed("unparsable", "The body is not JSON.")),
      ["feature-flag.json"],
    );
    expect(notJson.files["feature-flag.json"]).toMatchObject({
      status: "failed",
      notJson: true,
      detail: "The body is not JSON.",
    });
    expect(publishing4x(notJson)).toBe("off");
    const network = await loadEvidenceFrom(
      one(replayed("network", "Failed to fetch")),
      ["feature-flag.json"],
    );
    expect(network.files["feature-flag.json"]?.status).toBe("failed");
    expect(network.files["feature-flag.json"]?.notJson).toBeUndefined();
    expect(publishing4x(network)).toBe("unknown");
  });

  it.each([
    ["too_large", "The file is over 5242880 bytes, the limit for one file."],
    [
      "case_too_large",
      "This case has read over 26214400 bytes of Apty content, the limit for one case.",
    ],
  ] as const)("a replayed file the Agent did not read (%s) is not read, with why; the request did not fail (live case 2)", async (failure, detail) => {
    const resource = asCall(
      { ok: false, file: "feature-flag.json", path, failure, detail },
      CDN4,
      0,
      1,
    )?.resource as AptyObservedResource;
    const evidence = await loadEvidenceFrom(one(resource), [
      "feature-flag.json",
    ]);
    expect(evidence.files["feature-flag.json"]).toMatchObject({
      status: "not_read",
      detail,
    });
    expect(publishing4x(evidence)).toBe("unknown");
  });
});

describe("loadEvidenceFrom and root files (AUDIT-CORRECTIONS B2)", () => {
  const call = (requestId: string, url: string) => ({
    requestId,
    url,
    method: "GET",
    status: 200,
    timestamp: Number(requestId),
    hasBody: true,
  });
  const source = (urls: string[]) => ({
    listResources: async () => ({
      ok: true as const,
      resources: urls.map((url, i) => call(String(i + 1), url)),
    }),
    getResourceBody: async (requestId: string) => ({
      found: true as const,
      body: JSON.stringify({ from: requestId }),
      base64Encoded: false,
    }),
  });

  it("names a root call by its path from the content root, and a tenant file of the same last name only by that name", async () => {
    const evidence = await loadEvidenceFrom(
      source([
        "https://cdn.apty.example/tenant-t/app-a/env-e/en.json",
        "https://cdn.apty.example/locales/en.json?timestamp=5.2.4",
        "https://cdn.apty.example/themes/default-themes.json",
      ]),
      ["locales/en.json", "themes/default-themes.json", "en.json"],
    );
    expect(evidence.files["locales/en.json"]).toMatchObject({
      status: "ok",
      json: { from: "2" },
    });
    expect(evidence.files["themes/default-themes.json"]).toMatchObject({
      status: "ok",
      json: { from: "3" },
    });
    expect(evidence.files["en.json"]).toMatchObject({
      status: "ok",
      json: { from: "1" },
    });
  });

  it("does not take a tenant-scoped locales path for the root file", async () => {
    const evidence = await loadEvidenceFrom(
      source(["https://cdn.apty.example/tenant-t/locales/en.json"]),
      ["locales/en.json"],
    );
    expect(evidence.files["locales/en.json"]?.status).toBe("not_observed");
  });
});
