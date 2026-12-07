/** KB-RAG K22 S6 (D-SEC5): the MCP bridge under the organization policy. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../tools/index.js", () => ({ allBrowserTools: [] }));
vi.mock("../apty/evidence-store.js", () => ({
  evidenceRestored: Promise.resolve(),
}));
vi.mock("../apty/investigation-session.js", () => ({
  investigationsRestored: Promise.resolve(),
}));

import {
  resetOrgPolicyForTests,
  setOrgPolicySource,
} from "../runtime/org-policy";
import {
  MCP_BRIDGE_NOT_ALLOWED,
  resultForMcp,
  WsMcpServer,
} from "./ws-mcp-server";

describe("a result on its way to an MCP client", () => {
  it("passes a plain result as the model gets it", () => {
    expect(resultForMcp({ title: "Orders" })).toEqual({ title: "Orders" });
  });
});

describe("allowMcpBridge: false", () => {
  const sockets = vi.fn();

  beforeEach(() => {
    sockets.mockReset();
    vi.stubGlobal("WebSocket", sockets);
    vi.stubGlobal("chrome", {
      storage: { local: { set: vi.fn(), remove: vi.fn() } },
    });
    setOrgPolicySource({
      read: async () => ({ allowMcpBridge: false }),
      watch: () => () => {},
    });
  });

  afterEach(() => {
    resetOrgPolicyForTests();
    vi.unstubAllGlobals();
  });

  it("opens no connection, and says why", async () => {
    const server = new WsMcpServer();
    await expect(
      server.connect("ws://localhost:9223/", "a".repeat(43)),
    ).rejects.toThrow(MCP_BRIDGE_NOT_ALLOWED);
    expect(sockets).not.toHaveBeenCalled();
    expect(server.getStatus()).toMatchObject({
      status: "disconnected",
      error: MCP_BRIDGE_NOT_ALLOWED,
    });
  });
});
