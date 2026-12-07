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

  it("shows no Ask Dapty source: it is always the built-in KB (owner U-2)", async () => {
    render(<AptySections />);
    await screen.findByText("Apty content hosts");
    expect(screen.queryByTestId("ask-dapty-status")).toBeNull();
  });
});
