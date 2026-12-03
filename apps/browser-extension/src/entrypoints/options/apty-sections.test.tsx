import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const policy = vi.hoisted(() => ({ value: {} as unknown }));

vi.mock("@apty/browser-runtime/runtime/org-policy", () => ({
  loadOrgPolicy: async () => policy.value,
  watchOrgPolicy: () => () => {},
}));
vi.mock("./apty-client-panel", () => ({
  AptyClientPanel: () => <section aria-label="Apty Client panel" />,
}));

import { AptySections } from "./apty-sections";

beforeEach(() => {
  policy.value = { kind: "none" };
});

describe("AptySections", () => {
  it("hides the Apty Client's ID, connection and network calls by default, and says no host was added", async () => {
    render(<AptySections />);

    expect(await screen.findByText("Apty content hosts")).toBeInTheDocument();
    expect(
      screen.getByText(/No content host is added by the policy/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Apty Client panel")).toBeNull();
  });

  it("shows the Client panels only when the policy says optional, and lists the policy's content hosts", async () => {
    policy.value = {
      kind: "active",
      policy: {
        aptyClientRecord: "optional",
        aptyContentOrigins: ["https://content.intranet.example"],
      },
    };
    render(<AptySections />);

    expect(
      await screen.findByLabelText("Apty Client panel"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Content hosts the policy adds" }),
    ).toHaveTextContent("https://content.intranet.example");
  });

  it("keeps the Client panels hidden with the record off", async () => {
    policy.value = { kind: "active", policy: { aptyClientRecord: "off" } };
    render(<AptySections />);

    await screen.findByText("Apty content hosts");
    expect(screen.queryByLabelText("Apty Client panel")).toBeNull();
  });

  it("says Ask Dapty uses the built-in KB with no policy (D-KB-DEFAULT)", async () => {
    render(<AptySections />);
    expect(await screen.findByTestId("ask-dapty-status")).toHaveTextContent(
      "Ask Dapty: built-in KB",
    );
  });

  it("says Ask Dapty is off when the policy turns it off (A-9)", async () => {
    policy.value = {
      kind: "active",
      policy: { askDapty: { enabled: false } },
    };
    render(<AptySections />);
    expect(await screen.findByTestId("ask-dapty-status")).toHaveTextContent(
      "Ask Dapty: off (turned off by policy); no call is made.",
    );
  });

  it("says the KB tenant is set when the policy names one", async () => {
    policy.value = {
      kind: "active",
      policy: {
        askDapty: {
          aiBackendURL: "https://ai.example.com",
          kbTenantId: "0b7c2a2e-4c1d-4e59-9a55-1f7e1e3c0a11",
          kbApplicationIds: { "5.x": "6f9d1c3e-2b4a-4c8d-9e7f-0a1b2c3d4e5f" },
          envId: "prod",
          applicationType: "GENERIC",
        },
      },
    };
    render(<AptySections />);
    expect(await screen.findByTestId("ask-dapty-status")).toHaveTextContent(
      "Ask Dapty: set by policy",
    );
  });
});
