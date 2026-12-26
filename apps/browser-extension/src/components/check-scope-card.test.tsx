import { ENABLED_SYMPTOMS, HANDOFF_IDS } from "@apty/agent-core";
import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { CheckScopeCard } from "./check-scope-card";

it("lists every enabled check and every hand-off with its text, and says the hand-offs are partial", () => {
  render(<CheckScopeCard />);
  const can = within(screen.getByRole("region", { name: "I can check" }));
  const cannot = within(screen.getByRole("region", { name: "I cannot check" }));

  expect(can.getAllByRole("listitem")).toHaveLength(ENABLED_SYMPTOMS.size);
  expect(cannot.getAllByRole("listitem")).toHaveLength(HANDOFF_IDS.length);
  expect(document.body.textContent).not.toContain("checkScope.");
  expect(can.getByText(/onboarding task/)).toHaveTextContent("(4.x)");
  expect(cannot.getByText(/I don't recognize each of them/)).toBeVisible();
});
