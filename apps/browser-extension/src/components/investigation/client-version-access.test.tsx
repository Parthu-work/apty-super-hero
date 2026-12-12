import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const perms = vi.hoisted(() => ({
  has: vi.fn(async () => false),
  request: vi.fn(async () => true),
}));
vi.mock("../../services/optional-permissions", () => ({
  hasOptionalPermission: perms.has,
  requestOptionalPermission: perms.request,
}));

import { ClientVersionAccess } from "./client-version-access";

describe("ClientVersionAccess (WP17 C-1)", () => {
  beforeEach(() => {
    perms.has.mockReset().mockResolvedValue(false);
    perms.request.mockReset().mockResolvedValue(true);
  });

  it("asks for the management permission from the SE's click, once", async () => {
    render(<ClientVersionAccess />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Let the Agent read the Apty Client's version",
      }),
    );
    expect(perms.request).toHaveBeenCalledWith("management");
    await screen.findByText(
      "The Agent can read the Apty Client's version: ask again to re-check.",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows no button when it is already granted, and the typed fallback when refused", async () => {
    perms.has.mockResolvedValue(true);
    const { unmount } = render(<ClientVersionAccess />);
    await screen.findByText(
      "The Agent can read the Apty Client's version: ask again to re-check.",
    );
    unmount();
    perms.has.mockResolvedValue(false);
    perms.request.mockResolvedValue(false);
    render(<ClientVersionAccess />);
    fireEvent.click(await screen.findByRole("button"));
    await screen.findByText(
      "Not allowed: tell me the Apty Client's version shown on chrome://extensions.",
    );
  });
});
