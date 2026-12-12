import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUpdateConfig = vi.hoisted(() => vi.fn());

vi.mock("@apty/browser-runtime", () => ({
  getAptyIntegrationConfig: vi.fn().mockResolvedValue({}),
  updateAptyIntegrationConfig: mockUpdateConfig,
  isValidExtensionId: (id: string) => /^[a-p]{32}$/.test(id),
}));

import { AptyClientPanel, AptyStudioPanel } from "./apty-client-panel";

const CLIENT_ID = "a".repeat(32);
const mockManagementGet = vi.fn();
const mockSendMessage = vi.fn();

function clientAnswers(response: unknown) {
  mockSendMessage.mockImplementation(
    (_id: string, _message: unknown, callback: (r: unknown) => void) =>
      callback(response),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockManagementGet.mockResolvedValue({ enabled: true, name: "Apty Client" });
  (global as any).chrome = {
    runtime: { id: "agent-own-id", sendMessage: mockSendMessage },
    management: { get: mockManagementGet },
    // The panel shows, and reads the Client, only with this policy (SE flow WP3).
    storage: {
      managed: { get: async () => ({ aptyClientRecord: "optional" }) },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  };
});

function connect() {
  render(<AptyClientPanel />);
  fireEvent.change(screen.getByLabelText("Extension ID"), {
    target: { value: CLIENT_ID },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
}

describe("AptyClientPanel", () => {
  it("shows this Agent's own extension ID for the Client team", () => {
    render(<AptyClientPanel />);

    expect(screen.getByText("agent-own-id")).toBeInTheDocument();
  });

  it("copies this Agent's running ID for the Client team", () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<AptyClientPanel />);

    fireEvent.click(
      screen.getByRole("button", { name: "Copy this Agent's ID" }),
    );

    expect(writeText).toHaveBeenCalledWith("agent-own-id");
  });

  it("reports the Client as answering only after a real handshake", async () => {
    clientAnswers({ running: true });

    connect();

    expect(await screen.findByText("Answering")).toBeInTheDocument();
    expect(mockUpdateConfig).toHaveBeenCalledWith({
      clientExtensionId: CLIENT_ID,
    });
  });

  it("saves the ID but explains why an installed Client is not answering", async () => {
    clientAnswers(undefined);

    connect();

    expect(
      await screen.findByText("Installed, but not answering the Agent."),
    ).toBeInTheDocument();
    expect(screen.getByText(/does not implement/)).toBeInTheDocument();
    expect(mockUpdateConfig).toHaveBeenCalled();
  });

  it("still runs the handshake when it may not list extensions", async () => {
    (global as any).chrome.management = undefined;
    clientAnswers({ running: true });

    connect();

    expect(await screen.findByText("Answering")).toBeInTheDocument();
  });

  it("detects installed Apty extensions after asking for permission", async () => {
    (global as any).chrome.permissions = {
      request: vi.fn().mockResolvedValue(true),
    };
    (global as any).chrome.management.getAll = vi.fn().mockResolvedValue([
      { id: CLIENT_ID, name: "Apty Client", type: "extension", enabled: true },
      {
        id: "agent-own-id",
        name: "Apty Agent",
        type: "extension",
        enabled: true,
      },
      { id: "b".repeat(32), name: "Other", type: "extension", enabled: true },
    ]);
    render(<AptyClientPanel />);

    fireEvent.click(screen.getByRole("button", { name: "Detect" }));
    fireEvent.click(
      await screen.findByRole("button", { name: /Use Apty Client/ }),
    );

    expect(screen.getByLabelText("Extension ID")).toHaveValue(CLIENT_ID);
    expect(screen.queryByRole("button", { name: /Use Apty Agent/ })).toBeNull();
  });

  it("does not save an ID that is not installed", async () => {
    mockManagementGet.mockRejectedValue(new Error("not found"));

    connect();

    expect(await screen.findByText(/could not be found/)).toBeInTheDocument();
    expect(mockUpdateConfig).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });
});

describe("AptyStudioPanel", () => {
  function connectStudio() {
    render(<AptyStudioPanel />);
    fireEvent.change(screen.getByLabelText("Apty Studio's Chrome ID"), {
      target: { value: CLIENT_ID },
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  }

  it("runs the same handshake and stores Studio's ID under peers.studio", async () => {
    clientAnswers({ running: true });

    connectStudio();

    expect(await screen.findByText("Answering")).toBeInTheDocument();
    expect(mockSendMessage).toHaveBeenCalledWith(
      CLIENT_ID,
      { type: "apty-debug-agent:get-service-worker-status" },
      expect.any(Function),
    );
    expect(mockUpdateConfig).toHaveBeenCalledWith({
      studioExtensionId: undefined,
      peers: { studio: { extensionId: CLIENT_ID } },
    });
  });

  it("gives the manifest fix with this Agent's ID when Studio refuses delivery", async () => {
    mockSendMessage.mockImplementation(
      (_id: string, _message: unknown, callback: (r: unknown) => void) => {
        (global as any).chrome.runtime.lastError = {
          message:
            "Could not establish connection. Receiving end does not exist.",
        };
        callback(undefined);
        (global as any).chrome.runtime.lastError = undefined;
      },
    );

    connectStudio();

    expect(
      await screen.findByText(
        'Apty Studio\'s manifest must list this Agent ID in externally_connectable.ids: "agent-own-id"',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/nothing listening in the Apty Studio/),
    ).toBeInTheDocument();
  });

  it("offers the manifest snippet with this Agent's ID to copy", () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<AptyStudioPanel />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Copy the Apty Studio manifest snippet",
      }),
    );

    expect(writeText).toHaveBeenCalledWith(
      '"externally_connectable": { "ids": ["agent-own-id"] }',
    );
  });
});
