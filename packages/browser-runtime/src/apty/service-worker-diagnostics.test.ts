import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setOrgPolicySource } from "../runtime/org-policy";
import {
  ConfiguredServiceWorkerDiagnosticsProvider,
  NotConfiguredServiceWorkerDiagnosticsProvider,
} from "./service-worker-diagnostics";

// These tests cover the Apty Client's record, which the policy must allow (SE flow WP3).
setOrgPolicySource({
  read: async () => ({ aptyClientRecord: "optional" }),
  watch: () => () => {},
});

const mockSendMessage = vi.fn();

(global as any).chrome = {
  runtime: {
    sendMessage: mockSendMessage,
    lastError: undefined as { message: string } | undefined,
  },
};

function respondWith(response: unknown) {
  mockSendMessage.mockImplementation(
    (
      _extensionId: string,
      _message: unknown,
      callback: (response: unknown) => void,
    ) => {
      callback(response);
    },
  );
}

function respondWithLastError(message = "Could not establish connection") {
  mockSendMessage.mockImplementation(
    (
      _extensionId: string,
      _message: unknown,
      callback: (response: unknown) => void,
    ) => {
      (global as any).chrome.runtime.lastError = { message };
      callback(undefined);
      (global as any).chrome.runtime.lastError = undefined;
    },
  );
}

function neverRespond() {
  mockSendMessage.mockImplementation(() => {
    // callback never invoked — simulates a hung/unresponsive extension
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  mockSendMessage.mockReset();
  (global as any).chrome.runtime.lastError = undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("NotConfiguredServiceWorkerDiagnosticsProvider", () => {
  it("reports not_configured status and no logs/resources", async () => {
    const provider = new NotConfiguredServiceWorkerDiagnosticsProvider();
    await expect(provider.getStatus()).resolves.toEqual({
      status: "not_configured",
    });
    await expect(provider.getLogs()).resolves.toEqual([]);
    const resources = await provider.listResources();
    expect(resources.ok).toBe(false);
    expect(resources.resources).toEqual([]);
    await expect(provider.getResourceBody("req-1")).resolves.toEqual({
      found: false,
    });
  });
});

describe("ConfiguredServiceWorkerDiagnosticsProvider — extension messaging", () => {
  it("returns not_configured when neither extensionId nor endpoint is set", async () => {
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({});
    await expect(provider.getStatus()).resolves.toEqual({
      status: "not_configured",
    });
    await expect(provider.getLogs()).resolves.toEqual([]);
  });

  it("returns ok status with a valid response", async () => {
    respondWith({ running: true, lastActivity: 1700000000000 });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    await expect(provider.getStatus()).resolves.toEqual({
      status: "ok",
      running: true,
      lastActivity: 1700000000000,
    });
    expect(mockSendMessage).toHaveBeenCalledWith(
      "widget-ext-id",
      { type: "apty-debug-agent:get-service-worker-status" },
      expect.any(Function),
    );
  });

  it("reports a missing receiver as not allow-listed, with the fix", async () => {
    respondWithLastError();
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    const result = await provider.getStatus();

    expect(result).toMatchObject({
      status: "unavailable",
      peerFailure: "no_receiver",
    });
    expect(result.error).toMatch(/externally_connectable/);
    expect(result.error).toMatch(/Could not establish connection/);
  });

  it("reports Chrome's 'message port closed' as a missing bridge, without retrying", async () => {
    respondWithLastError(
      "The message port closed before a response was received.",
    );
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    const result = await provider.getStatus();

    expect(result).toMatchObject({ peerFailure: "no_response" });
    expect(result.error).toMatch(/does not implement/);
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
  });

  it("reports a handler that answers nothing as a missing bridge, without retrying", async () => {
    respondWith(undefined);
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    const result = await provider.getStatus();

    expect(result).toMatchObject({ peerFailure: "no_response" });
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
  });

  it("reports a timeout after one retry when the target never responds", async () => {
    neverRespond();
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    const statusPromise = provider.getStatus();
    await vi.advanceTimersByTimeAsync(13100);
    await expect(statusPromise).resolves.toMatchObject({
      status: "unavailable",
      peerFailure: "timeout",
    });
    expect(mockSendMessage).toHaveBeenCalledTimes(2);
  });

  it("returns an error status for a malformed status response, without throwing", async () => {
    respondWith({ running: "yes" }); // wrong type
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    const result = await provider.getStatus();
    expect(result.status).toBe("error");
    expect(result.error).toBeTruthy();
  });

  it("returns and redacts valid logs", async () => {
    respondWith({
      logs: [
        { level: "error", message: "token=abc123secret", timestamp: 1 },
        { level: "log", message: "widget initialized", timestamp: 2 },
      ],
    });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    const logs = await provider.getLogs();
    expect(logs).toEqual([
      { level: "error", message: "token=<REDACTED>", timestamp: 1 },
      { level: "log", message: "widget initialized", timestamp: 2 },
    ]);
  });

  it("returns an empty array for a malformed logs response rather than throwing", async () => {
    respondWith({ logs: [{ level: "error", message: 12345 }] }); // message not a string, timestamp missing
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    await expect(provider.getLogs()).resolves.toEqual([]);
  });

  it("rejects an oversized logs array as a defensive bound", async () => {
    const oversized = Array.from({ length: 2001 }, (_, i) => ({
      level: "log" as const,
      message: "x",
      timestamp: i,
    }));
    respondWith({ logs: oversized });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    await expect(provider.getLogs()).resolves.toEqual([]);
  });

  it("returns an empty array when the target extension never responds", async () => {
    neverRespond();
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
    });

    const logsPromise = provider.getLogs();
    await vi.advanceTimersByTimeAsync(13100);
    await expect(logsPromise).resolves.toEqual([]);
  });

  describe("listResources", () => {
    it("returns not-ok with no extensionId configured", async () => {
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({});
      const result = await provider.listResources();
      expect(result.ok).toBe(false);
      expect(result.resources).toEqual([]);
    });

    it("returns the resources the Apty Client reports", async () => {
      respondWith({
        resources: [
          {
            requestId: "req-1",
            url: "https://cdn.apty.io/segments.json",
            method: "GET",
            status: 200,
            mimeType: "application/json",
            timestamp: 111,
          },
        ],
      });
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });

      const result = await provider.listResources();
      expect(result.ok).toBe(true);
      expect(result.resources).toHaveLength(1);
      expect(result.resources[0]?.requestId).toBe("req-1");
      expect(mockSendMessage).toHaveBeenCalledWith(
        "client-ext-id",
        { type: "apty-debug-agent:list-observed-resources" },
        expect.any(Function),
      );
    });

    it("passes a chat call's request body on only when asked to", async () => {
      const chatCall = {
        requestId: "req-2",
        url: "https://ai.apty.io/ai-service/api/v1/ai/t1/widget/chat",
        method: "POST",
        status: 200,
        timestamp: 222,
        requestBody: '{"message":"How do I add a vendor?"}',
      };
      respondWith({ resources: [chatCall] });
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });

      const plain = await provider.listResources();
      const withBodies = await provider.listResources({
        includeRequestBodies: true,
      });

      expect(plain.resources[0]).not.toHaveProperty("requestBody");
      expect(withBodies.resources[0]?.requestBody).toBe(chatCall.requestBody);
    });

    it("reports not ok when the extension never responds", async () => {
      neverRespond();
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });

      const resultPromise = provider.listResources();
      await vi.advanceTimersByTimeAsync(13100);
      const result = await resultPromise;
      expect(result.ok).toBe(false);
      expect(result.error).toBeTruthy();
    });

    it("reports not ok for a malformed response rather than throwing", async () => {
      respondWith({ resources: [{ requestId: "req-1" }] }); // missing required fields
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });

      const result = await provider.listResources();
      expect(result.ok).toBe(false);
    });

    const calls = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        requestId: `req-${i}`,
        url: `https://cdn.apty.io/${i}.json`,
        method: "GET",
        timestamp: i,
      }));

    it("reads a list longer than it keeps, and keeps the newest 1000 (the last ones)", async () => {
      respondWith({ resources: calls(1500) });
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });

      const result = await provider.listResources();
      expect(result.ok).toBe(true);
      expect(result.resources).toHaveLength(1000);
      expect(result.resources[0]?.requestId).toBe("req-500");
      expect(result.resources.at(-1)?.requestId).toBe("req-1499");
    });

    it("accepts up to 5000 and names a longer list malformed", async () => {
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });
      respondWith({ resources: calls(5000) });
      expect(await provider.listResources()).toMatchObject({ ok: true });

      respondWith({ resources: calls(5001) });
      expect(await provider.listResources()).toMatchObject({
        ok: false,
        failure: "malformed_response",
      });
    });
  });

  describe("getResourceBody", () => {
    it("returns not found with no extensionId configured", async () => {
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({});
      await expect(provider.getResourceBody("req-1")).resolves.toEqual({
        found: false,
      });
    });

    // Redaction happens once the body is decoded, in readResourceBody (its
    // only caller): see client-network-calls.test.ts and
    // too-large-to-redact.test.ts.
    it("returns the body as received, for readResourceBody to decode and redact", async () => {
      const body = JSON.stringify({ token: "abc123secret", ok: true });
      respondWith({ found: true, body, base64Encoded: false });
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });

      const result = await provider.getResourceBody("req-1");
      expect(result).toEqual({ found: true, body, base64Encoded: false });
      expect(mockSendMessage).toHaveBeenCalledWith(
        "client-ext-id",
        { type: "apty-debug-agent:get-resource-body", requestId: "req-1" },
        expect.any(Function),
      );
    });

    it("returns not found when the extension reports the resource wasn't found", async () => {
      respondWith({ found: false });
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });

      await expect(provider.getResourceBody("req-1")).resolves.toEqual({
        found: false,
      });
    });

    it("returns not found when the extension never responds", async () => {
      neverRespond();
      const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
        extensionId: "client-ext-id",
      });

      const resultPromise = provider.getResourceBody("req-1");
      await vi.advanceTimersByTimeAsync(13100);
      await expect(resultPromise).resolves.toEqual({ found: false });
    });
  });
});

describe("ConfiguredServiceWorkerDiagnosticsProvider — HTTP diagnostic endpoint", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    (global as any).fetch = fetchMock;
  });

  it("returns ok status from a valid HTTP response", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ running: true, lastActivity: 42 }),
    });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      diagnosticEndpoint: "https://apty.example/diagnostics",
    });

    await expect(provider.getStatus()).resolves.toEqual({
      status: "ok",
      running: true,
      lastActivity: 42,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://apty.example/diagnostics/status",
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("returns unavailable when the endpoint responds with a non-ok status", async () => {
    fetchMock.mockResolvedValue({ ok: false });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      diagnosticEndpoint: "https://apty.example/diagnostics",
    });

    await expect(provider.getStatus()).resolves.toEqual({
      status: "unavailable",
    });
  });

  it("returns unavailable when the fetch itself fails (network error)", async () => {
    fetchMock.mockRejectedValue(new Error("network error"));
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      diagnosticEndpoint: "https://apty.example/diagnostics",
    });

    await expect(provider.getStatus()).resolves.toEqual({
      status: "unavailable",
    });
  });

  it("returns an error status when the endpoint returns invalid JSON", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      diagnosticEndpoint: "https://apty.example/diagnostics",
    });

    const result = await provider.getStatus();
    expect(result.status).toBe("error");
  });

  it("returns and redacts logs from the HTTP endpoint", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        logs: [{ level: "warn", message: "password=hunter2", timestamp: 5 }],
      }),
    });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      diagnosticEndpoint: "https://apty.example/diagnostics",
    });

    await expect(provider.getLogs()).resolves.toEqual([
      { level: "warn", message: "password=<REDACTED>", timestamp: 5 },
    ]);
  });

  it("prefers extension messaging over the HTTP endpoint when both are configured", async () => {
    respondWith({ running: true, lastActivity: 1 });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "widget-ext-id",
      diagnosticEndpoint: "https://apty.example/diagnostics",
    });

    await provider.getStatus();
    expect(mockSendMessage).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("readWidgetChat", () => {
  const chats = [
    {
      chatId: "c-1",
      name: "Vendors",
      turns: [
        { role: "user", text: "How do I add a vendor?" },
        {
          role: "assistant",
          text: "Use the workflow below.",
          suggestions: [
            { id: "wf-1", name: "Create vendor", type: "workflow" },
          ],
        },
      ],
    },
  ];

  it("returns the Widget's chats as the Client reports them", async () => {
    respondWith({ ok: true, chats });
    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "client-ext-id",
    });

    await expect(provider.readWidgetChat()).resolves.toEqual({
      ok: true,
      chats,
    });
    expect(mockSendMessage).toHaveBeenCalledWith(
      "client-ext-id",
      { type: "apty-debug-agent:get-widget-chat" },
      expect.any(Function),
    );
  });

  it("names why it could not read them", async () => {
    await expect(
      new NotConfiguredServiceWorkerDiagnosticsProvider().readWidgetChat(),
    ).resolves.toMatchObject({ ok: false, failure: "not_configured" });
    await expect(
      new ConfiguredServiceWorkerDiagnosticsProvider({}).readWidgetChat(),
    ).resolves.toMatchObject({ ok: false, failure: "not_configured" });

    const provider = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: "client-ext-id",
    });
    respondWithLastError();
    await expect(provider.readWidgetChat()).resolves.toMatchObject({
      ok: false,
      failure: "no_receiver",
      message: expect.any(String),
    });

    respondWith({
      ok: true,
      chats: [{ chatId: "c-1", name: "x", turns: [{ role: "bot", text: "" }] }],
    });
    await expect(provider.readWidgetChat()).resolves.toMatchObject({
      ok: false,
      failure: "malformed_response",
    });
  });
});

describe("the Client record setting (SE flow WP3)", () => {
  const ID = "abcdefghijklmnopabcdefghijklmnop";

  it("sends the Client nothing when the record is off, and says why", async () => {
    respondWith({ running: true, lastActivity: 1 });
    const client = new ConfiguredServiceWorkerDiagnosticsProvider({
      extensionId: ID,
      diagnosticEndpoint: "http://127.0.0.1:9",
      clientRecord: async () => "off",
    });

    expect(await client.getStatus()).toMatchObject({
      status: "unavailable",
      peerFailure: "record_off",
    });
    expect(await client.getLogs()).toEqual([]);
    expect(await client.readLogs()).toMatchObject({ failure: "record_off" });
    expect(await client.listResources()).toMatchObject({
      ok: false,
      failure: "record_off",
    });
    expect(await client.readWidgetChat()).toMatchObject({
      failure: "record_off",
    });
    expect(await client.getResourceBody("r1")).toEqual({ found: false });
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("is off when the policy names nothing, and never gates Apty Studio", async () => {
    respondWith({ running: true, lastActivity: 1 });
    setOrgPolicySource({ read: async () => ({}), watch: () => () => {} });
    try {
      expect(
        await new ConfiguredServiceWorkerDiagnosticsProvider({
          extensionId: ID,
        }).getStatus(),
      ).toMatchObject({ peerFailure: "record_off" });
      expect(mockSendMessage).not.toHaveBeenCalled();

      expect(
        await new ConfiguredServiceWorkerDiagnosticsProvider({
          extensionId: ID,
          peer: "studio",
        }).getStatus(),
      ).toMatchObject({ status: "ok" });
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
    } finally {
      setOrgPolicySource({
        read: async () => ({ aptyClientRecord: "optional" }),
        watch: () => () => {},
      });
    }
  });
});
