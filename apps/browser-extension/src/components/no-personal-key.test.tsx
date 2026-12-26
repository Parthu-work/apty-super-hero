import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ allowed: true }));
vi.mock("../hooks/use-org-policy", () => ({
  usePersonalKeysAllowed: () => mocks.allowed,
}));

import { ProviderSetupChip } from "./connections/setup-badge";
import { NoAiKeyCard } from "./investigation/no-ai-key-card";
import { SetupNeededCard } from "./setup-needed-card";

const showAll = () =>
  render(
    <>
      <NoAiKeyCard />
      <SetupNeededCard
        draftText="why?"
        onOpenSettings={() => undefined}
        onDismiss={() => undefined}
      />
      <ProviderSetupChip />
    </>,
  );
const names = () =>
  screen.getAllByRole("button").map((button) => button.textContent);

describe("the texts shown without an AI key", () => {
  beforeEach(() => {
    mocks.allowed = true;
  });

  it("offer to set one when the policy allows personal keys", () => {
    showAll();
    expect(names()).toEqual([
      "Set an AI key",
      "Set up AI provider",
      "Dismiss",
      "Set up AI provider",
    ]);
  });

  it("point at the administrator, with no way to add a key, when it does not", () => {
    mocks.allowed = false;
    showAll();
    expect(names()).toEqual(["Dismiss", "AI key: set by your organization"]);
    expect(screen.getAllByText(/ask your administrator/i)).toHaveLength(2);
  });
});
